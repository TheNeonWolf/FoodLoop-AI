"""Impact analytics service aggregating strictly from CollectionRecord rows."""

from fastapi import status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.exceptions import DomainError
from app.models.charity import Charity
from app.models.donation import CollectionRecord, Donation
from app.models.product import Product
from app.models.store import Store
from app.schemas.impact import (
    CategoryImpactItem,
    CharityImpactItem,
    ImpactResponse,
    StoreImpactItem,
)
from app.services.inventory_service import get_demo_user


def _apply_impact_filters(stmt, *, store_code: str | None, charity_code: str | None):
    if store_code:
        stmt = stmt.where(Store.store_code == store_code)
    if charity_code:
        stmt = stmt.where(Charity.charity_code == charity_code)
    return stmt


def get_impact_stats(
    db: Session,
    *,
    store_code: str | None = None,
    charity_code: str | None = None,
    demo_user_id: str | None = None,
) -> ImpactResponse:
    """Compute rescued food impact exclusively from completed CollectionRecord rows."""
    effective_store = store_code
    effective_charity = charity_code

    if demo_user_id:
        user = get_demo_user(db, demo_user_id)
        if user.role == "retailer":
            if user.store is None:
                raise DomainError(
                    status_code=status.HTTP_403_FORBIDDEN,
                    error_code="DEMO_ACCESS_DENIED",
                    message=f"Retailer user '{demo_user_id}' is not assigned to a store",
                )
            assigned_store = user.store.store_code
            if store_code and store_code != assigned_store:
                raise DomainError(
                    status_code=status.HTTP_403_FORBIDDEN,
                    error_code="DEMO_ACCESS_DENIED",
                    message=f"Retailer '{demo_user_id}' cannot access store '{store_code}' impact",
                )
            effective_store = assigned_store
        elif user.role == "charity":
            if user.charity is None:
                raise DomainError(
                    status_code=status.HTTP_403_FORBIDDEN,
                    error_code="DEMO_ACCESS_DENIED",
                    message=f"Charity user '{demo_user_id}' is not assigned to a charity",
                )
            assigned_charity = user.charity.charity_code
            if charity_code and charity_code != assigned_charity:
                raise DomainError(
                    status_code=status.HTTP_403_FORBIDDEN,
                    error_code="DEMO_ACCESS_DENIED",
                    message=(
                        f"Charity '{demo_user_id}' cannot access impact for '{charity_code}'"
                    ),
                )
            effective_charity = assigned_charity

    summary_stmt = _apply_impact_filters(
        select(
            func.count(CollectionRecord.id),
            func.coalesce(func.sum(CollectionRecord.collected_quantity), 0),
            func.coalesce(func.sum(CollectionRecord.estimated_value_saved), 0),
            func.count(func.distinct(Donation.store_id)),
            func.count(func.distinct(CollectionRecord.charity_id)),
        )
        .select_from(CollectionRecord)
        .join(CollectionRecord.donation)
        .join(Donation.store)
        .join(CollectionRecord.charity),
        store_code=effective_store,
        charity_code=effective_charity,
    )
    row = db.execute(summary_stmt).one()

    cat_stmt = _apply_impact_filters(
        select(
            Product.category,
            func.coalesce(func.sum(CollectionRecord.collected_quantity), 0).label("units"),
            func.coalesce(func.sum(CollectionRecord.estimated_value_saved), 0).label("value"),
        )
        .select_from(CollectionRecord)
        .join(CollectionRecord.donation)
        .join(Donation.store)
        .join(Donation.product)
        .join(CollectionRecord.charity)
        .group_by(Product.category)
        .order_by(func.sum(CollectionRecord.collected_quantity).desc(), Product.category.asc()),
        store_code=effective_store,
        charity_code=effective_charity,
    )
    by_category = [
        CategoryImpactItem(
            category=cat_row.category,
            units_rescued=int(cat_row.units),
            estimated_value_saved=float(cat_row.value),
        )
        for cat_row in db.execute(cat_stmt).all()
    ]

    store_stmt = _apply_impact_filters(
        select(
            Store.store_code,
            Store.name,
            func.count(CollectionRecord.id).label("collections"),
            func.coalesce(func.sum(CollectionRecord.collected_quantity), 0).label("units"),
            func.coalesce(func.sum(CollectionRecord.estimated_value_saved), 0).label("value"),
        )
        .select_from(CollectionRecord)
        .join(CollectionRecord.donation)
        .join(Donation.store)
        .join(CollectionRecord.charity)
        .group_by(Store.store_code, Store.name)
        .order_by(func.sum(CollectionRecord.collected_quantity).desc(), Store.store_code.asc()),
        store_code=effective_store,
        charity_code=effective_charity,
    )
    by_store = [
        StoreImpactItem(
            store_id=s_row.store_code,
            store_name=s_row.name,
            completed_collections=int(s_row.collections),
            units_rescued=int(s_row.units),
            estimated_value_saved=float(s_row.value),
        )
        for s_row in db.execute(store_stmt).all()
    ]

    charity_stmt = _apply_impact_filters(
        select(
            Charity.charity_code,
            Charity.name,
            func.count(CollectionRecord.id).label("collections"),
            func.coalesce(func.sum(CollectionRecord.collected_quantity), 0).label("units"),
            func.coalesce(func.sum(CollectionRecord.estimated_value_saved), 0).label("value"),
        )
        .select_from(CollectionRecord)
        .join(CollectionRecord.donation)
        .join(Donation.store)
        .join(CollectionRecord.charity)
        .group_by(Charity.charity_code, Charity.name)
        .order_by(func.sum(CollectionRecord.collected_quantity).desc(), Charity.charity_code.asc()),
        store_code=effective_store,
        charity_code=effective_charity,
    )
    by_charity = [
        CharityImpactItem(
            charity_id=c_row.charity_code,
            charity_name=c_row.name,
            completed_collections=int(c_row.collections),
            units_rescued=int(c_row.units),
            estimated_value_saved=float(c_row.value),
        )
        for c_row in db.execute(charity_stmt).all()
    ]

    return ImpactResponse(
        total_completed_collections=int(row[0] or 0),
        total_units_rescued=int(row[1] or 0),
        estimated_value_saved=float(row[2] or 0.0),
        active_stores_contributing=int(row[3] or 0),
        active_charities_served=int(row[4] or 0),
        by_category=by_category,
        by_store=by_store,
        by_charity=by_charity,
    )
