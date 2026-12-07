"""Directory query service for stores and charities."""

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.charity import Charity
from app.models.store import Store
from app.schemas.directory import (
    CharityItem,
    CharityListResponse,
    StoreItem,
    StoreListResponse,
)


def list_stores(
    db: Session,
    *,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> StoreListResponse:
    """List participating stores with optional search and pagination."""
    stmt = select(Store)
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Store.store_code.ilike(pattern),
                Store.name.ilike(pattern),
                Store.location.ilike(pattern),
            )
        )

    total = int(
        db.scalar(select(func.count()).select_from(stmt.with_only_columns(Store.id).subquery())) or 0
    )
    stores = db.scalars(stmt.order_by(Store.store_code.asc()).offset(offset).limit(limit)).all()

    return StoreListResponse(
        total=total,
        items=[
            StoreItem(
                store_id=store.store_code,
                name=store.name,
                location=store.location,
                contact_email=store.contact_email,
                created_at=store.created_at,
            )
            for store in stores
        ],
    )


def list_charities(
    db: Session,
    *,
    category: str | None = None,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> CharityListResponse:
    """List registered charities with optional category/search filtering and pagination."""
    stmt = select(Charity)
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Charity.charity_code.ilike(pattern),
                Charity.name.ilike(pattern),
                Charity.location.ilike(pattern),
            )
        )

    charities = db.scalars(stmt.order_by(Charity.charity_code.asc())).all()
    if category and category.strip():
        target = category.strip().lower()
        charities = [
            charity
            for charity in charities
            if any(c.strip().lower() == target for c in (charity.accepted_categories or []))
        ]

    total = len(charities)
    page = charities[offset : offset + limit]

    return CharityListResponse(
        total=total,
        items=[
            CharityItem(
                charity_id=charity.charity_code,
                name=charity.name,
                location=charity.location,
                accepted_categories=list(charity.accepted_categories or []),
                contact_email=charity.contact_email,
                created_at=charity.created_at,
            )
            for charity in page
        ],
    )
