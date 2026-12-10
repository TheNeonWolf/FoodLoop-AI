"""Tests for Stage E endpoints: GET /api/v1/matches, GET /api/v1/impact, and E2E workflow."""

from datetime import date, timedelta
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.services.matching_provider import (
    MatchingProviderError,
    MockCharityMatcherProvider,
    get_charity_matcher_provider,
)

from app.models import Donation, DonationRequest, InventoryBatch
from app.schemas.matching import (
    CharityMatchOutput,
    CharityMatchRecommendation,
    MatchRequestInput,
)
from app.services.matching_provider import (
    MatchingProviderError,
    get_charity_matcher_provider,
)

SAMPLE_TEMPLATE_PATH = Path(__file__).resolve().parents[2] / "sample_data" / "inventory_template.xlsx"


def _seed_two_store_donations(client: TestClient) -> tuple[int, int]:
    today = date.today()
    d_soon = (today + timedelta(days=2)).isoformat()
    d_mid = (today + timedelta(days=5)).isoformat()

    csv_data = (
        "store_id,product_id,product_name,category,batch_id,stock_quantity,expiry_date,unit_price\n"
        f"STORE-001,PROD-101,Greek Yogurt 500g,Dairy,B-101A,40,{d_soon},3.50\n"
        f"STORE-002,PROD-201,Artisan Bread,Bakery,B-201A,30,{d_mid},4.00\n"
    ).encode("utf-8")
    assert (
        client.post(
            "/api/v1/inventory/import",
            files={"file": ("e_seed.csv", csv_data, "text/csv")},
        ).status_code
        == 200
    )

    don1 = client.post(
        "/api/v1/donations",
        json={
            "store_id": "STORE-001",
            "product_id": "PROD-101",
            "batch_id": "B-101A",
            "quantity_listed": 20,
            "pickup_window": "Today 15:00-18:00",
        },
    )
    assert don1.status_code == 201

    don2 = client.post(
        "/api/v1/donations",
        json={
            "store_id": "STORE-002",
            "product_id": "PROD-201",
            "batch_id": "B-201A",
            "quantity_listed": 15,
            "pickup_window": "Tomorrow 10:00-14:00",
        },
    )
    assert don2.status_code == 201
    return don1.json()["id"], don2.json()["id"]


def test_matches_endpoint_with_mock_provider_and_no_side_effects(
    client: TestClient, seeded_db: Session
) -> None:
    don1_id, _ = _seed_two_store_donations(client)
    
    client.app.dependency_overrides[get_charity_matcher_provider] = (
        lambda: MockCharityMatcherProvider()
    )

    resp = client.get(f"/api/v1/matches?donation_id={don1_id}")
    assert resp.status_code == 200
    body = resp.json()
    assert body["donation_id"] == don1_id
    assert body["model_version"] == "mock-fixture-v1"
    assert body["is_mock"] is True
    assert "do not reserve stock" in body["note"].lower()
    assert [m["charity_id"] for m in body["matches"]] == ["CHARITY-001", "CHARITY-002"]
    assert body["matches"][0]["match_score"] == 0.90

    # Verify matching never creates requests, reserves stock, or alters inventory.
    assert seeded_db.scalars(select(DonationRequest)).all() == []
    don = seeded_db.get(Donation, don1_id)
    assert don is not None
    assert don.quantity_reserved == 0
    assert don.quantity_remaining == 20
    batch = seeded_db.scalar(select(InventoryBatch).where(InventoryBatch.batch_code == "B-101A"))
    assert batch is not None and batch.stock_quantity == 40


