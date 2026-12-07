"""Orchestration and persistence service for surplus forecast endpoints."""

from collections import defaultdict
from datetime import date

from fastapi import status
from sqlalchemy import func, select, tuple_
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app.core.exceptions import DomainError
from app.models.forecast import ForecastResult
from app.models.inventory import InventoryBatch
from app.models.product import Product
from app.models.sales import SalesRecord
from app.models.store import Store
from app.schemas.forecast import (
    ForecastBatchInput,
    ForecastItem,
    ForecastListResponse,
    ForecastPredictionOutput,
    ForecastRunResponse,
    ForecastSalesPoint,
)
from app.services.forecast_provider import ForecastProvider, ForecastProviderError

ADVISORY_NOTE = (
    "Forecasts are advisory surplus predictions only and do not create donations "
    "or assess food safety."
)


def _to_forecast_item(
    forecast: ForecastResult,
    *,
    store_code: str,
    product_code: str,
    product_name: str,
    batch: InventoryBatch | None,
) -> ForecastItem:
    return ForecastItem(
        id=forecast.id,
        store_id=store_code,
        product_id=product_code,
        product_name=product_name,
        batch_id=batch.batch_code if batch is not None else None,
        stock_quantity=batch.stock_quantity if batch is not None else None,
        expiry_date=batch.expiry_date if batch is not None else None,
        predicted_surplus_qty=forecast.predicted_surplus_qty,
        confidence_score=float(forecast.confidence_score),
        forecast_horizon_days=forecast.forecast_horizon_days,
        model_version=forecast.model_version,
        status=forecast.status,
        generated_at=forecast.generated_at,
    )


def _validate_predictions(
    raw_predictions: list[ForecastPredictionOutput],
    batch_lookup: dict[tuple[str, str, str], InventoryBatch],
) -> list[tuple[ForecastPredictionOutput, InventoryBatch]]:
    if not isinstance(raw_predictions, list):
        raise DomainError(
            status_code=status.HTTP_502_BAD_GATEWAY,
            error_code="INVALID_FORECAST_OUTPUT",
            message="Forecast provider must return a list of predictions",
        )

    seen_keys: set[tuple[str, str, str]] = set()
    validated: list[tuple[ForecastPredictionOutput, InventoryBatch]] = []

    for item in raw_predictions:
        if not isinstance(item, ForecastPredictionOutput):
            raise DomainError(
                status_code=status.HTTP_502_BAD_GATEWAY,
                error_code="INVALID_FORECAST_OUTPUT",
                message="Forecast provider returned an invalid prediction object",
            )

        key = (item.store_id, item.product_id, item.batch_id)
        batch = batch_lookup.get(key)
        if batch is None:
            raise DomainError(
                status_code=status.HTTP_502_BAD_GATEWAY,
                error_code="INVALID_FORECAST_OUTPUT",
                message=f"Forecast provider returned prediction for unknown batch {key}",
            )
        if key in seen_keys:
            raise DomainError(
                status_code=status.HTTP_502_BAD_GATEWAY,
                error_code="INVALID_FORECAST_OUTPUT",
                message=f"Forecast provider returned duplicate prediction for batch {key}",
            )
        if item.predicted_surplus_qty < 0 or item.predicted_surplus_qty > batch.stock_quantity:
            raise DomainError(
                status_code=status.HTTP_502_BAD_GATEWAY,
                error_code="INVALID_FORECAST_OUTPUT",
                message=(
                    f"predicted_surplus_qty ({item.predicted_surplus_qty}) must be between 0 "
                    f"and stock_quantity ({batch.stock_quantity}) for batch {key}"
                ),
            )
        if not (0.0 <= item.confidence_score <= 1.0):
            raise DomainError(
                status_code=status.HTTP_502_BAD_GATEWAY,
                error_code="INVALID_FORECAST_OUTPUT",
                message=f"confidence_score ({item.confidence_score}) must be within [0.0, 1.0]",
            )
        if not item.model_version or not item.model_version.strip():
            raise DomainError(
                status_code=status.HTTP_502_BAD_GATEWAY,
                error_code="INVALID_FORECAST_OUTPUT",
                message="Forecast prediction must include a non-empty model_version",
            )

        seen_keys.add(key)
        validated.append((item, batch))

    if len(seen_keys) != len(batch_lookup):
        missing = sorted(set(batch_lookup.keys()) - seen_keys)
        raise DomainError(
            status_code=status.HTTP_502_BAD_GATEWAY,
            error_code="INVALID_FORECAST_OUTPUT",
            message=f"Forecast provider omitted predictions for batch(es): {missing}",
        )

    return validated


