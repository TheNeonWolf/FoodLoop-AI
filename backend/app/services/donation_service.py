"""Donation listing and lifecycle service functions."""

from datetime import date
from decimal import Decimal

from fastapi import status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app.core.exceptions import DomainError
from app.models.charity import Charity
from app.models.donation import CollectionRecord, Donation, DonationRequest
from app.models.forecast import ForecastResult
from app.models.inventory import InventoryBatch
from app.models.product import Product
from app.models.store import Store
from app.schemas.donation import (
    DonationCreate,
    DonationItem,
    DonationListResponse,
    DonationQuantitiesSnapshot,
    DonationRequestCreate,
    DonationRequestItem,
    DonationRequestListResponse,
    DonationRequestStatusUpdate,
    DonationRequestStatusUpdateResponse,
)
from app.services.inventory_service import (
    get_batch_available_for_donation,
    get_demo_user,
    resolve_store_scope,
)


def recompute_donation_status(donation: Donation) -> str:
    """Derive donation status strictly from quantity counters unless explicitly cancelled."""
    if donation.status == "cancelled":
        return "cancelled"
    if (
        donation.quantity_remaining == 0
        and donation.quantity_reserved == 0
        and donation.quantity_collected > 0
    ):
        return "completed"
    if donation.quantity_remaining == 0 and donation.quantity_reserved > 0:
        return "claimed"
    if (
        donation.quantity_reserved > 0 or donation.quantity_collected > 0
    ) and donation.quantity_remaining > 0:
        return "partially_claimed"
    return "available"


def _to_donation_item(donation: Donation) -> DonationItem:
    return DonationItem(
        id=donation.id,
        store_id=donation.store.store_code,
        store_name=donation.store.name,
        store_location=donation.store.location,
        product_id=donation.product.product_code,
        product_name=donation.product.product_name,
        category=donation.product.category,
        batch_id=donation.batch.batch_code if donation.batch is not None else None,
        forecast_id=donation.forecast_id,
        quantity_listed=donation.quantity_listed,
        quantity_reserved=donation.quantity_reserved,
        quantity_remaining=donation.quantity_remaining,
        quantity_collected=donation.quantity_collected,
        unit_price=float(donation.unit_price),
        expiry_date=donation.expiry_date,
        pickup_window=donation.pickup_window,
        status=donation.status,
        created_at=donation.created_at,
    )


