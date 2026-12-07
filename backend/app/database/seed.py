"""Idempotent demo seed script for stores, charities, and demo users."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database.connection import SessionLocal, init_db
from app.models.charity import Charity
from app.models.store import Store
from app.models.user import User

DEMO_STORES = [
    {
        "store_code": "STORE-001",
        "name": "FreshMart Central",
        "location": "Downtown District",
        "contact_email": "manager@freshmart-demo.local",
    },
    {
        "store_code": "STORE-002",
        "name": "GreenGrocer North",
        "location": "Northside Market",
        "contact_email": "ops@greengrocer-demo.local",
    },
]

DEMO_CHARITIES = [
    {
        "charity_code": "CHARITY-001",
        "name": "City Harvest Kitchen",
        "location": "Downtown District",
        "accepted_categories": ["Dairy", "Produce", "Bakery", "Prepared Meals"],
        "contact_email": "intake@cityharvest-demo.local",
    },
    {
        "charity_code": "CHARITY-002",
        "name": "Neighborhood Food Bridge",
        "location": "Northside Market",
        "accepted_categories": ["Produce", "Dry Goods", "Bakery", "Beverages"],
        "contact_email": "hello@foodbridge-demo.local",
    },
]


def seed_demo_data(db: Session) -> dict[str, int]:
    """Insert demo stores, charities, and users if they do not already exist."""
    stores_created = 0
    charities_created = 0
    users_created = 0

    store_map: dict[str, Store] = {}
    for item in DEMO_STORES:
        existing = db.scalar(select(Store).where(Store.store_code == item["store_code"]))
        if existing is None:
            existing = Store(**item)
            db.add(existing)
            db.flush()
            stores_created += 1
        store_map[item["store_code"]] = existing

    charity_map: dict[str, Charity] = {}
    for item in DEMO_CHARITIES:
        existing = db.scalar(select(Charity).where(Charity.charity_code == item["charity_code"]))
        if existing is None:
            existing = Charity(**item)
            db.add(existing)
            db.flush()
            charities_created += 1
        charity_map[item["charity_code"]] = existing

    demo_users = [
        {
            "user_code": "USER-RET-001",
            "email": "retailer1@foodloop-demo.local",
            "full_name": "Alex Rivera (FreshMart)",
            "role": "retailer",
            "store_id": store_map["STORE-001"].id,
            "charity_id": None,
        },
        {
            "user_code": "USER-CHR-001",
            "email": "charity1@foodloop-demo.local",
            "full_name": "Samira Patel (City Harvest)",
            "role": "charity",
            "store_id": None,
            "charity_id": charity_map["CHARITY-001"].id,
        },
        {
            "user_code": "USER-ADM-001",
            "email": "admin@foodloop-demo.local",
            "full_name": "FoodLoop Demo Admin",
            "role": "admin",
            "store_id": None,
            "charity_id": None,
        },
    ]

    for item in demo_users:
        existing_user = db.scalar(select(User).where(User.user_code == item["user_code"]))
        if existing_user is None:
            db.add(User(**item))
            users_created += 1

    db.commit()
    return {
        "stores_created": stores_created,
        "charities_created": charities_created,
        "users_created": users_created,
    }


if __name__ == "__main__":
    init_db()
    with SessionLocal() as session:
        summary = seed_demo_data(session)
    print(f"Seed complete: {summary}")