def test_matches_provider_payload_scoping_and_error_handling(
    client: TestClient, seeded_db: Session
) -> None:
    don1_id, don2_id = _seed_two_store_donations(client)
    captured: list[MatchRequestInput] = []

    class SpyMatcherProvider:
        model_version = "person2-matcher-v1"
        is_mock = False

        def match(self, request: MatchRequestInput) -> CharityMatchOutput:
            captured.append(request)
            return CharityMatchOutput(
                model_version=self.model_version,
                matches=[
                    CharityMatchRecommendation(
                        charity_id="CHARITY-002",
                        match_score=0.95,
                        match_reasons=["Custom ML match"],
                    ),
                    CharityMatchRecommendation(
                        charity_id="CHARITY-001",
                        match_score=0.70,
                        match_reasons=["Secondary ML match"],
                    ),
                ],
            )

    client.app.dependency_overrides[get_charity_matcher_provider] = lambda: SpyMatcherProvider()
    try:
        # Retailer USER-RET-001 allowed on STORE-001 donation
        ok_ret = client.get(
            f"/api/v1/matches?donation_id={don1_id}",
            headers={"X-Demo-User-Id": "USER-RET-001"},
        )
        assert ok_ret.status_code == 200
        assert ok_ret.json()["is_mock"] is False
        assert ok_ret.json()["model_version"] == "person2-matcher-v1"
        assert [m["charity_id"] for m in ok_ret.json()["matches"]] == ["CHARITY-002", "CHARITY-001"]

        # Verify exact payload handed to provider
        assert len(captured) == 1
        assert captured[0].donation.store_id == "STORE-001"
        assert captured[0].donation.category == "Dairy"
        assert len(captured[0].charities) == 2

        # Retailer USER-RET-001 blocked from STORE-002 donation
        cross_ret = client.get(
            f"/api/v1/matches?donation_id={don2_id}",
            headers={"X-Demo-User-Id": "USER-RET-001"},
        )
        assert cross_ret.status_code == 403

        # Charity USER-CHR-001 only receives its own charity recommendation
        chr_resp = client.get(
            f"/api/v1/matches?donation_id={don1_id}",
            headers={"X-Demo-User-Id": "USER-CHR-001"},
        )
        assert chr_resp.status_code == 200
        assert [m["charity_id"] for m in chr_resp.json()["matches"]] == ["CHARITY-001"]
    finally:
        client.app.dependency_overrides.pop(get_charity_matcher_provider, None)

    # Missing donation -> 404
    missing = client.get("/api/v1/matches?donation_id=99999")
    assert missing.status_code == 404
    assert missing.json()["error_code"] == "DONATION_NOT_FOUND"

    # Provider error -> 502 MATCHING_PROVIDER_ERROR
    class FailingMatcher:
        model_version = "down-v1"
        is_mock = False

        def match(self, request: MatchRequestInput) -> CharityMatchOutput:
            raise MatchingProviderError("Matcher service unavailable")

    client.app.dependency_overrides[get_charity_matcher_provider] = lambda: FailingMatcher()
    try:
        err_resp = client.get(f"/api/v1/matches?donation_id={don1_id}")
    finally:
        client.app.dependency_overrides.pop(get_charity_matcher_provider, None)
    assert err_resp.status_code == 502
    assert err_resp.json()["error_code"] == "MATCHING_PROVIDER_ERROR"

    # Invalid provider outputs -> 502 INVALID_MATCH_OUTPUT
    class BadScoreMatcher:
        model_version = "bad-v1"
        is_mock = False

        def match(self, request: MatchRequestInput) -> CharityMatchOutput:
            return CharityMatchOutput(
                model_version="bad-v1",
                matches=[
                    CharityMatchRecommendation(
                        charity_id="CHARITY-001",
                        match_score=1.5,
                        match_reasons=[],
                    )
                ],
            )

    class UnknownCharityMatcher:
        model_version = "bad-v2"
        is_mock = False

        def match(self, request: MatchRequestInput) -> CharityMatchOutput:
            return CharityMatchOutput(
                model_version="bad-v2",
                matches=[
                    CharityMatchRecommendation(
                        charity_id="CHARITY-999",
                        match_score=0.5,
                        match_reasons=[],
                    )
                ],
            )

    for matcher_cls in (BadScoreMatcher, UnknownCharityMatcher):
        client.app.dependency_overrides[get_charity_matcher_provider] = lambda m=matcher_cls: m()
        try:
            bad_resp = client.get(f"/api/v1/matches?donation_id={don1_id}")
        finally:
            client.app.dependency_overrides.pop(get_charity_matcher_provider, None)
        assert bad_resp.status_code == 502
        assert bad_resp.json()["error_code"] == "INVALID_MATCH_OUTPUT"