def create_donation(
    db: Session,
    payload: DonationCreate,
    *,
    demo_user_id: str | None = None,
) -> DonationItem:
    """Create a retailer-approved donation listing inside an atomic transaction."""
    if demo_user_id:
        user = get_demo_user(db, demo_user_id)
        if user.role == "charity":
            raise DomainError(
                status_code=status.HTTP_403_FORBIDDEN,
                error_code="DEMO_ACCESS_DENIED",
                message="Charity users cannot create donation listings",
            )
        if user.role == "retailer":
            if user.store is None or user.store.store_code != payload.store_id:
                raise DomainError(
                    status_code=status.HTTP_403_FORBIDDEN,
                    error_code="DEMO_ACCESS_DENIED",
                    message=(
                        f"Retailer '{demo_user_id}' cannot create donations for store "
                        f"'{payload.store_id}'"
                    ),
                )

    store = db.scalar(select(Store).where(Store.store_code == payload.store_id))
    if store is None:
        raise DomainError(
            status_code=status.HTTP_404_NOT_FOUND,
            error_code="STORE_NOT_FOUND",
            message=f"Store '{payload.store_id}' not found",
        )

    product = db.scalar(select(Product).where(Product.product_code == payload.product_id))
    if product is None:
        raise DomainError(
            status_code=status.HTTP_404_NOT_FOUND,
            error_code="PRODUCT_NOT_FOUND",
            message=f"Product '{payload.product_id}' not found",
        )

    today = date.today()
    batch: InventoryBatch | None = None
    forecast: ForecastResult | None = None

    try:
        if payload.batch_id is not None:
            batch = db.scalar(
                select(InventoryBatch)
                .where(
                    InventoryBatch.store_id == store.id,
                    InventoryBatch.product_id == product.id,
                    InventoryBatch.batch_code == payload.batch_id,
                )
                .with_for_update()
            )
            if batch is None:
                raise DomainError(
                    status_code=status.HTTP_404_NOT_FOUND,
                    error_code="BATCH_NOT_FOUND",
                    message=(
                        f"Inventory batch '{payload.batch_id}' not found for store "
                        f"'{payload.store_id}' and product '{payload.product_id}'"
                    ),
                )

            effective_expiry = payload.expiry_date or batch.expiry_date
            if effective_expiry < today:
                raise DomainError(
                    status_code=status.HTTP_409_CONFLICT,
                    error_code="EXPIRED_BATCH",
                    message="Cannot create a donation listing for an already-expired batch",
                )

            available = get_batch_available_for_donation(db, batch)
            if payload.quantity_listed > available:
                raise DomainError(
                    status_code=status.HTTP_409_CONFLICT,
                    error_code="INSUFFICIENT_INVENTORY",
                    message=(
                        f"Requested donation quantity ({payload.quantity_listed}) exceeds "
                        f"available unallocated batch stock ({available})"
                    ),
                )

            effective_price = (
                Decimal(str(payload.unit_price)).quantize(Decimal("0.01"))
                if payload.unit_price is not None
                else batch.unit_price
            )
        else:
            assert payload.expiry_date is not None
            if payload.expiry_date < today:
                raise DomainError(
                    status_code=status.HTTP_409_CONFLICT,
                    error_code="EXPIRED_BATCH",
                    message="Cannot create a donation listing with a past expiry date",
                )
            effective_expiry = payload.expiry_date
            effective_price = (
                Decimal(str(payload.unit_price)).quantize(Decimal("0.01"))
                if payload.unit_price is not None
                else product.default_unit_price
            )

        if payload.forecast_id is not None:
            forecast = db.scalar(
                select(ForecastResult)
                .where(ForecastResult.id == payload.forecast_id)
                .with_for_update()
            )
            if forecast is None:
                raise DomainError(
                    status_code=status.HTTP_404_NOT_FOUND,
                    error_code="FORECAST_NOT_FOUND",
                    message=f"Forecast '{payload.forecast_id}' not found",
                )
            if forecast.store_id != store.id or forecast.product_id != product.id or (
                batch is not None and forecast.batch_id is not None and forecast.batch_id != batch.id
            ):
                raise DomainError(
                    status_code=status.HTTP_409_CONFLICT,
                    error_code="FORECAST_MISMATCH",
                    message="Forecast does not match the specified store, product, or batch",
                )
            if forecast.status == "approved":
                raise DomainError(
                    status_code=status.HTTP_409_CONFLICT,
                    error_code="DUPLICATE_DONATION",
                    message=f"Forecast '{payload.forecast_id}' has already been approved",
                )
            if forecast.status == "dismissed":
                raise DomainError(
                    status_code=status.HTTP_409_CONFLICT,
                    error_code="INVALID_FORECAST_STATUS",
                    message="Cannot create a donation from a dismissed forecast",
                )
            forecast.status = "approved"

        donation = Donation(
            store_id=store.id,
            product_id=product.id,
            batch_id=batch.id if batch is not None else None,
            forecast_id=forecast.id if forecast is not None else None,
            approved_by_user_code=payload.approved_by_user_id or demo_user_id,
            quantity_listed=payload.quantity_listed,
            quantity_reserved=0,
            quantity_remaining=payload.quantity_listed,
            quantity_collected=0,
            unit_price=effective_price,
            expiry_date=effective_expiry,
            pickup_window=payload.pickup_window,
            status="available",
        )
        db.add(donation)
        db.flush()
        db.commit()
    except DomainError:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        raise DomainError(
            status_code=status.HTTP_409_CONFLICT,
            error_code="DONATION_CONFLICT",
            message=f"Donation violates database constraints: {exc}",
        ) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        raise DomainError(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            error_code="DATABASE_ERROR",
            message=f"Failed to create donation listing: {exc}",
        ) from exc

    loaded = db.scalar(
        select(Donation)
        .options(
            joinedload(Donation.store),
            joinedload(Donation.product),
            joinedload(Donation.batch),
        )
        .where(Donation.id == donation.id)
    )
    assert loaded is not None
    return _to_donation_item(loaded)


