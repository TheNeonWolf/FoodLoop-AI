"""Tests for Stage D2 endpoints: POST /api/v1/donations and GET /api/v1/donations."""

from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from decimal import Decimal
import threading

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session, sessionmaker

from app.core.exceptions import DomainError
from app.models import CollectionRecord, Donation, DonationRequest, ForecastResult, InventoryBatch
from app.schemas.donation import DonationRequestStatusUpdate
from app.services.donation_service import update_request_status


def _seed_inventory_and_forecasts(client: TestClient) -> dict[str, int]:
    today = date.today()
    d_soon = (today + timedelta(days=2)).isoformat()
    d_later = (today + timedelta(days=10)).isoformat()
    d_past = (today - timedelta(days=1)).isoformat()

    inv_csv = (
        "store_id,product_id,product_name,category,batch_id,stock_quantity,expiry_date,unit_price\n"
        f"STORE-001,PROD-101,Greek Yogurt 500g,Dairy,BATCH-101A,45,{d_soon},3.50\n"
        f"STORE-001,PROD-102,Sourdough Loaf,Bakery,BATCH-102A,20,{d_later},4.20\n"
        f"STORE-001,PROD-103,Expired Berry Mix,Produce,BATCH-103A,10,{d_past},4.90\n"
        f"STORE-002,PROD-201,Almond Milk 1L,Beverages,BATCH-201A,30,{d_soon},3.90\n"
    ).encode("utf-8")
    imp = client.post(
        "/api/v1/inventory/import",
        files={"file": ("d2_seed.csv", inv_csv, "text/csv")},
    )
    assert imp.status_code == 200
    assert imp.json()["imported_rows"] == 4

    fc = client.post("/api/v1/forecasts/run", json={"store_id": "STORE-001"})
    assert fc.status_code == 200
    return {item["product_id"]: item["id"] for item in fc.json()["forecasts"]}


