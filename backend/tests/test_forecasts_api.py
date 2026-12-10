"""Integration tests for forecasting endpoints and ForecastProvider boundary."""

from datetime import date, timedelta
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Donation, ForecastResult, InventoryBatch
from app.schemas.forecast import ForecastBatchInput, ForecastPredictionOutput
from app.services.forecast_provider import (
    ForecastProviderError,
    MockForecastProvider,
    get_forecast_provider,
)

SAMPLE_TEMPLATE_PATH = Path(__file__).resolve().parents[2] / "sample_data" / "inventory_template.xlsx"


def _seed_inventory_and_sales(client: TestClient) -> None:
    today = date.today()
    d1 = (today + timedelta(days=2)).isoformat()
    d2 = (today + timedelta(days=10)).isoformat()

    inv_csv = (
        "store_id,product_id,product_name,category,batch_id,stock_quantity,expiry_date,unit_price\n"
        f"STORE-001,PROD-101,Greek Yogurt 500g,Dairy,BATCH-2026-101A,45,{d1},3.50\n"
        f"STORE-001,PROD-102,Sourdough Loaf,Bakery,BATCH-2026-102A,28,{d2},4.20\n"
        f"STORE-002,PROD-105,Salad Bowl,Prepared Meals,BATCH-2026-105A,22,{d1},6.50\n"
    ).encode("utf-8")
    assert (
        client.post(
            "/api/v1/inventory/import",
            files={"file": ("inv.csv", inv_csv, "text/csv")},
        ).status_code
        == 200
    )

    sales_csv = (
        "date,store_id,product_id,units_sold\n"
        "2026-12-05,STORE-001,PROD-101,11\n"
        "2026-12-04,STORE-001,PROD-101,9\n"
        "2026-12-06,STORE-001,PROD-102,7\n"
    ).encode("utf-8")
    assert (
        client.post(
            "/api/v1/inventory/import?import_type=sales",
            files={"file": ("sales.csv", sales_csv, "text/csv")},
        ).status_code
        == 200
    )


