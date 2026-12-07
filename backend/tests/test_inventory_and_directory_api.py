"""Tests for Stage B endpoints: GET /inventory, GET /inventory/{product_id}, /stores, /charities."""

from datetime import date, timedelta

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


def _seed_sample_inventory_via_import(client: TestClient) -> None:
    today = date.today()
    d_soon = (today + timedelta(days=2)).isoformat()
    d_later = (today + timedelta(days=12)).isoformat()
    d_past = (today - timedelta(days=1)).isoformat()

    csv_payload = (
        "store_id,product_id,product_name,category,batch_id,stock_quantity,expiry_date,unit_price\n"
        f"STORE-001,PROD-101,Greek Yogurt 500g,Dairy,B-101A,45,{d_soon},3.50\n"
        f"STORE-001,PROD-102,Sourdough Loaf,Bakery,B-102A,20,{d_later},4.20\n"
        f"STORE-001,PROD-103,Expired Berry Mix,Produce,B-103A,5,{d_past},4.90\n"
        f"STORE-002,PROD-101,Greek Yogurt 500g,Dairy,B-101B,30,{d_soon},3.50\n"
        f"STORE-002,PROD-201,Almond Milk 1L,Beverages,B-201A,18,{d_later},3.90\n"
    ).encode("utf-8")

    resp = client.post(
        "/api/v1/inventory/import",
        files={"file": ("stage_b_seed.csv", csv_payload, "text/csv")},
    )
    assert resp.status_code == 200
    assert resp.json()["imported_rows"] == 5


def test_list_inventory_empty_and_filtered(client: TestClient, seeded_db: Session) -> None:
    empty_resp = client.get("/api/v1/inventory")
    assert empty_resp.status_code == 200
    assert empty_resp.json() == {"total": 0, "items": []}

    _seed_sample_inventory_via_import(client)

    # Unfiltered list
    all_resp = client.get("/api/v1/inventory")
    assert all_resp.status_code == 200
    assert all_resp.json()["total"] == 5

    # Store filter
    store1 = client.get("/api/v1/inventory?store_id=STORE-001")
    assert store1.status_code == 200
    assert store1.json()["total"] == 3
    assert all(item["store_id"] == "STORE-001" for item in store1.json()["items"])

    # Case-insensitive category filter
    dairy = client.get("/api/v1/inventory?category=dairy")
    assert dairy.status_code == 200
    assert dairy.json()["total"] == 2
    assert {item["store_id"] for item in dairy.json()["items"]} == {"STORE-001", "STORE-002"}

    # Expiring within 3 days (should include d_soon, exclude d_later and d_past)
    expiring = client.get("/api/v1/inventory?expiring_within_days=3")
    assert expiring.status_code == 200
    assert expiring.json()["total"] == 2
    assert all(item["status"] == "near_expiry" for item in expiring.json()["items"])
    assert all(0 <= item["days_until_expiry"] <= 3 for item in expiring.json()["items"])

    # Search filter
    search = client.get("/api/v1/inventory?search=sourdough")
    assert search.status_code == 200
    assert search.json()["total"] == 1
    assert search.json()["items"][0]["product_id"] == "PROD-102"

    # Pagination
    paged = client.get("/api/v1/inventory?limit=2&offset=2")
    assert paged.status_code == 200
    assert paged.json()["total"] == 5
    assert len(paged.json()["items"]) == 2


def test_list_inventory_retailer_demo_scoping(client: TestClient, seeded_db: Session) -> None:
    _seed_sample_inventory_via_import(client)

    # USER-RET-001 belongs to STORE-001; omitting store_id auto-scopes to STORE-001.
    scoped = client.get("/api/v1/inventory", headers={"X-Demo-User-Id": "USER-RET-001"})
    assert scoped.status_code == 200
    assert scoped.json()["total"] == 3
    assert all(item["store_id"] == "STORE-001" for item in scoped.json()["items"])

    # Accessing another store must return 403.
    forbidden = client.get(
        "/api/v1/inventory?store_id=STORE-002",
        headers={"X-Demo-User-Id": "USER-RET-001"},
    )
    assert forbidden.status_code == 403
    assert forbidden.json()["error_code"] == "DEMO_ACCESS_DENIED"

    # Unknown demo user must return 403.
    unknown = client.get("/api/v1/inventory", headers={"X-Demo-User-Id": "USER-NONE"})
    assert unknown.status_code == 403
    assert unknown.json()["error_code"] == "DEMO_ACCESS_DENIED"


def test_get_product_inventory_detail_and_scoping(client: TestClient, seeded_db: Session) -> None:
    _seed_sample_inventory_via_import(client)

    # Across all stores
    detail_all = client.get("/api/v1/inventory/PROD-101")
    assert detail_all.status_code == 200
    body_all = detail_all.json()
    assert body_all["product_id"] == "PROD-101"
    assert body_all["total_stock_quantity"] == 75
    assert len(body_all["batches"]) == 2

    # Scoped to STORE-001 via retailer header
    detail_scoped = client.get(
        "/api/v1/inventory/PROD-101",
        headers={"X-Demo-User-Id": "USER-RET-001"},
    )
    assert detail_scoped.status_code == 200
    body_scoped = detail_scoped.json()
    assert body_scoped["total_stock_quantity"] == 45
    assert len(body_scoped["batches"]) == 1
    assert body_scoped["batches"][0]["store_id"] == "STORE-001"

    # Product existing only in STORE-002 must not leak to STORE-001 retailer
    other_store_prod = client.get(
        "/api/v1/inventory/PROD-201",
        headers={"X-Demo-User-Id": "USER-RET-001"},
    )
    assert other_store_prod.status_code == 404
    assert other_store_prod.json()["error_code"] == "PRODUCT_NOT_FOUND"

    # Unknown product returns 404
    missing = client.get("/api/v1/inventory/PROD-DOES-NOT-EXIST")
    assert missing.status_code == 404
    assert missing.json()["error_code"] == "PRODUCT_NOT_FOUND"


def test_get_stores_and_charities_filtering_and_pagination(
    client: TestClient, seeded_db: Session
) -> None:
    stores_resp = client.get("/api/v1/stores")
    assert stores_resp.status_code == 200
    assert stores_resp.json()["total"] == 2
    assert [s["store_id"] for s in stores_resp.json()["items"]] == ["STORE-001", "STORE-002"]

    stores_search = client.get("/api/v1/stores?search=freshmart")
    assert stores_search.status_code == 200
    assert stores_search.json()["total"] == 1
    assert stores_search.json()["items"][0]["store_id"] == "STORE-001"

    charities_resp = client.get("/api/v1/charities")
    assert charities_resp.status_code == 200
    assert charities_resp.json()["total"] == 2

    # Dairy is only accepted by CHARITY-001 in seed data
    dairy_charities = client.get("/api/v1/charities?category=dairy")
    assert dairy_charities.status_code == 200
    assert dairy_charities.json()["total"] == 1
    assert dairy_charities.json()["items"][0]["charity_id"] == "CHARITY-001"

    # Produce is accepted by both seeded charities; test pagination
    produce_page = client.get("/api/v1/charities?category=Produce&limit=1&offset=1")
    assert produce_page.status_code == 200
    assert produce_page.json()["total"] == 2
    assert len(produce_page.json()["items"]) == 1
    assert produce_page.json()["items"][0]["charity_id"] == "CHARITY-002"
