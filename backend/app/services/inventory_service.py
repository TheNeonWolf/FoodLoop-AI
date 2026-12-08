"""Inventory query, scoping, and batch status service functions."""

from datetime import date, timedelta

from fastapi import status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.exceptions import DomainError
from app.models.donation import Donation
from app.models.inventory import InventoryBatch
from app.models.product import Product
from app.models.store import Store
from app.models.user import User
from app.schemas.inventory import (
    InventoryItem,
    InventoryListResponse,
    ProductBatchDetail,
    ProductInventoryDetailResponse,
)

ACTIVE_DONATION_STATUSES = ("available", "partially_claimed", "claimed")


def get_batch_committed_quantity(db: Session, batch_id: int) -> int:
    """Return total uncollected units currently committed to active donations for a batch."""
    committed = db.scalar(
        select(
            func.coalesce(
                func.sum(Donation.quantity_reserved + Donation.quantity_remaining),
                0,
            )
        ).where(
            Donation.batch_id == batch_id,
            Donation.status.in_(ACTIVE_DONATION_STATUSES),
        )
    )
    return int(committed or 0)


def get_batch_available_for_donation(db: Session, batch: InventoryBatch) -> int:
    """Single source of truth for unallocated batch stock available for donation."""
    committed = get_batch_committed_quantity(db, batch.id)
    return max(0, batch.stock_quantity - committed)


def get_demo_user(db: Session, demo_user_id: str) -> User:
    """Look up a demo user or raise 403 DEMO_ACCESS_DENIED."""
    user = db.scalar(
        select(User)
        .options(joinedload(User.store), joinedload(User.charity))
        .where(User.user_code == demo_user_id)
    )
    if user is None:
        raise DomainError(
            status_code=status.HTTP_403_FORBIDDEN,
            error_code="DEMO_ACCESS_DENIED",
            message=f"Unknown demo user '{demo_user_id}'",
        )
    return user


def compute_batch_status(
    expiry_date: date,
    today: date,
    near_expiry_days: int,
    current_status: str | None = None,
) -> str:
    """Compute inventory batch status based on expiry timeline."""
    if current_status == "donated":
        return "donated"
    days_remaining = (expiry_date - today).days
    if days_remaining < 0:
        return "expired"
    if days_remaining <= near_expiry_days:
        return "near_expiry"
    return "active"


def resolve_store_scope(
    db: Session,
    requested_store_id: str | None,
    demo_user_id: str | None,
) -> str | None:
    """Enforce demo-level retailer store scoping when X-Demo-User-Id is provided."""
    if not demo_user_id:
        return requested_store_id

    user = get_demo_user(db, demo_user_id)

    if user.role == "retailer":
        if user.store is None:
            raise DomainError(
                status_code=status.HTTP_403_FORBIDDEN,
                error_code="DEMO_ACCESS_DENIED",
                message=f"Retailer user '{demo_user_id}' is not assigned to a store",
            )
        assigned_code = user.store.store_code
        if requested_store_id and requested_store_id != assigned_code:
            raise DomainError(
                status_code=status.HTTP_403_FORBIDDEN,
                error_code="DEMO_ACCESS_DENIED",
                message=f"Retailer '{demo_user_id}' cannot access store '{requested_store_id}'",
            )
        return assigned_code

    return requested_store_id


