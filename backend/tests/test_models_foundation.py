"""Foundation tests: health endpoint, seed idempotency, and DB constraints."""

from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database.seed import seed_demo_data
from app.models import (
    Charity,
    CollectionRecord,
    Donation,
    DonationRequest,
    InventoryBatch,
    Product,
    SalesRecord,
    Store,
    User,
)


def test_health_endpoint(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "connected"}


def test_seed_demo_data_is_idempotent(db_session: Session) -> None:
    first = seed_demo_data(db_session)
    assert first == {"stores_created": 2, "charities_created": 2, "users_created": 3}

    second = seed_demo_data(db_session)
    assert second == {"stores_created": 0, "charities_created": 0, "users_created": 0}

    assert len(db_session.scalars(select(Store)).all()) == 2
    assert len(db_session.scalars(select(Charity)).all()) == 2
    assert len(db_session.scalars(select(User)).all()) == 3


def test_inventory_batch_unique_identity_and_nonneg_constraints(seeded_db: Session) -> None:
    store = seeded_db.scalar(select(Store).where(Store.store_code == "STORE-001"))
    assert store is not None
    product = Product(
        product_code="PROD-101",
        product_name="Greek Yogurt 500g",
        category="Dairy",
        default_unit_price=Decimal("3.50"),
    )
    seeded_db.add(product)
    seeded_db.flush()

    batch = InventoryBatch(
        store_id=store.id,
        product_id=product.id,
        batch_code="BATCH-01",
        stock_quantity=20,
        expiry_date=date(2026, 12, 12),
        unit_price=Decimal("3.50"),
    )
    seeded_db.add(batch)
    seeded_db.commit()

    # Duplicate (store_id, product_id, batch_code) must fail at DB level.
    dup = InventoryBatch(
        store_id=store.id,
        product_id=product.id,
        batch_code="BATCH-01",
        stock_quantity=10,
        expiry_date=date(2026, 12, 12),
        unit_price=Decimal("3.50"),
    )
    seeded_db.add(dup)
    with pytest.raises(IntegrityError):
        seeded_db.commit()
    seeded_db.rollback()

    # Negative stock_quantity must fail CHECK constraint.
    neg_batch = InventoryBatch(
        store_id=store.id,
        product_id=product.id,
        batch_code="BATCH-02",
        stock_quantity=-1,
        expiry_date=date(2026, 12, 12),
        unit_price=Decimal("3.50"),
    )
    seeded_db.add(neg_batch)
    with pytest.raises(IntegrityError):
        seeded_db.commit()
    seeded_db.rollback()


def test_sales_record_unique_daily_aggregate_constraint(seeded_db: Session) -> None:
    store = seeded_db.scalar(select(Store).where(Store.store_code == "STORE-001"))
    assert store is not None
    product = Product(
        product_code="PROD-102",
        product_name="Sourdough Loaf",
        category="Bakery",
        default_unit_price=Decimal("4.20"),
    )
    seeded_db.add(product)
    seeded_db.flush()

    sale = SalesRecord(
        sale_date=date(2026, 12, 1),
        store_id=store.id,
        product_id=product.id,
        units_sold=12,
    )
    seeded_db.add(sale)
    seeded_db.commit()

    dup_sale = SalesRecord(
        sale_date=date(2026, 12, 1),
        store_id=store.id,
        product_id=product.id,
        units_sold=5,
    )
    seeded_db.add(dup_sale)
    with pytest.raises(IntegrityError):
        seeded_db.commit()
    seeded_db.rollback()


def test_donation_quantity_balance_and_unique_collection_constraints(seeded_db: Session) -> None:
    store = seeded_db.scalar(select(Store).where(Store.store_code == "STORE-001"))
    charity = seeded_db.scalar(select(Charity).where(Charity.charity_code == "CHARITY-001"))
    assert store is not None and charity is not None

    product = Product(
        product_code="PROD-103",
        product_name="Fresh Strawberries",
        category="Produce",
        default_unit_price=Decimal("5.00"),
    )
    seeded_db.add(product)
    seeded_db.commit()

    # Imbalanced quantities violate ck_donation_qty_balance.
    bad_donation = Donation(
        store_id=store.id,
        product_id=product.id,
        quantity_listed=10,
        quantity_reserved=4,
        quantity_remaining=8,
        quantity_collected=0,
        unit_price=Decimal("5.00"),
        expiry_date=date(2026, 12, 10),
    )
    seeded_db.add(bad_donation)
    with pytest.raises(IntegrityError):
        seeded_db.commit()
    seeded_db.rollback()

    # Negative quantity_remaining violates ck_donation_qty_remaining_nonneg even if balanced.
    neg_donation = Donation(
        store_id=store.id,
        product_id=product.id,
        quantity_listed=10,
        quantity_reserved=12,
        quantity_remaining=-2,
        quantity_collected=0,
        unit_price=Decimal("5.00"),
        expiry_date=date(2026, 12, 10),
    )
    seeded_db.add(neg_donation)
    with pytest.raises(IntegrityError):
        seeded_db.commit()
    seeded_db.rollback()

    # Valid balanced donation + request + unique collection record.
    donation = Donation(
        store_id=store.id,
        product_id=product.id,
        quantity_listed=10,
        quantity_reserved=0,
        quantity_remaining=6,
        quantity_collected=4,
        unit_price=Decimal("5.00"),
        expiry_date=date(2026, 12, 10),
        status="partially_claimed",
    )
    seeded_db.add(donation)
    seeded_db.flush()

    req = DonationRequest(
        donation_id=donation.id,
        charity_id=charity.id,
        requested_quantity=4,
        status="collected",
    )
    seeded_db.add(req)
    seeded_db.flush()

    c1 = CollectionRecord(
        donation_id=donation.id,
        donation_request_id=req.id,
        charity_id=charity.id,
        collected_quantity=4,
        estimated_value_saved=Decimal("20.00"),
    )
    seeded_db.add(c1)
    seeded_db.commit()

    # Duplicate collection record for the same request must fail.
    c2 = CollectionRecord(
        donation_id=donation.id,
        donation_request_id=req.id,
        charity_id=charity.id,
        collected_quantity=4,
        estimated_value_saved=Decimal("20.00"),
    )
    seeded_db.add(c2)
    with pytest.raises(IntegrityError):
        seeded_db.commit()
    seeded_db.rollback()