def list_donations(
    db: Session,
    *,
    store_code: str | None = None,
    category: str | None = None,
    status_filter: str | None = None,
    only_available: bool = True,
    expiring_before: date | None = None,
    limit: int = 50,
    offset: int = 0,
    demo_user_id: str | None = None,
) -> DonationListResponse:
    """List donation listings with filtering, pagination, and demo retailer scoping."""
    effective_store = resolve_store_scope(
        db=db,
        requested_store_id=store_code,
        demo_user_id=demo_user_id,
    )

    base_stmt = (
        select(Donation)
        .join(Donation.store)
        .join(Donation.product)
        .options(
            joinedload(Donation.store),
            joinedload(Donation.product),
            joinedload(Donation.batch),
        )
    )

    if effective_store:
        base_stmt = base_stmt.where(Store.store_code == effective_store)
    if category:
        base_stmt = base_stmt.where(func.lower(Product.category) == category.strip().lower())
    if status_filter:
        base_stmt = base_stmt.where(Donation.status == status_filter)
    if only_available:
        base_stmt = base_stmt.where(
            Donation.quantity_remaining > 0,
            Donation.status.in_(("available", "partially_claimed")),
        )
    if expiring_before is not None:
        base_stmt = base_stmt.where(Donation.expiry_date <= expiring_before)

    total = int(
        db.scalar(
            select(func.count()).select_from(base_stmt.with_only_columns(Donation.id).subquery())
        )
        or 0
    )

    rows = db.scalars(
        base_stmt.order_by(
            Donation.expiry_date.asc(),
            Donation.created_at.desc(),
            Donation.id.desc(),
        )
        .offset(offset)
        .limit(limit)
    ).all()

    return DonationListResponse(
        total=total,
        items=[_to_donation_item(row) for row in rows],
    )


def _to_request_item(req: DonationRequest) -> DonationRequestItem:
    return DonationRequestItem(
        id=req.id,
        donation_id=req.donation_id,
        store_id=req.donation.store.store_code,
        product_id=req.donation.product.product_code,
        product_name=req.donation.product.product_name,
        charity_id=req.charity.charity_code,
        charity_name=req.charity.name,
        requested_quantity=req.requested_quantity,
        match_score=req.match_score,
        notes=req.notes,
        status=req.status,
        created_at=req.created_at,
        updated_at=req.updated_at,
    )