def test_create_donation_from_batch_and_forecast_approval(
    client: TestClient, seeded_db: Session
) -> None:
    forecast_ids = _seed_inventory_and_forecasts(client)
    f_id = forecast_ids["PROD-101"]

    resp = client.post(
        "/api/v1/donations",
        headers={"X-Demo-User-Id": "USER-RET-001"},
        json={
            "store_id": "STORE-001",
            "product_id": "PROD-101",
            "batch_id": "BATCH-101A",
            "forecast_id": f_id,
            "quantity_listed": 20,
            "pickup_window": "Today 16:00-19:00",
        },
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["store_id"] == "STORE-001"
    assert body["product_id"] == "PROD-101"
    assert body["batch_id"] == "BATCH-101A"
    assert body["forecast_id"] == f_id
    assert body["quantity_listed"] == 20
    assert body["quantity_reserved"] == 0
    assert body["quantity_remaining"] == 20
    assert body["quantity_collected"] == 0
    assert body["unit_price"] == 3.5
    assert body["status"] == "available"

    forecast = seeded_db.get(ForecastResult, f_id)
    assert forecast is not None
    assert forecast.status == "approved"

    # Re-using the same approved forecast_id must be rejected as a duplicate listing.
    dup = client.post(
        "/api/v1/donations",
        headers={"X-Demo-User-Id": "USER-RET-001"},
        json={
            "store_id": "STORE-001",
            "product_id": "PROD-101",
            "batch_id": "BATCH-101A",
            "forecast_id": f_id,
            "quantity_listed": 5,
            "pickup_window": "Tomorrow 09:00-12:00",
        },
    )
    assert dup.status_code == 409
    assert dup.json()["error_code"] == "DUPLICATE_DONATION"


def test_donation_prevents_over_allocation_across_multiple_listings(
    client: TestClient, seeded_db: Session
) -> None:
    _seed_inventory_and_forecasts(client)

    # First listing allocates 30 out of 45 units.
    r1 = client.post(
        "/api/v1/donations",
        json={
            "store_id": "STORE-001",
            "product_id": "PROD-101",
            "batch_id": "BATCH-101A",
            "quantity_listed": 30,
            "pickup_window": "Today 15:00-18:00",
        },
    )
    assert r1.status_code == 201

    # Second listing trying 20 units (30 + 20 > 45) must fail with 409 INSUFFICIENT_INVENTORY.
    r2 = client.post(
        "/api/v1/donations",
        json={
            "store_id": "STORE-001",
            "product_id": "PROD-101",
            "batch_id": "BATCH-101A",
            "quantity_listed": 20,
            "pickup_window": "Today 17:00-19:00",
        },
    )
    assert r2.status_code == 409
    assert r2.json()["error_code"] == "INSUFFICIENT_INVENTORY"

    # Remaining unallocated 15 units CAN be listed cleanly.
    r3 = client.post(
        "/api/v1/donations",
        json={
            "store_id": "STORE-001",
            "product_id": "PROD-101",
            "batch_id": "BATCH-101A",
            "quantity_listed": 15,
            "pickup_window": "Today 17:00-19:00",
        },
    )
    assert r3.status_code == 201


def test_csv_reimport_cannot_reduce_stock_below_active_commitments(
    client: TestClient, seeded_db: Session
) -> None:
    _seed_inventory_and_forecasts(client)

    r1 = client.post(
        "/api/v1/donations",
        json={
            "store_id": "STORE-001",
            "product_id": "PROD-101",
            "batch_id": "BATCH-101A",
            "quantity_listed": 25,
            "pickup_window": "Today 16:00-19:00",
        },
    )
    assert r1.status_code == 201

    d_soon = (date.today() + timedelta(days=2)).isoformat()
    low_csv = (
        "store_id,product_id,product_name,category,batch_id,stock_quantity,expiry_date,unit_price\n"
        f"STORE-001,PROD-101,Greek Yogurt 500g,Dairy,BATCH-101A,10,{d_soon},3.50\n"
    ).encode("utf-8")
    bad_reimport = client.post(
        "/api/v1/inventory/import",
        files={"file": ("low_stock.csv", low_csv, "text/csv")},
    )
    assert bad_reimport.status_code == 200
    body = bad_reimport.json()
    assert body["updated_rows"] == 0
    assert body["rejected_rows"] == 1
    assert body["errors"][0]["error_code"] == "STOCK_BELOW_COMMITTED"

    batch = seeded_db.scalar(
        select(InventoryBatch).where(InventoryBatch.batch_code == "BATCH-101A")
    )
    assert batch is not None
    assert batch.stock_quantity == 45

    # Re-import >= committed (e.g. 30 >= 25) succeeds.
    ok_csv = (
        "store_id,product_id,product_name,category,batch_id,stock_quantity,expiry_date,unit_price\n"
        f"STORE-001,PROD-101,Greek Yogurt 500g,Dairy,BATCH-101A,30,{d_soon},3.50\n"
    ).encode("utf-8")
    ok_reimport = client.post(
        "/api/v1/inventory/import",
        files={"file": ("ok_stock.csv", ok_csv, "text/csv")},
    )
    assert ok_reimport.status_code == 200
    assert ok_reimport.json()["updated_rows"] == 1
    seeded_db.refresh(batch)
    assert batch.stock_quantity == 30


def test_donation_validation_errors_missing_batch_and_expired_batch(
    client: TestClient, seeded_db: Session
) -> None:
    _seed_inventory_and_forecasts(client)

    # Invalid quantity <= 0 -> 422
    bad_qty = client.post(
        "/api/v1/donations",
        json={
            "store_id": "STORE-001",
            "product_id": "PROD-101",
            "batch_id": "BATCH-101A",
            "quantity_listed": 0,
            "pickup_window": "Today 16:00-19:00",
        },
    )
    assert bad_qty.status_code == 422

    # Blank pickup_window -> 422
    blank_window = client.post(
        "/api/v1/donations",
        json={
            "store_id": "STORE-001",
            "product_id": "PROD-101",
            "batch_id": "BATCH-101A",
            "quantity_listed": 5,
            "pickup_window": "   ",
        },
    )
    assert blank_window.status_code == 422

    # Nonexistent batch -> 404
    missing_batch = client.post(
        "/api/v1/donations",
        json={
            "store_id": "STORE-001",
            "product_id": "PROD-101",
            "batch_id": "BATCH-DOES-NOT-EXIST",
            "quantity_listed": 5,
            "pickup_window": "Today 16:00-19:00",
        },
    )
    assert missing_batch.status_code == 404
    assert missing_batch.json()["error_code"] == "BATCH_NOT_FOUND"

    # Expired batch -> 409 EXPIRED_BATCH
    expired = client.post(
        "/api/v1/donations",
        json={
            "store_id": "STORE-001",
            "product_id": "PROD-103",
            "batch_id": "BATCH-103A",
            "quantity_listed": 5,
            "pickup_window": "Today 16:00-19:00",
        },
    )
    assert expired.status_code == 409
    assert expired.json()["error_code"] == "EXPIRED_BATCH"


def test_list_donations_filtering_and_role_permissions(
    client: TestClient, seeded_db: Session
) -> None:
    _seed_inventory_and_forecasts(client)

    assert (
        client.post(
            "/api/v1/donations",
            json={
                "store_id": "STORE-001",
                "product_id": "PROD-101",
                "batch_id": "BATCH-101A",
                "quantity_listed": 15,
                "pickup_window": "Today 16:00-19:00",
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/api/v1/donations",
            json={
                "store_id": "STORE-001",
                "product_id": "PROD-102",
                "batch_id": "BATCH-102A",
                "quantity_listed": 10,
                "pickup_window": "Tomorrow 10:00-14:00",
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/api/v1/donations",
            json={
                "store_id": "STORE-002",
                "product_id": "PROD-201",
                "batch_id": "BATCH-201A",
                "quantity_listed": 12,
                "pickup_window": "Today 17:00-20:00",
            },
        ).status_code
        == 201
    )

    # Charity demo user can browse across all stores (no matching fields returned in Stage D)
    charity_view = client.get(
        "/api/v1/donations",
        headers={"X-Demo-User-Id": "USER-CHR-001"},
    )
    assert charity_view.status_code == 200
    assert charity_view.json()["total"] == 3
    assert "match_score" not in charity_view.json()["items"][0]

    # Category & expiring_before filters
    cutoff = (date.today() + timedelta(days=3)).isoformat()
    filtered = client.get(f"/api/v1/donations?category=dairy&expiring_before={cutoff}")
    assert filtered.status_code == 200
    assert filtered.json()["total"] == 1
    assert filtered.json()["items"][0]["product_id"] == "PROD-101"

    # Pagination
    paged = client.get("/api/v1/donations?limit=2&offset=1")
    assert paged.status_code == 200
    assert paged.json()["total"] == 3
    assert len(paged.json()["items"]) == 2

    # Retailer demo user is strictly scoped to their store on GET and POST
    retailer_view = client.get(
        "/api/v1/donations",
        headers={"X-Demo-User-Id": "USER-RET-001"},
    )
    assert retailer_view.status_code == 200
    assert retailer_view.json()["total"] == 2
    assert all(item["store_id"] == "STORE-001" for item in retailer_view.json()["items"])

    cross_store_get = client.get(
        "/api/v1/donations?store_id=STORE-002",
        headers={"X-Demo-User-Id": "USER-RET-001"},
    )
    assert cross_store_get.status_code == 403

    cross_store_post = client.post(
        "/api/v1/donations",
        headers={"X-Demo-User-Id": "USER-RET-001"},
        json={
            "store_id": "STORE-002",
            "product_id": "PROD-201",
            "batch_id": "BATCH-201A",
            "quantity_listed": 5,
            "pickup_window": "Today 17:00-20:00",
        },
    )
    assert cross_store_post.status_code == 403

    # Charity user cannot create donations
    charity_post = client.post(
        "/api/v1/donations",
        headers={"X-Demo-User-Id": "USER-CHR-001"},
        json={
            "store_id": "STORE-001",
            "product_id": "PROD-101",
            "batch_id": "BATCH-101A",
            "quantity_listed": 5,
            "pickup_window": "Today 17:00-20:00",
        },
    )
    assert charity_post.status_code == 403


def test_create_donation_rollback_on_unexpected_db_error(
    client: TestClient, seeded_db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    forecast_ids = _seed_inventory_and_forecasts(client)
    f_id = forecast_ids["PROD-101"]

    def _fail_commit() -> None:
        raise OperationalError("COMMIT", {}, Exception("simulated commit failure"))

    monkeypatch.setattr(seeded_db, "commit", _fail_commit)

    resp = client.post(
        "/api/v1/donations",
        json={
            "store_id": "STORE-001",
            "product_id": "PROD-101",
            "batch_id": "BATCH-101A",
            "forecast_id": f_id,
            "quantity_listed": 10,
            "pickup_window": "Today 16:00-19:00",
        },
    )
    assert resp.status_code == 500
    assert resp.json()["error_code"] == "DATABASE_ERROR"

    monkeypatch.undo()
    assert seeded_db.scalars(select(Donation)).all() == []
    forecast = seeded_db.get(ForecastResult, f_id)
    assert forecast is not None
    assert forecast.status == "pending_review"


def _create_sample_donation(client: TestClient, *, store_id: str = "STORE-001", qty: int = 15) -> int:
    if store_id == "STORE-001":
        product_id, batch_id = "PROD-101", "BATCH-101A"
    else:
        product_id, batch_id = "PROD-201", "BATCH-201A"
    resp = client.post(
        "/api/v1/donations",
        json={
            "store_id": store_id,
            "product_id": product_id,
            "batch_id": batch_id,
            "quantity_listed": qty,
            "pickup_window": "Today 16:00-19:00",
        },
    )
    assert resp.status_code == 201
    return resp.json()["id"]


def test_submit_charity_request_success_and_no_reservation(
    client: TestClient, seeded_db: Session
) -> None:
    _seed_inventory_and_forecasts(client)
    donation_id = _create_sample_donation(client, qty=15)

    resp = client.post(
        f"/api/v1/donations/{donation_id}/requests",
        headers={"X-Demo-User-Id": "USER-CHR-001"},
        json={
            "charity_id": "CHARITY-001",
            "requested_quantity": 6,
            "notes": "Refrigerated van ready at 16:30",
        },
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["donation_id"] == donation_id
    assert body["charity_id"] == "CHARITY-001"
    assert body["charity_name"] == "City Harvest Kitchen"
    assert body["requested_quantity"] == 6
    assert body["match_score"] is None
    assert body["status"] == "pending"

    # Pending requests must NOT reserve or alter donation quantities.
    donation = seeded_db.get(Donation, donation_id)
    assert donation is not None
    assert donation.quantity_listed == 15
    assert donation.quantity_reserved == 0
    assert donation.quantity_remaining == 15
    assert donation.status == "available"


def test_submit_charity_request_validation_duplicate_and_missing_entities(
    client: TestClient, seeded_db: Session
) -> None:
    _seed_inventory_and_forecasts(client)
    donation_id = _create_sample_donation(client, qty=12)

    # Invalid quantity <= 0 -> 422
    bad_qty = client.post(
        f"/api/v1/donations/{donation_id}/requests",
        json={"charity_id": "CHARITY-001", "requested_quantity": 0},
    )
    assert bad_qty.status_code == 422

    # Quantity exceeding listed/remaining -> 409 INSUFFICIENT_QUANTITY
    too_much = client.post(
        f"/api/v1/donations/{donation_id}/requests",
        json={"charity_id": "CHARITY-001", "requested_quantity": 13},
    )
    assert too_much.status_code == 409
    assert too_much.json()["error_code"] == "INSUFFICIENT_QUANTITY"

    # Missing donation -> 404
    missing_don = client.post(
        "/api/v1/donations/99999/requests",
        json={"charity_id": "CHARITY-001", "requested_quantity": 2},
    )
    assert missing_don.status_code == 404
    assert missing_don.json()["error_code"] == "DONATION_NOT_FOUND"

    # Missing charity -> 404
    missing_chr = client.post(
        f"/api/v1/donations/{donation_id}/requests",
        json={"charity_id": "CHARITY-NONE", "requested_quantity": 2},
    )
    assert missing_chr.status_code == 404
    assert missing_chr.json()["error_code"] == "CHARITY_NOT_FOUND"

    # First request from CHARITY-001 succeeds; second active request from same charity fails.
    r1 = client.post(
        f"/api/v1/donations/{donation_id}/requests",
        json={"charity_id": "CHARITY-001", "requested_quantity": 5},
    )
    assert r1.status_code == 201

    dup = client.post(
        f"/api/v1/donations/{donation_id}/requests",
        json={"charity_id": "CHARITY-001", "requested_quantity": 4},
    )
    assert dup.status_code == 409
    assert dup.json()["error_code"] == "DUPLICATE_ACTIVE_REQUEST"

    # A second distinct charity CAN request the same donation.
    r2 = client.post(
        f"/api/v1/donations/{donation_id}/requests",
        json={"charity_id": "CHARITY-002", "requested_quantity": 8},
    )
    assert r2.status_code == 201


def test_list_requests_filtering_and_cross_role_scoping(
    client: TestClient, seeded_db: Session
) -> None:
    _seed_inventory_and_forecasts(client)
    d1 = _create_sample_donation(client, store_id="STORE-001", qty=15)
    d2 = _create_sample_donation(client, store_id="STORE-002", qty=10)

    assert (
        client.post(
            f"/api/v1/donations/{d1}/requests",
            json={"charity_id": "CHARITY-001", "requested_quantity": 5},
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/v1/donations/{d2}/requests",
            json={"charity_id": "CHARITY-002", "requested_quantity": 4},
        ).status_code
        == 201
    )

    # Unscoped filters
    all_reqs = client.get("/api/v1/requests")
    assert all_reqs.status_code == 200
    assert all_reqs.json()["total"] == 2

    by_don = client.get(f"/api/v1/requests?donation_id={d1}&status=pending")
    assert by_don.status_code == 200
    assert by_don.json()["total"] == 1
    assert by_don.json()["items"][0]["charity_id"] == "CHARITY-001"

    # Retailer scoping: USER-RET-001 only sees STORE-001 requests and cannot query STORE-002.
    ret_reqs = client.get("/api/v1/requests", headers={"X-Demo-User-Id": "USER-RET-001"})
    assert ret_reqs.status_code == 200
    assert ret_reqs.json()["total"] == 1
    assert ret_reqs.json()["items"][0]["store_id"] == "STORE-001"

    ret_cross = client.get(
        "/api/v1/requests?store_id=STORE-002",
        headers={"X-Demo-User-Id": "USER-RET-001"},
    )
    assert ret_cross.status_code == 403

    # Charity scoping: USER-CHR-001 only sees CHARITY-001 requests and cannot request/query as CHARITY-002.
    chr_reqs = client.get("/api/v1/requests", headers={"X-Demo-User-Id": "USER-CHR-001"})
    assert chr_reqs.status_code == 200
    assert chr_reqs.json()["total"] == 1
    assert chr_reqs.json()["items"][0]["charity_id"] == "CHARITY-001"

    chr_cross_get = client.get(
        "/api/v1/requests?charity_id=CHARITY-002",
        headers={"X-Demo-User-Id": "USER-CHR-001"},
    )
    assert chr_cross_get.status_code == 403

    chr_cross_post = client.post(
        f"/api/v1/donations/{d1}/requests",
        headers={"X-Demo-User-Id": "USER-CHR-001"},
        json={"charity_id": "CHARITY-002", "requested_quantity": 2},
    )
    assert chr_cross_post.status_code == 403

    # Retailer cannot submit a charity request.
    ret_post_req = client.post(
        f"/api/v1/donations/{d1}/requests",
        headers={"X-Demo-User-Id": "USER-RET-001"},
        json={"charity_id": "CHARITY-001", "requested_quantity": 2},
    )
    assert ret_post_req.status_code == 403


def test_submit_charity_request_rollback_on_db_error(
    client: TestClient, seeded_db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _seed_inventory_and_forecasts(client)
    donation_id = _create_sample_donation(client, qty=10)

    def _fail_commit() -> None:
        raise OperationalError("COMMIT", {}, Exception("simulated request commit failure"))

    monkeypatch.setattr(seeded_db, "commit", _fail_commit)

    resp = client.post(
        f"/api/v1/donations/{donation_id}/requests",
        json={"charity_id": "CHARITY-001", "requested_quantity": 3},
    )
    assert resp.status_code == 500
    assert resp.json()["error_code"] == "DATABASE_ERROR"

    monkeypatch.undo()
    assert seeded_db.scalars(select(DonationRequest)).all() == []


def test_full_request_lifecycle_approve_collect_and_inventory_deduction(
    client: TestClient, seeded_db: Session
) -> None:
    _seed_inventory_and_forecasts(client)
    # BATCH-101A starts with stock_quantity=45; list 20 for donation.
    donation_id = _create_sample_donation(client, qty=20)

    req_resp = client.post(
        f"/api/v1/donations/{donation_id}/requests",
        json={"charity_id": "CHARITY-001", "requested_quantity": 20},
    )
    assert req_resp.status_code == 201
    req_id = req_resp.json()["id"]

    # Approve -> donation becomes 'claimed' (remaining=0, reserved=20)
    app_resp = client.patch(
        f"/api/v1/requests/{req_id}/status",
        headers={"X-Demo-User-Id": "USER-RET-001"},
        json={"status": "approved", "notes": "Approved for afternoon pickup"},
    )
    assert app_resp.status_code == 200
    app_body = app_resp.json()
    assert app_body["status"] == "approved"
    assert app_body["donation_quantities"] == {
        "quantity_listed": 20,
        "quantity_reserved": 20,
        "quantity_remaining": 0,
        "quantity_collected": 0,
        "donation_status": "claimed",
    }

    # Collect full 20 -> donation becomes 'completed', batch stock_quantity becomes 45 - 20 = 25
    col_resp = client.patch(
        f"/api/v1/requests/{req_id}/status",
        headers={"X-Demo-User-Id": "USER-RET-001"},
        json={"status": "collected", "notes": "Picked up in full"},
    )
    assert col_resp.status_code == 200
    col_body = col_resp.json()
    assert col_body["status"] == "collected"
    assert col_body["donation_quantities"] == {
        "quantity_listed": 20,
        "quantity_reserved": 0,
        "quantity_remaining": 0,
        "quantity_collected": 20,
        "donation_status": "completed",
    }

    collections = seeded_db.scalars(select(CollectionRecord)).all()
    assert len(collections) == 1
    assert collections[0].collected_quantity == 20
    assert collections[0].estimated_value_saved == Decimal("70.00")

    batch = seeded_db.scalar(
        select(InventoryBatch).where(InventoryBatch.batch_code == "BATCH-101A")
    )
    assert batch is not None
    assert batch.stock_quantity == 25

    # Already-collected 20 units cannot be re-listed: trying to list 26 fails, listing 25 succeeds.
    too_high = client.post(
        "/api/v1/donations",
        json={
            "store_id": "STORE-001",
            "product_id": "PROD-101",
            "batch_id": "BATCH-101A",
            "quantity_listed": 26,
            "pickup_window": "Tomorrow 09:00-12:00",
        },
    )
    assert too_high.status_code == 409
    assert too_high.json()["error_code"] == "INSUFFICIENT_INVENTORY"

    ok_remaining = client.post(
        "/api/v1/donations",
        json={
            "store_id": "STORE-001",
            "product_id": "PROD-101",
            "batch_id": "BATCH-101A",
            "quantity_listed": 25,
            "pickup_window": "Tomorrow 09:00-12:00",
        },
    )
    assert ok_remaining.status_code == 201


def test_partial_collection_releases_uncollected_qty_and_allows_subsequent_donation(
    client: TestClient, seeded_db: Session
) -> None:
    _seed_inventory_and_forecasts(client)
    # BATCH-101A has 45 units. List 20 units in Donation 1 -> 25 unallocated.
    d1 = _create_sample_donation(client, qty=20)

    r1 = client.post(
        f"/api/v1/donations/{d1}/requests",
        json={"charity_id": "CHARITY-001", "requested_quantity": 15},
    )
    assert r1.status_code == 201
    req_id = r1.json()["id"]

    assert (
        client.patch(
            f"/api/v1/requests/{req_id}/status",
            json={"status": "approved"},
        ).status_code
        == 200
    )

    # Partial collection of 11 out of 15 approved units:
    # reserved: 15 -> 0, collected: 0 -> 11, remaining: 5 + (15 - 11) = 9, status -> partially_claimed
    partial = client.patch(
        f"/api/v1/requests/{req_id}/status",
        json={"status": "collected", "collected_quantity": 11},
    )
    assert partial.status_code == 200
    assert partial.json()["donation_quantities"] == {
        "quantity_listed": 20,
        "quantity_reserved": 0,
        "quantity_remaining": 9,
        "quantity_collected": 11,
        "donation_status": "partially_claimed",
    }

    batch = seeded_db.scalar(
        select(InventoryBatch).where(InventoryBatch.batch_code == "BATCH-101A")
    )
    assert batch is not None
    assert batch.stock_quantity == 34  # 45 - 11 collected

    # Outstanding commitment on Donation 1 is reserved(0) + remaining(9) = 9.
    # Available for a new Donation 2 = 34 - 9 = 25 (NOT 34 - 20 = 14!).
    d2_fail = client.post(
        "/api/v1/donations",
        json={
            "store_id": "STORE-001",
            "product_id": "PROD-101",
            "batch_id": "BATCH-101A",
            "quantity_listed": 26,
            "pickup_window": "Tomorrow 09:00-12:00",
        },
    )
    assert d2_fail.status_code == 409
    assert d2_fail.json()["error_code"] == "INSUFFICIENT_INVENTORY"

    d2_ok = client.post(
        "/api/v1/donations",
        json={
            "store_id": "STORE-001",
            "product_id": "PROD-101",
            "batch_id": "BATCH-101A",
            "quantity_listed": 25,
            "pickup_window": "Tomorrow 09:00-12:00",
        },
    )
    assert d2_ok.status_code == 201

    # Re-importing CSV below outstanding commitments (9 + 25 = 34) must be rejected.
    d_soon = (date.today() + timedelta(days=2)).isoformat()
    low_csv = (
        "store_id,product_id,product_name,category,batch_id,stock_quantity,expiry_date,unit_price\n"
        f"STORE-001,PROD-101,Greek Yogurt 500g,Dairy,BATCH-101A,33,{d_soon},3.50\n"
    ).encode("utf-8")
    reimp = client.post(
        "/api/v1/inventory/import",
        files={"file": ("below_commit.csv", low_csv, "text/csv")},
    )
    assert reimp.status_code == 200
    assert reimp.json()["rejected_rows"] == 1
    assert reimp.json()["errors"][0]["error_code"] == "STOCK_BELOW_COMMITTED"


def test_cancellation_and_rejection_release_reservations_and_recompute_status(
    client: TestClient, seeded_db: Session
) -> None:
    _seed_inventory_and_forecasts(client)
    donation_id = _create_sample_donation(client, qty=10)

    r_pend_cancel = client.post(
        f"/api/v1/donations/{donation_id}/requests",
        json={"charity_id": "CHARITY-001", "requested_quantity": 4},
    ).json()["id"]

    # Cancelling a pending request leaves donation available (10 remaining)
    c1 = client.patch(
        f"/api/v1/requests/{r_pend_cancel}/status",
        headers={"X-Demo-User-Id": "USER-CHR-001"},
        json={"status": "cancelled"},
    )
    assert c1.status_code == 200
    assert c1.json()["donation_quantities"] == {
        "quantity_listed": 10,
        "quantity_reserved": 0,
        "quantity_remaining": 10,
        "quantity_collected": 0,
        "donation_status": "available",
    }

    # Approve 10 units -> donation becomes 'claimed', then cancel -> releases back to 'available'
    r_app_cancel = client.post(
        f"/api/v1/donations/{donation_id}/requests",
        json={"charity_id": "CHARITY-001", "requested_quantity": 10},
    ).json()["id"]
    assert (
        client.patch(
            f"/api/v1/requests/{r_app_cancel}/status",
            json={"status": "approved"},
        ).status_code
        == 200
    )
    c2 = client.patch(
        f"/api/v1/requests/{r_app_cancel}/status",
        headers={"X-Demo-User-Id": "USER-CHR-001"},
        json={"status": "cancelled"},
    )
    assert c2.status_code == 200
    assert c2.json()["donation_quantities"] == {
        "quantity_listed": 10,
        "quantity_reserved": 0,
        "quantity_remaining": 10,
        "quantity_collected": 0,
        "donation_status": "available",
    }

    # Approve 6 units -> 'partially_claimed', then retailer rejects -> back to 'available'
    r_app_reject = client.post(
        f"/api/v1/donations/{donation_id}/requests",
        json={"charity_id": "CHARITY-002", "requested_quantity": 6},
    ).json()["id"]
    app_rej = client.patch(
        f"/api/v1/requests/{r_app_reject}/status",
        json={"status": "approved"},
    )
    assert app_rej.status_code == 200
    assert app_rej.json()["donation_quantities"]["donation_status"] == "partially_claimed"

    rej = client.patch(
        f"/api/v1/requests/{r_app_reject}/status",
        headers={"X-Demo-User-Id": "USER-RET-001"},
        json={"status": "rejected"},
    )
    assert rej.status_code == 200
    assert rej.json()["donation_quantities"] == {
        "quantity_listed": 10,
        "quantity_reserved": 0,
        "quantity_remaining": 10,
        "quantity_collected": 0,
        "donation_status": "available",
    }


def test_duplicate_transitions_insufficient_qty_and_invalid_collection_qty(
    client: TestClient, seeded_db: Session
) -> None:
    _seed_inventory_and_forecasts(client)
    donation_id = _create_sample_donation(client, qty=10)

    r1 = client.post(
        f"/api/v1/donations/{donation_id}/requests",
        json={"charity_id": "CHARITY-001", "requested_quantity": 7},
    ).json()["id"]
    r2 = client.post(
        f"/api/v1/donations/{donation_id}/requests",
        json={"charity_id": "CHARITY-002", "requested_quantity": 6},
    ).json()["id"]

    # Pending -> collected directly must fail
    bad_direct = client.patch(
        f"/api/v1/requests/{r1}/status",
        json={"status": "collected"},
    )
    assert bad_direct.status_code == 409
    assert bad_direct.json()["error_code"] == "INVALID_STATUS_TRANSITION"

    # Approve r1 (7 units); r2 (6 units) now exceeds remaining (3) -> 409 INSUFFICIENT_QUANTITY
    assert (
        client.patch(f"/api/v1/requests/{r1}/status", json={"status": "approved"}).status_code
        == 200
    )
    # Duplicate approval on r1 must fail without double-reserving
    dup_app = client.patch(f"/api/v1/requests/{r1}/status", json={"status": "approved"})
    assert dup_app.status_code == 409
    assert dup_app.json()["error_code"] == "INVALID_STATUS_TRANSITION"

    insufficient = client.patch(f"/api/v1/requests/{r2}/status", json={"status": "approved"})
    assert insufficient.status_code == 409
    assert insufficient.json()["error_code"] == "INSUFFICIENT_QUANTITY"

    # collected_quantity > requested_quantity -> 409 INVALID_COLLECTION_QUANTITY
    over_collect = client.patch(
        f"/api/v1/requests/{r1}/status",
        json={"status": "collected", "collected_quantity": 8},
    )
    assert over_collect.status_code == 409
    assert over_collect.json()["error_code"] == "INVALID_COLLECTION_QUANTITY"

    # Collect r1 once, then second collection attempt must fail without duplicate CollectionRecord
    assert (
        client.patch(f"/api/v1/requests/{r1}/status", json={"status": "collected"}).status_code
        == 200
    )
    dup_collect = client.patch(
        f"/api/v1/requests/{r1}/status",
        json={"status": "collected"},
    )
    assert dup_collect.status_code == 409
    assert dup_collect.json()["error_code"] == "INVALID_STATUS_TRANSITION"
    assert len(seeded_db.scalars(select(CollectionRecord)).all()) == 1


def test_expired_donation_blocks_approval_and_collection_but_allows_cancellation(
    client: TestClient, seeded_db: Session
) -> None:
    _seed_inventory_and_forecasts(client)
    donation_id = _create_sample_donation(client, qty=10)

    r_pending = client.post(
        f"/api/v1/donations/{donation_id}/requests",
        json={"charity_id": "CHARITY-001", "requested_quantity": 4},
    ).json()["id"]
    r_approved = client.post(
        f"/api/v1/donations/{donation_id}/requests",
        json={"charity_id": "CHARITY-002", "requested_quantity": 4},
    ).json()["id"]
    assert (
        client.patch(
            f"/api/v1/requests/{r_approved}/status",
            json={"status": "approved"},
        ).status_code
        == 200
    )

    # Simulate time passing past expiry_date
    donation = seeded_db.get(Donation, donation_id)
    assert donation is not None
    donation.expiry_date = date.today() - timedelta(days=1)
    seeded_db.commit()

    exp_approve = client.patch(
        f"/api/v1/requests/{r_pending}/status",
        json={"status": "approved"},
    )
    assert exp_approve.status_code == 409
    assert exp_approve.json()["error_code"] == "EXPIRED_DONATION"

    exp_collect = client.patch(
        f"/api/v1/requests/{r_approved}/status",
        json={"status": "collected"},
    )
    assert exp_collect.status_code == 409
    assert exp_collect.json()["error_code"] == "EXPIRED_DONATION"

    # Cancellation of the approved request is still allowed to release the reservation.
    cancel_ok = client.patch(
        f"/api/v1/requests/{r_approved}/status",
        json={"status": "cancelled"},
    )
    assert cancel_ok.status_code == 200
    assert cancel_ok.json()["donation_quantities"]["quantity_reserved"] == 0


def test_status_transition_role_permissions_and_rollback(
    client: TestClient, seeded_db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    _seed_inventory_and_forecasts(client)
    d1 = _create_sample_donation(client, store_id="STORE-001", qty=10)
    req_id = client.post(
        f"/api/v1/donations/{d1}/requests",
        json={"charity_id": "CHARITY-001", "requested_quantity": 4},
    ).json()["id"]

    # Charity cannot approve its own request
    chr_approve = client.patch(
        f"/api/v1/requests/{req_id}/status",
        headers={"X-Demo-User-Id": "USER-CHR-001"},
        json={"status": "approved"},
    )
    assert chr_approve.status_code == 403

    # Retailer cannot impersonate charity to cancel
    ret_cancel = client.patch(
        f"/api/v1/requests/{req_id}/status",
        headers={"X-Demo-User-Id": "USER-RET-001"},
        json={"status": "cancelled"},
    )
    assert ret_cancel.status_code == 403

    # STORE-001 retailer cannot approve a STORE-002 donation's request
    d2 = _create_sample_donation(client, store_id="STORE-002", qty=10)
    req2_id = client.post(
        f"/api/v1/donations/{d2}/requests",
        json={"charity_id": "CHARITY-001", "requested_quantity": 3},
    ).json()["id"]
    cross_ret = client.patch(
        f"/api/v1/requests/{req2_id}/status",
        headers={"X-Demo-User-Id": "USER-RET-001"},
        json={"status": "approved"},
    )
    assert cross_ret.status_code == 403

    # Unexpected DB failure during status update rolls back atomically
    def _fail_commit() -> None:
        raise OperationalError("COMMIT", {}, Exception("simulated transition outage"))

    monkeypatch.setattr(seeded_db, "commit", _fail_commit)
    err_resp = client.patch(
        f"/api/v1/requests/{req_id}/status",
        json={"status": "approved"},
    )
    assert err_resp.status_code == 500
    assert err_resp.json()["error_code"] == "DATABASE_ERROR"

    monkeypatch.undo()
    req_obj = seeded_db.get(DonationRequest, req_id)
    don_obj = seeded_db.get(Donation, d1)
    assert req_obj is not None and req_obj.status == "pending"
    assert don_obj is not None and don_obj.quantity_reserved == 0
    assert don_obj.quantity_remaining == 10


def test_postgresql_concurrent_approvals_and_collections(
    client: TestClient, seeded_db: Session, pg_engine
) -> None:
    """Exercise real PostgreSQL SELECT ... FOR UPDATE locking across independent sessions."""
    if pg_engine is None:
        pytest.skip("PostgreSQL required for SELECT ... FOR UPDATE concurrency test")

    _seed_inventory_and_forecasts(client)
    donation_id = _create_sample_donation(client, qty=10)

    r1_id = client.post(
        f"/api/v1/donations/{donation_id}/requests",
        json={"charity_id": "CHARITY-001", "requested_quantity": 8},
    ).json()["id"]
    r2_id = client.post(
        f"/api/v1/donations/{donation_id}/requests",
        json={"charity_id": "CHARITY-002", "requested_quantity": 8},
    ).json()["id"]

    session_factory = sessionmaker(autocommit=False, autoflush=False, bind=pg_engine)
    barrier = threading.Barrier(2)

    def _approve_in_thread(req_id: int) -> str:
        barrier.wait(timeout=5)
        with session_factory() as thread_db:
            try:
                update_request_status(
                    thread_db,
                    request_id=req_id,
                    payload=DonationRequestStatusUpdate(status="approved"),
                )
                return "APPROVED"
            except DomainError as exc:
                return exc.error_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        outcomes = list(pool.map(_approve_in_thread, [r1_id, r2_id]))

    assert sorted(outcomes) == ["APPROVED", "INSUFFICIENT_QUANTITY"]

    seeded_db.expire_all()
    donation = seeded_db.get(Donation, donation_id)
    assert donation is not None
    assert donation.quantity_listed == 10
    assert donation.quantity_reserved == 8
    assert donation.quantity_remaining == 2
    assert donation.quantity_collected == 0
    assert donation.status == "partially_claimed"

    # Concurrent collection race on the single approved request
    approved_req = seeded_db.scalar(
        select(DonationRequest).where(
            DonationRequest.donation_id == donation_id,
            DonationRequest.status == "approved",
        )
    )
    assert approved_req is not None

    collect_barrier = threading.Barrier(2)

    def _collect_in_thread(_: int) -> str:
        collect_barrier.wait(timeout=5)
        with session_factory() as thread_db:
            try:
                update_request_status(
                    thread_db,
                    request_id=approved_req.id,
                    payload=DonationRequestStatusUpdate(status="collected"),
                )
                return "COLLECTED"
            except DomainError as exc:
                return exc.error_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        collect_outcomes = list(pool.map(_collect_in_thread, [0, 1]))

    assert sorted(collect_outcomes) == ["COLLECTED", "INVALID_STATUS_TRANSITION"]

    seeded_db.expire_all()
    assert len(seeded_db.scalars(select(CollectionRecord)).all()) == 1
    donation = seeded_db.get(Donation, donation_id)
    assert donation is not None
    assert donation.quantity_reserved == 0
    assert donation.quantity_remaining == 2
    assert donation.quantity_collected == 8
    assert donation.status == "partially_claimed"