def test_impact_excludes_uncollected_activity_and_aggregates_collections(
    client: TestClient, seeded_db: Session
) -> None:
    don1_id, don2_id = _seed_two_store_donations(client)

    # Trigger forecast + submit pending, approved (uncollected), and rejected requests.
    assert client.post("/api/v1/forecasts/run").status_code == 200
    r_pending = client.post(
        f"/api/v1/donations/{don1_id}/requests",
        json={"charity_id": "CHARITY-001", "requested_quantity": 5},
    ).json()["id"]
    r_approved_only = client.post(
        f"/api/v1/donations/{don1_id}/requests",
        json={"charity_id": "CHARITY-002", "requested_quantity": 6},
    ).json()["id"]
    assert (
        client.patch(
            f"/api/v1/requests/{r_approved_only}/status",
            json={"status": "approved"},
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"/api/v1/requests/{r_pending}/status",
            json={"status": "rejected"},
        ).status_code
        == 200
    )

    # Zero completed collections so far -> impact must be all zeros!
    zero_impact = client.get("/api/v1/impact")
    assert zero_impact.status_code == 200
    assert zero_impact.json() == {
        "total_completed_collections": 0,
        "total_units_rescued": 0,
        "estimated_value_saved": 0.0,
        "active_stores_contributing": 0,
        "active_charities_served": 0,
        "by_category": [],
        "by_store": [],
        "by_charity": [],
    }

    # Partial collection on don1 / CHARITY-002: 4 collected out of 6 requested (unit_price=3.50 -> 14.00)
    assert (
        client.patch(
            f"/api/v1/requests/{r_approved_only}/status",
            json={"status": "collected", "collected_quantity": 4},
        ).status_code
        == 200
    )

    one_col = client.get("/api/v1/impact").json()
    assert one_col["total_completed_collections"] == 1
    assert one_col["total_units_rescued"] == 4
    assert one_col["estimated_value_saved"] == 14.0
    assert one_col["active_stores_contributing"] == 1
    assert one_col["active_charities_served"] == 1

    # Full collection on don2 (STORE-002, Bakery, unit_price=4.00) by CHARITY-001: 10 units -> 40.00
    r_store2 = client.post(
        f"/api/v1/donations/{don2_id}/requests",
        json={"charity_id": "CHARITY-001", "requested_quantity": 10},
    ).json()["id"]
    assert (
        client.patch(f"/api/v1/requests/{r_store2}/status", json={"status": "approved"}).status_code
        == 200
    )
    assert (
        client.patch(
            f"/api/v1/requests/{r_store2}/status", json={"status": "collected"}
        ).status_code
        == 200
    )

    full_impact = client.get("/api/v1/impact").json()
    assert full_impact["total_completed_collections"] == 2
    assert full_impact["total_units_rescued"] == 14
    assert full_impact["estimated_value_saved"] == 54.0
    assert full_impact["active_stores_contributing"] == 2
    assert full_impact["active_charities_served"] == 2
    assert len(full_impact["by_category"]) == 2
    assert len(full_impact["by_store"]) == 2
    assert len(full_impact["by_charity"]) == 2

    # Store filter & demo retailer scoping
    s1_impact = client.get(
        "/api/v1/impact",
        headers={"X-Demo-User-Id": "USER-RET-001"},
    )
    assert s1_impact.status_code == 200
    assert s1_impact.json()["total_units_rescued"] == 4
    assert s1_impact.json()["estimated_value_saved"] == 14.0

    assert (
        client.get(
            "/api/v1/impact?store_id=STORE-002",
            headers={"X-Demo-User-Id": "USER-RET-001"},
        ).status_code
        == 403
    )

    # Charity filter & demo charity scoping
    c1_impact = client.get(
        "/api/v1/impact",
        headers={"X-Demo-User-Id": "USER-CHR-001"},
    )
    assert c1_impact.status_code == 200
    assert c1_impact.json()["total_units_rescued"] == 10
    assert c1_impact.json()["estimated_value_saved"] == 40.0

    assert (
        client.get(
            "/api/v1/impact?charity_id=CHARITY-002",
            headers={"X-Demo-User-Id": "USER-CHR-001"},
        ).status_code
        == 403
    )