def create_donation_request(
    db: Session,
    *,
    donation_id: int,
    payload: DonationRequestCreate,
    demo_user_id: str | None = None,
) -> DonationRequestItem:
    """Submit a pending charity request against an available donation."""
    if demo_user_id:
        user = get_demo_user(db, demo_user_id)
        if user.role == "retailer":
            raise DomainError(
                status_code=status.HTTP_403_FORBIDDEN,
                error_code="DEMO_ACCESS_DENIED",
                message="Retailer users cannot submit charity donation requests",
            )
        if user.role == "charity":
            if user.charity is None or user.charity.charity_code != payload.charity_id:
                raise DomainError(
                    status_code=status.HTTP_403_FORBIDDEN,
                    error_code="DEMO_ACCESS_DENIED",
                    message=(
                        f"Charity user '{demo_user_id}' cannot submit requests for "
                        f"'{payload.charity_id}'"
                    ),
                )

    charity = db.scalar(select(Charity).where(Charity.charity_code == payload.charity_id))
    if charity is None:
        raise DomainError(
            status_code=status.HTTP_404_NOT_FOUND,
            error_code="CHARITY_NOT_FOUND",
            message=f"Charity '{payload.charity_id}' not found",
        )

    donation = db.scalar(select(Donation).where(Donation.id == donation_id))
    if donation is None:
        raise DomainError(
            status_code=status.HTTP_404_NOT_FOUND,
            error_code="DONATION_NOT_FOUND",
            message=f"Donation '{donation_id}' not found",
        )

    if donation.status not in ("available", "partially_claimed") or donation.quantity_remaining <= 0:
        raise DomainError(
            status_code=status.HTTP_409_CONFLICT,
            error_code="DONATION_NOT_AVAILABLE",
            message=f"Donation '{donation_id}' is not available for new requests",
        )

    if donation.expiry_date < date.today():
        raise DomainError(
            status_code=status.HTTP_409_CONFLICT,
            error_code="EXPIRED_DONATION",
            message=f"Donation '{donation_id}' has already expired",
        )

    if payload.requested_quantity > donation.quantity_listed or (
        payload.requested_quantity > donation.quantity_remaining
    ):
        raise DomainError(
            status_code=status.HTTP_409_CONFLICT,
            error_code="INSUFFICIENT_QUANTITY",
            message=(
                f"Requested quantity ({payload.requested_quantity}) exceeds remaining "
                f"available quantity ({donation.quantity_remaining})"
            ),
        )

    existing_active = db.scalar(
        select(DonationRequest).where(
            DonationRequest.donation_id == donation.id,
            DonationRequest.charity_id == charity.id,
            DonationRequest.status.in_(("pending", "approved")),
        )
    )
    if existing_active is not None:
        raise DomainError(
            status_code=status.HTTP_409_CONFLICT,
            error_code="DUPLICATE_ACTIVE_REQUEST",
            message=(
                f"Charity '{payload.charity_id}' already has an active request "
                f"for donation '{donation_id}'"
            ),
        )

    req = DonationRequest(
        donation_id=donation.id,
        charity_id=charity.id,
        requested_quantity=payload.requested_quantity,
        match_score=None,
        notes=payload.notes,
        status="pending",
    )

    try:
        db.add(req)
        db.flush()
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise DomainError(
            status_code=status.HTTP_409_CONFLICT,
            error_code="REQUEST_CONFLICT",
            message=f"Donation request violates database constraints: {exc}",
        ) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        raise DomainError(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            error_code="DATABASE_ERROR",
            message=f"Failed to submit donation request: {exc}",
        ) from exc

    loaded = db.scalar(
        select(DonationRequest)
        .options(
            joinedload(DonationRequest.charity),
            joinedload(DonationRequest.donation).joinedload(Donation.store),
            joinedload(DonationRequest.donation).joinedload(Donation.product),
        )
        .where(DonationRequest.id == req.id)
    )
    assert loaded is not None
    return _to_request_item(loaded)