def run_forecasts(
    db: Session,
    provider: ForecastProvider,
    *,
    store_code: str | None = None,
    horizon_days: int = 3,
    product_codes: list[str] | None = None,
) -> ForecastRunResponse:
    """Fetch inventory + sales, invoke ForecastProvider, validate, and persist ForecastResults."""
    if store_code:
        store = db.scalar(select(Store).where(Store.store_code == store_code))
        if store is None:
            raise DomainError(
                status_code=status.HTTP_404_NOT_FOUND,
                error_code="STORE_NOT_FOUND",
                message=f"Store '{store_code}' not found",
            )

    batch_stmt = (
        select(InventoryBatch)
        .join(InventoryBatch.store)
        .join(InventoryBatch.product)
        .options(joinedload(InventoryBatch.store), joinedload(InventoryBatch.product))
        .where(
            InventoryBatch.stock_quantity > 0,
            InventoryBatch.status.in_(("active", "near_expiry")),
        )
    )
    if store_code:
        batch_stmt = batch_stmt.where(Store.store_code == store_code)
    if product_codes:
        batch_stmt = batch_stmt.where(Product.product_code.in_(product_codes))

    batches = db.scalars(
        batch_stmt.order_by(
            Store.store_code.asc(),
            Product.product_code.asc(),
            InventoryBatch.expiry_date.asc(),
            InventoryBatch.batch_code.asc(),
        )
    ).all()

    if not batches:
        return ForecastRunResponse(
            model_version=provider.model_version,
            generated_count=0,
            note=ADVISORY_NOTE,
            forecasts=[],
        )

    pair_ids = list({(batch.store_id, batch.product_id) for batch in batches})
    sales_rows = db.scalars(
        select(SalesRecord)
        .where(tuple_(SalesRecord.store_id, SalesRecord.product_id).in_(pair_ids))
        .order_by(SalesRecord.sale_date.asc())
    ).all()

    sales_by_pair: dict[tuple[int, int], list[ForecastSalesPoint]] = defaultdict(list)
    for sale in sales_rows:
        sales_by_pair[(sale.store_id, sale.product_id)].append(
            ForecastSalesPoint(date=sale.sale_date, units_sold=sale.units_sold)
        )

    today = date.today()
    batch_inputs: list[ForecastBatchInput] = []
    batch_lookup: dict[tuple[str, str, str], InventoryBatch] = {}

    for batch in batches:
        key = (batch.store.store_code, batch.product.product_code, batch.batch_code)
        batch_lookup[key] = batch
        batch_inputs.append(
            ForecastBatchInput(
                store_id=batch.store.store_code,
                store_name=batch.store.name,
                store_location=batch.store.location,
                product_id=batch.product.product_code,
                product_name=batch.product.product_name,
                category=batch.product.category,
                batch_id=batch.batch_code,
                stock_quantity=batch.stock_quantity,
                expiry_date=batch.expiry_date,
                days_until_expiry=(batch.expiry_date - today).days,
                unit_price=float(batch.unit_price),
                horizon_days=horizon_days,
                sales_history=sales_by_pair.get((batch.store_id, batch.product_id), []),
            )
        )

    try:
        raw_predictions = provider.predict(batch_inputs)
    except ForecastProviderError as exc:
        raise DomainError(
            status_code=status.HTTP_502_BAD_GATEWAY,
            error_code="FORECAST_PROVIDER_ERROR",
            message=str(exc),
        ) from exc
    except Exception as exc:
        raise DomainError(
            status_code=status.HTTP_502_BAD_GATEWAY,
            error_code="FORECAST_PROVIDER_ERROR",
            message=f"Forecast provider raised an unexpected error: {exc}",
        ) from exc

    validated = _validate_predictions(raw_predictions, batch_lookup)

    persisted_records: list[tuple[ForecastResult, InventoryBatch]] = []
    try:
        for pred, batch in validated:
            record = ForecastResult(
                store_id=batch.store_id,
                product_id=batch.product_id,
                batch_id=batch.id,
                predicted_surplus_qty=pred.predicted_surplus_qty,
                confidence_score=pred.confidence_score,
                forecast_horizon_days=horizon_days,
                model_version=pred.model_version.strip(),
                status="pending_review",
            )
            db.add(record)
            persisted_records.append((record, batch))

        db.flush()
        db.commit()
        for record, _ in persisted_records:
            db.refresh(record)
    except SQLAlchemyError as exc:
        db.rollback()
        raise DomainError(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            error_code="DATABASE_ERROR",
            message=f"Failed to persist forecast results: {exc}",
        ) from exc

    forecast_items = [
        _to_forecast_item(
            record,
            store_code=batch.store.store_code,
            product_code=batch.product.product_code,
            product_name=batch.product.product_name,
            batch=batch,
        )
        for record, batch in persisted_records
    ]

    return ForecastRunResponse(
        model_version=provider.model_version,
        generated_count=len(forecast_items),
        note=ADVISORY_NOTE,
        forecasts=forecast_items,
    )


def list_forecasts(
    db: Session,
    *,
    store_code: str | None = None,
    product_code: str | None = None,
    status_filter: str | None = None,
    min_surplus: int | None = None,
    limit: int = 50,
    offset: int = 0,
) -> ForecastListResponse:
    """Retrieve persisted forecast results with filtering and pagination."""
    base_stmt = (
        select(ForecastResult)
        .join(ForecastResult.store)
        .join(ForecastResult.product)
        .outerjoin(ForecastResult.batch)
        .options(
            joinedload(ForecastResult.store),
            joinedload(ForecastResult.product),
            joinedload(ForecastResult.batch),
        )
    )

    if store_code:
        base_stmt = base_stmt.where(Store.store_code == store_code)
    if product_code:
        base_stmt = base_stmt.where(Product.product_code == product_code)
    if status_filter:
        base_stmt = base_stmt.where(ForecastResult.status == status_filter)
    if min_surplus is not None:
        base_stmt = base_stmt.where(ForecastResult.predicted_surplus_qty >= min_surplus)

    total = int(
        db.scalar(
            select(func.count()).select_from(base_stmt.with_only_columns(ForecastResult.id).subquery())
        )
        or 0
    )

    rows = db.scalars(
        base_stmt.order_by(ForecastResult.generated_at.desc(), ForecastResult.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()

    items = [
        _to_forecast_item(
            row,
            store_code=row.store.store_code,
            product_code=row.product.product_code,
            product_name=row.product.product_name,
            batch=row.batch,
        )
        for row in rows
    ]

    return ForecastListResponse(total=total, items=items)