def test_complete_end_to_end_foodloop_workflow(
    client: TestClient, seeded_db: Session
) -> None:
    """Exercise the entire 13-step FoodLoop AI workflow end to end."""
    # 1-2. Upload Excel workbook with inventory & sales history
    assert SAMPLE_TEMPLATE_PATH.exists()
    imp = client.post(
        "/api/v1/inventory/import",
        files={
            "file": (
                "inventory_template.xlsx",
                SAMPLE_TEMPLATE_PATH.read_bytes(),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert imp.status_code == 200
    assert imp.json()["imported_rows"] == 18

    # Note: sample_data/inventory_template.xlsx uses 2026-12-08..18; use a fresh future batch
    # alongside template sales so donation expiry validation works cleanly regardless of run date.
    future_date = (date.today() + timedelta(days=2)).isoformat()
    fresh_csv = (
        "store_id,product_id,product_name,category,batch_id,stock_quantity,expiry_date,unit_price\n"
        f"STORE-001,PROD-101,Greek Yogurt 500g,Dairy,BATCH-E2E-1,45,{future_date},3.50\n"
    ).encode("utf-8")
    assert (
        client.post(
            "/api/v1/inventory/import",
            files={"file": ("e2e_fresh.csv", fresh_csv, "text/csv")},
        ).status_code
        == 200
    )

    # 3-4. Run forecasts and retrieve pending_review forecasts
    fc_run = client.post(
        "/api/v1/forecasts/run",
        headers={"X-Demo-User-Id": "USER-RET-001"},
        json={"store_id": "STORE-001", "product_ids": ["PROD-101"], "horizon_days": 3},
    )
    assert fc_run.status_code == 200
    fc_list = client.get(
        "/api/v1/forecasts?store_id=STORE-001&product_id=PROD-101&status=pending_review"
    )
    assert fc_list.status_code == 200
    target_forecast = next(
        item for item in fc_list.json()["items"] if item["batch_id"] == "BATCH-E2E-1"
    )

    # 5-6. Retailer approves forecast and creates donation listing
    don = client.post(
        "/api/v1/donations",
        headers={"X-Demo-User-Id": "USER-RET-001"},
        json={
            "store_id": "STORE-001",
            "product_id": "PROD-101",
            "batch_id": "BATCH-E2E-1",
            "forecast_id": target_forecast["id"],
            "quantity_listed": 15,
            "pickup_window": "Today 16:00-19:00",
        },
    )
    assert don.status_code == 201
    donation_id = don.json()["id"]

    # 7. Charity browses available donations
    marketplace = client.get(
        "/api/v1/donations?category=Dairy",
        headers={"X-Demo-User-Id": "USER-CHR-001"},
    )
    assert marketplace.status_code == 200
    assert any(d["id"] == donation_id for d in marketplace.json()["items"])

    # 8. Matching recommendations retrieved via GET /api/v1/matches
    matches = client.get(f"/api/v1/matches?donation_id={donation_id}")
    assert matches.status_code == 200
    top_charity_id = matches.json()["matches"][0]["charity_id"]
    assert top_charity_id == "CHARITY-001"

    # 9. Charity submits donation request
    req = client.post(
        f"/api/v1/donations/{donation_id}/requests",
        headers={"X-Demo-User-Id": "USER-CHR-001"},
        json={"charity_id": top_charity_id, "requested_quantity": 15},
    )
    assert req.status_code == 201
    request_id = req.json()["id"]

    # 10-12. Retailer approves (reserves) and confirms collection
    assert (
        client.patch(
            f"/api/v1/requests/{request_id}/status",
            headers={"X-Demo-User-Id": "USER-RET-001"},
            json={"status": "approved"},
        ).status_code
        == 200
    )
    collected = client.patch(
        f"/api/v1/requests/{request_id}/status",
        headers={"X-Demo-User-Id": "USER-RET-001"},
        json={"status": "collected"},
    )
    assert collected.status_code == 200
    assert collected.json()["donation_quantities"]["donation_status"] == "completed"

    # 13. Impact analytics and inventory reflect the completed rescue
    impact = client.get("/api/v1/impact").json()
    assert impact["total_completed_collections"] == 1
    assert impact["total_units_rescued"] == 15
    assert impact["estimated_value_saved"] == 52.5

    inv_detail = client.get("/api/v1/inventory/PROD-101?store_id=STORE-001").json()
    e2e_batch = next(b for b in inv_detail["batches"] if b["batch_id"] == "BATCH-E2E-1")
    assert e2e_batch["stock_quantity"] == 30  # 45 - 15 collected