def list_donation_requests(
    db: Session,
    *,
    donation_id: int | None = None,
    store_code: str | None = None,
    charity_code: str | None = None,
    status_filter: str | None = None,
    limit: int = 50,
    offset: int = 0,
    demo_user_id: str | None = None,
) -> DonationRequestListResponse:
    """List charity donation requests scoped by retailer store or charity demo identity."""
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
                    message=f"Retailer '{demo_user_id}' cannot access store '{store_code}' requests",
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
                        f"Charity '{demo_user_id}' cannot access requests for '{charity_code}'"
                    ),
                )
            effective_charity = assigned_charity

    base_stmt = (
        select(DonationRequest)
        .join(DonationRequest.donation)
        .join(Donation.store)
        .join(Donation.product)
        .join(DonationRequest.charity)
        .options(
            joinedload(DonationRequest.charity),
            joinedload(DonationRequest.donation).joinedload(Donation.store),
            joinedload(DonationRequest.donation).joinedload(Donation.product),
        )
    )

    if donation_id is not None:
        base_stmt = base_stmt.where(DonationRequest.donation_id == donation_id)
    if effective_store:
        base_stmt = base_stmt.where(Store.store_code == effective_store)
    if effective_charity:
        base_stmt = base_stmt.where(Charity.charity_code == effective_charity)
    if status_filter:
        base_stmt = base_stmt.where(DonationRequest.status == status_filter)

    total = int(
        db.scalar(
            select(func.count()).select_from(
                base_stmt.with_only_columns(DonationRequest.id).subquery()
            )
        )
        or 0
    )

    rows = db.scalars(
        base_stmt.order_by(DonationRequest.created_at.desc(), DonationRequest.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()

    return DonationRequestListResponse(
        total=total,
        items=[_to_request_item(row) for row in rows],
    )


_ALLOWED_REQUEST_TRANSITIONS: dict[str, set[str]] = {
    "pending": {"approved", "rejected", "cancelled"},
    "approved": {"rejected", "cancelled", "collected"},
}


def update_request_status(
    db: Session,
    *,
    request_id: int,
    payload: DonationRequestStatusUpdate,
    demo_user_id: str | None = None,
) -> DonationRequestStatusUpdateResponse:
    """Atomically transition a donation request status with Donation -> DonationRequest -> Batch locks."""
    target_status = payload.status
    today = date.today()

    try:
        # Resolve parent donation_id first so locks are always acquired in strict
        # Donation -> DonationRequest -> InventoryBatch hierarchy.
        donation_id = db.scalar(
            select(DonationRequest.donation_id).where(DonationRequest.id == request_id)
        )
        if donation_id is None:
            raise DomainError(
                status_code=status.HTTP_404_NOT_FOUND,
                error_code="REQUEST_NOT_FOUND",
                message=f"Donation request '{request_id}' not found",
            )

        donation = db.scalar(
            select(Donation)
            .where(Donation.id == donation_id)
            .with_for_update()
        )
        if donation is None:
            raise DomainError(
                status_code=status.HTTP_404_NOT_FOUND,
                error_code="DONATION_NOT_FOUND",
                message=f"Donation '{donation_id}' not found",
            )

        req = db.scalar(
            select(DonationRequest)
            .where(DonationRequest.id == request_id)
            .with_for_update()
        )
        if req is None:
            raise DomainError(
                status_code=status.HTTP_404_NOT_FOUND,
                error_code="REQUEST_NOT_FOUND",
                message=f"Donation request '{request_id}' not found",
            )

        # Enforce role-based permissions when X-Demo-User-Id is provided.
        if demo_user_id:
            user = get_demo_user(db, demo_user_id)
            if user.role == "retailer":
                if user.store_id != donation.store_id:
                    raise DomainError(
                        status_code=status.HTTP_403_FORBIDDEN,
                        error_code="DEMO_ACCESS_DENIED",
                        message=(
                            f"Retailer '{demo_user_id}' cannot manage requests for store "
                            f"'{donation.store.store_code}'"
                        ),
                    )
                if target_status not in ("approved", "rejected", "collected"):
                    raise DomainError(
                        status_code=status.HTTP_403_FORBIDDEN,
                        error_code="DEMO_ACCESS_DENIED",
                        message=f"Retailers cannot transition requests to '{target_status}'",
                    )
            elif user.role == "charity":
                if user.charity_id != req.charity_id:
                    raise DomainError(
                        status_code=status.HTTP_403_FORBIDDEN,
                        error_code="DEMO_ACCESS_DENIED",
                        message=(
                            f"Charity '{demo_user_id}' cannot modify another charity's request"
                        ),
                    )
                if target_status != "cancelled":
                    raise DomainError(
                        status_code=status.HTTP_403_FORBIDDEN,
                        error_code="DEMO_ACCESS_DENIED",
                        message="Charities can only cancel their own requests",
                    )

        allowed_targets = _ALLOWED_REQUEST_TRANSITIONS.get(req.status, set())
        if target_status not in allowed_targets:
            raise DomainError(
                status_code=status.HTTP_409_CONFLICT,
                error_code="INVALID_STATUS_TRANSITION",
                message=(
                    f"Cannot transition request from '{req.status}' to '{target_status}'"
                ),
            )

        if req.status == "pending" and target_status == "approved":
            if donation.status == "cancelled":
                raise DomainError(
                    status_code=status.HTTP_409_CONFLICT,
                    error_code="DONATION_NOT_AVAILABLE",
                    message="Cannot approve a request for a cancelled donation",
                )
            if donation.expiry_date < today:
                raise DomainError(
                    status_code=status.HTTP_409_CONFLICT,
                    error_code="EXPIRED_DONATION",
                    message="Cannot approve request because the donation has expired",
                )
            if donation.quantity_remaining < req.requested_quantity:
                raise DomainError(
                    status_code=status.HTTP_409_CONFLICT,
                    error_code="INSUFFICIENT_QUANTITY",
                    message=(
                        f"Insufficient quantity remaining ({donation.quantity_remaining}) "
                        f"for requested quantity ({req.requested_quantity})"
                    ),
                )
            donation.quantity_reserved += req.requested_quantity
            donation.quantity_remaining -= req.requested_quantity

        elif req.status == "approved" and target_status in ("rejected", "cancelled"):
            donation.quantity_reserved -= req.requested_quantity
            donation.quantity_remaining += req.requested_quantity

        elif req.status == "approved" and target_status == "collected":
            if donation.expiry_date < today:
                raise DomainError(
                    status_code=status.HTTP_409_CONFLICT,
                    error_code="EXPIRED_DONATION",
                    message="Cannot confirm collection because the donation has expired",
                )

            collected = (
                payload.collected_quantity
                if payload.collected_quantity is not None
                else req.requested_quantity
            )
            if collected <= 0 or collected > req.requested_quantity:
                raise DomainError(
                    status_code=status.HTTP_409_CONFLICT,
                    error_code="INVALID_COLLECTION_QUANTITY",
                    message=(
                        f"collected_quantity ({collected}) must be between 1 and "
                        f"requested_quantity ({req.requested_quantity})"
                    ),
                )

            existing_collection = db.scalar(
                select(CollectionRecord).where(
                    CollectionRecord.donation_request_id == req.id
                )
            )
            if existing_collection is not None:
                raise DomainError(
                    status_code=status.HTTP_409_CONFLICT,
                    error_code="DUPLICATE_COLLECTION",
                    message=f"Collection record already exists for request '{req.id}'",
                )

            # Lock InventoryBatch after Donation and DonationRequest to decrement physical stock.
            if donation.batch_id is not None:
                batch = db.scalar(
                    select(InventoryBatch)
                    .where(InventoryBatch.id == donation.batch_id)
                    .with_for_update()
                )
                if batch is not None:
                    if batch.stock_quantity < collected:
                        raise DomainError(
                            status_code=status.HTTP_409_CONFLICT,
                            error_code="INSUFFICIENT_INVENTORY",
                            message=(
                                f"Inventory batch stock ({batch.stock_quantity}) is below "
                                f"collected quantity ({collected})"
                            ),
                        )
                    batch.stock_quantity -= collected
                    if batch.stock_quantity == 0:
                        batch.status = "donated"

            uncollected = req.requested_quantity - collected
            donation.quantity_reserved -= req.requested_quantity
            donation.quantity_collected += collected
            donation.quantity_remaining += uncollected

            estimated_value = (Decimal(collected) * donation.unit_price).quantize(
                Decimal("0.01")
            )
            db.add(
                CollectionRecord(
                    donation_id=donation.id,
                    donation_request_id=req.id,
                    charity_id=req.charity_id,
                    collected_quantity=collected,
                    estimated_value_saved=estimated_value,
                    notes=payload.notes,
                )
            )

        req.status = target_status
        if payload.notes is not None:
            req.notes = payload.notes
        donation.status = recompute_donation_status(donation)

        # Verify strict quantity balance invariant before commit.
        assert (
            donation.quantity_listed
            == donation.quantity_reserved
            + donation.quantity_remaining
            + donation.quantity_collected
        )

        db.flush()
        db.commit()
        db.refresh(req)
        db.refresh(donation)
    except DomainError:
        db.rollback()
        raise
    except IntegrityError as exc:
        db.rollback()
        raise DomainError(
            status_code=status.HTTP_409_CONFLICT,
            error_code="REQUEST_STATE_CONFLICT",
            message=f"Status transition violated database constraints: {exc}",
        ) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        raise DomainError(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            error_code="DATABASE_ERROR",
            message=f"Failed to update request status: {exc}",
        ) from exc

    return DonationRequestStatusUpdateResponse(
        id=req.id,
        donation_id=donation.id,
        charity_id=req.charity.charity_code,
        requested_quantity=req.requested_quantity,
        status=req.status,
        donation_quantities=DonationQuantitiesSnapshot(
            quantity_listed=donation.quantity_listed,
            quantity_reserved=donation.quantity_reserved,
            quantity_remaining=donation.quantity_remaining,
            quantity_collected=donation.quantity_collected,
            donation_status=donation.status,
        ),
        updated_at=req.updated_at,
    )