def list_inventory(
    db: Session,
    *,
    store_code: str | None = None,
    category: str | None = None,
    expiring_within_days: int | None = None,
    search: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> InventoryListResponse:
    """Retrieve paginated inventory batches with store, category, expiry, and search filters."""
    settings = get_settings()
    today = date.today()

    base_stmt = (
        select(InventoryBatch)
        .join(InventoryBatch.store)
        .join(InventoryBatch.product)
        .options(joinedload(InventoryBatch.store), joinedload(InventoryBatch.product))
    )

    if store_code:
        base_stmt = base_stmt.where(Store.store_code == store_code)
    if category:
        base_stmt = base_stmt.where(func.lower(Product.category) == category.strip().lower())
    if expiring_within_days is not None:
        cutoff = today + timedelta(days=expiring_within_days)
        base_stmt = base_stmt.where(
            InventoryBatch.expiry_date >= today,
            InventoryBatch.expiry_date <= cutoff,
        )
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        base_stmt = base_stmt.where(
            or_(
                Product.product_code.ilike(pattern),
                Product.product_name.ilike(pattern),
            )
        )

    count_stmt = select(func.count()).select_from(base_stmt.with_only_columns(InventoryBatch.id).subquery())
    total = int(db.scalar(count_stmt) or 0)

    batches = db.scalars(
        base_stmt.order_by(
            InventoryBatch.expiry_date.asc(),
            Store.store_code.asc(),
            Product.product_code.asc(),
            InventoryBatch.batch_code.asc(),
        )
        .offset(offset)
        .limit(limit)
    ).all()

    items = [
        InventoryItem(
            id=batch.id,
            store_id=batch.store.store_code,
            store_name=batch.store.name,
            product_id=batch.product.product_code,
            product_name=batch.product.product_name,
            category=batch.product.category,
            batch_id=batch.batch_code,
            stock_quantity=batch.stock_quantity,
            expiry_date=batch.expiry_date,
            days_until_expiry=(batch.expiry_date - today).days,
            unit_price=float(batch.unit_price),
            status=compute_batch_status(
                batch.expiry_date,
                today=today,
                near_expiry_days=settings.NEAR_EXPIRY_THRESHOLD_DAYS,
                current_status=batch.status,
            ),
            updated_at=batch.updated_at,
        )
        for batch in batches
    ]

    return InventoryListResponse(total=total, items=items)


def get_product_inventory_detail(
    db: Session,
    *,
    product_code: str,
    store_code: str | None = None,
) -> ProductInventoryDetailResponse:
    """Retrieve product metadata and batch breakdown, scoped to store_code if provided."""
    product = db.scalar(select(Product).where(Product.product_code == product_code))
    if product is None:
        raise DomainError(
            status_code=status.HTTP_404_NOT_FOUND,
            error_code="PRODUCT_NOT_FOUND",
            message=f"Product '{product_code}' not found",
        )

    stmt = (
        select(InventoryBatch)
        .join(InventoryBatch.store)
        .options(joinedload(InventoryBatch.store))
        .where(InventoryBatch.product_id == product.id)
    )
    if store_code:
        stmt = stmt.where(Store.store_code == store_code)

    batches = db.scalars(
        stmt.order_by(InventoryBatch.expiry_date.asc(), InventoryBatch.batch_code.asc())
    ).all()

    if store_code and not batches:
        raise DomainError(
            status_code=status.HTTP_404_NOT_FOUND,
            error_code="PRODUCT_NOT_FOUND",
            message=f"Product '{product_code}' not found in store '{store_code}'",
        )

    settings = get_settings()
    today = date.today()

    batch_items = [
        ProductBatchDetail(
            id=batch.id,
            store_id=batch.store.store_code,
            batch_id=batch.batch_code,
            stock_quantity=batch.stock_quantity,
            expiry_date=batch.expiry_date,
            days_until_expiry=(batch.expiry_date - today).days,
            unit_price=float(batch.unit_price),
            status=compute_batch_status(
                batch.expiry_date,
                today=today,
                near_expiry_days=settings.NEAR_EXPIRY_THRESHOLD_DAYS,
                current_status=batch.status,
            ),
        )
        for batch in batches
    ]

    return ProductInventoryDetailResponse(
        product_id=product.product_code,
        product_name=product.product_name,
        category=product.category,
        default_unit_price=float(product.default_unit_price),
        total_stock_quantity=sum(item.stock_quantity for item in batch_items),
        batches=batch_items,
    )