def test_run_forecasts_with_mock_provider_and_no_side_effects(
    client: TestClient, seeded_db: Session
) -> None:
    _seed_inventory_and_sales(client)

    before_stocks = {
        b.batch_code: b.stock_quantity
        for b in seeded_db.scalars(select(InventoryBatch)).all()
    }

    client.app.dependency_overrides[get_forecast_provider] = (
        lambda: MockForecastProvider()
    )

    resp = client.post(
        "/api/v1/forecasts/run",
        json={"store_id": "STORE-001", "horizon_days": 3},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["model_version"] == "mock-fixture-v1"
    assert body["generated_count"] == 2
    assert "do not create donations" in body["note"].lower()

    for forecast in body["forecasts"]:
        assert forecast["store_id"] == "STORE-001"
        assert forecast["status"] == "pending_review"
        assert forecast["model_version"] == "mock-fixture-v1"
        assert forecast["forecast_horizon_days"] == 3

    # Verify persistence, zero auto-created donations, and unmodified stock quantities.
    persisted = seeded_db.scalars(select(ForecastResult)).all()
    assert len(persisted) == 2
    assert all(f.status == "pending_review" for f in persisted)
    assert seeded_db.scalars(select(Donation)).all() == []

    after_stocks = {
        b.batch_code: b.stock_quantity
        for b in seeded_db.scalars(select(InventoryBatch)).all()
    }
    assert after_stocks == before_stocks


def test_forecast_provider_receives_accurate_inventory_and_chronological_sales_payload(
    client: TestClient, seeded_db: Session
) -> None:
    _seed_inventory_and_sales(client)
    captured_batches: list[ForecastBatchInput] = []

    class SpyForecastProvider:
        model_version = "person2-spy-v1"

        def predict(self, batches: list[ForecastBatchInput]) -> list[ForecastPredictionOutput]:
            captured_batches.extend(batches)
            return [
                ForecastPredictionOutput(
                    store_id=b.store_id,
                    product_id=b.product_id,
                    batch_id=b.batch_id,
                    predicted_surplus_qty=min(12, b.stock_quantity),
                    confidence_score=0.88,
                    model_version=self.model_version,
                )
                for b in batches
            ]

    client.app.dependency_overrides[get_forecast_provider] = lambda: SpyForecastProvider()
    try:
        resp = client.post(
            "/api/v1/forecasts/run",
            json={"store_id": "STORE-001", "horizon_days": 4, "product_ids": ["PROD-101"]},
        )
    finally:
        client.app.dependency_overrides.pop(get_forecast_provider, None)

    assert resp.status_code == 200
    assert resp.json()["model_version"] == "person2-spy-v1"
    assert len(captured_batches) == 1

    payload = captured_batches[0]
    assert payload.store_id == "STORE-001"
    assert payload.store_name == "FreshMart Central"
    assert payload.store_location == "Downtown District"
    assert payload.product_id == "PROD-101"
    assert payload.product_name == "Greek Yogurt 500g"
    assert payload.category == "Dairy"
    assert payload.batch_id == "BATCH-2026-101A"
    assert payload.stock_quantity == 45
    assert payload.unit_price == 3.5
    assert payload.horizon_days == 4
    # Sales history must be sorted ascending by date even though CSV had 12-05 before 12-04.
    assert [(s.date.isoformat(), s.units_sold) for s in payload.sales_history] == [
        ("2026-12-04", 9),
        ("2026-12-05", 11),
    ]


def test_invalid_provider_outputs_and_provider_failures_do_not_persist(
    client: TestClient, seeded_db: Session
) -> None:
    _seed_inventory_and_sales(client)

    # 1. Surplus exceeds stock_quantity
    class SurplusOverflowProvider:
        model_version = "bad-ml-v1"

        def predict(self, batches: list[ForecastBatchInput]) -> list[ForecastPredictionOutput]:
            b = batches[0]
            return [
                ForecastPredictionOutput(
                    store_id=b.store_id,
                    product_id=b.product_id,
                    batch_id=b.batch_id,
                    predicted_surplus_qty=b.stock_quantity + 10,
                    confidence_score=0.8,
                    model_version=self.model_version,
                )
            ]

    client.app.dependency_overrides[get_forecast_provider] = lambda: SurplusOverflowProvider()
    try:
        r1 = client.post(
            "/api/v1/forecasts/run",
            json={"store_id": "STORE-001", "product_ids": ["PROD-101"]},
        )
    finally:
        client.app.dependency_overrides.pop(get_forecast_provider, None)
    assert r1.status_code == 502
    assert r1.json()["error_code"] == "INVALID_FORECAST_OUTPUT"
    assert seeded_db.scalars(select(ForecastResult)).all() == []

    # 2. Confidence score out of range
    class BadConfidenceProvider:
        model_version = "bad-ml-v2"

        def predict(self, batches: list[ForecastBatchInput]) -> list[ForecastPredictionOutput]:
            b = batches[0]
            return [
                ForecastPredictionOutput(
                    store_id=b.store_id,
                    product_id=b.product_id,
                    batch_id=b.batch_id,
                    predicted_surplus_qty=5,
                    confidence_score=1.4,
                    model_version=self.model_version,
                )
            ]

    client.app.dependency_overrides[get_forecast_provider] = lambda: BadConfidenceProvider()
    try:
        r2 = client.post(
            "/api/v1/forecasts/run",
            json={"store_id": "STORE-001", "product_ids": ["PROD-101"]},
        )
    finally:
        client.app.dependency_overrides.pop(get_forecast_provider, None)
    assert r2.status_code == 502
    assert r2.json()["error_code"] == "INVALID_FORECAST_OUTPUT"

    # 3. Unknown batch identity returned by provider
    class UnknownBatchProvider:
        model_version = "bad-ml-v3"

        def predict(self, batches: list[ForecastBatchInput]) -> list[ForecastPredictionOutput]:
            return [
                ForecastPredictionOutput(
                    store_id="STORE-999",
                    product_id="PROD-999",
                    batch_id="NOPE",
                    predicted_surplus_qty=1,
                    confidence_score=0.5,
                    model_version=self.model_version,
                )
            ]

    client.app.dependency_overrides[get_forecast_provider] = lambda: UnknownBatchProvider()
    try:
        r3 = client.post(
            "/api/v1/forecasts/run",
            json={"store_id": "STORE-001", "product_ids": ["PROD-101"]},
        )
    finally:
        client.app.dependency_overrides.pop(get_forecast_provider, None)
    assert r3.status_code == 502
    assert r3.json()["error_code"] == "INVALID_FORECAST_OUTPUT"

    # 4. Provider raises ForecastProviderError
    class FailingProvider:
        model_version = "down-ml-v1"

        def predict(self, batches: list[ForecastBatchInput]) -> list[ForecastPredictionOutput]:
            raise ForecastProviderError("ML model artifact missing")

    client.app.dependency_overrides[get_forecast_provider] = lambda: FailingProvider()
    try:
        r4 = client.post("/api/v1/forecasts/run", json={"store_id": "STORE-001"})
    finally:
        client.app.dependency_overrides.pop(get_forecast_provider, None)
    assert r4.status_code == 502
    assert r4.json()["error_code"] == "FORECAST_PROVIDER_ERROR"
    assert seeded_db.scalars(select(ForecastResult)).all() == []


def test_list_forecasts_filtering_pagination_and_retailer_scoping(
    client: TestClient, seeded_db: Session
) -> None:
    _seed_inventory_and_sales(client)

    custom_mock = MockForecastProvider(
        fixtures={
            ("STORE-001", "PROD-101", "BATCH-2026-101A"): (20, 0.90),
            ("STORE-001", "PROD-102", "BATCH-2026-102A"): (4, 0.70),
            ("STORE-002", "PROD-105", "BATCH-2026-105A"): (12, 0.85),
        }
    )
    client.app.dependency_overrides[get_forecast_provider] = lambda: custom_mock
    try:
        run_resp = client.post("/api/v1/forecasts/run")
    finally:
        client.app.dependency_overrides.pop(get_forecast_provider, None)
    assert run_resp.status_code == 200
    assert run_resp.json()["generated_count"] == 3

    # Unscoped GET
    all_resp = client.get("/api/v1/forecasts")
    assert all_resp.status_code == 200
    assert all_resp.json()["total"] == 3

    # min_surplus filter
    high_surplus = client.get("/api/v1/forecasts?min_surplus=10")
    assert high_surplus.status_code == 200
    assert high_surplus.json()["total"] == 2

    # product_id & status filter
    prod_resp = client.get("/api/v1/forecasts?product_id=PROD-101&status=pending_review")
    assert prod_resp.status_code == 200
    assert prod_resp.json()["total"] == 1
    assert prod_resp.json()["items"][0]["predicted_surplus_qty"] == 20

    # Pagination
    paged = client.get("/api/v1/forecasts?limit=2&offset=1")
    assert paged.status_code == 200
    assert paged.json()["total"] == 3
    assert len(paged.json()["items"]) == 2

    # Retailer demo scoping on GET and POST
    scoped_get = client.get("/api/v1/forecasts", headers={"X-Demo-User-Id": "USER-RET-001"})
    assert scoped_get.status_code == 200
    assert scoped_get.json()["total"] == 2
    assert all(item["store_id"] == "STORE-001" for item in scoped_get.json()["items"])

    forbidden_get = client.get(
        "/api/v1/forecasts?store_id=STORE-002",
        headers={"X-Demo-User-Id": "USER-RET-001"},
    )
    assert forbidden_get.status_code == 403
    assert forbidden_get.json()["error_code"] == "DEMO_ACCESS_DENIED"

    forbidden_run = client.post(
        "/api/v1/forecasts/run",
        json={"store_id": "STORE-002"},
        headers={"X-Demo-User-Id": "USER-RET-001"},
    )
    assert forbidden_run.status_code == 403
    assert forbidden_run.json()["error_code"] == "DEMO_ACCESS_DENIED"


def test_run_forecasts_unknown_store_and_empty_inventory(
    client: TestClient, seeded_db: Session
) -> None:
    empty_resp = client.post("/api/v1/forecasts/run", json={"store_id": "STORE-001"})
    assert empty_resp.status_code == 200
    assert empty_resp.json()["generated_count"] == 0
    assert empty_resp.json()["forecasts"] == []

    missing_store = client.post("/api/v1/forecasts/run", json={"store_id": "STORE-404"})
    assert missing_store.status_code == 404
    assert missing_store.json()["error_code"] == "STORE_NOT_FOUND"
