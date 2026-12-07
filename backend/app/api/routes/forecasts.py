"""Surplus forecasting API routes connecting Person 2's ForecastProvider."""

from typing import Literal

from fastapi import APIRouter, Body, Depends, Header, Query, status
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.schemas.forecast import (
    ForecastListResponse,
    ForecastRunRequest,
    ForecastRunResponse,
)
from app.services.forecast_provider import ForecastProvider, get_forecast_provider
from app.services.forecast_service import list_forecasts, run_forecasts
from app.services.inventory_service import resolve_store_scope

router = APIRouter(prefix="/forecasts", tags=["forecasts"])


@router.post(
    "/run",
    response_model=ForecastRunResponse,
    status_code=status.HTTP_200_OK,
    summary="Run surplus predictions via the configured ForecastProvider",
)
def trigger_forecasts(
    payload: ForecastRunRequest | None = Body(default=None),
    x_demo_user_id: str | None = Header(default=None, alias="X-Demo-User-Id"),
    db: Session = Depends(get_db),
    provider: ForecastProvider = Depends(get_forecast_provider),
) -> ForecastRunResponse:
    """Retrieve inventory + sales data, invoke ForecastProvider, and store advisory predictions."""
    req = payload or ForecastRunRequest()
    effective_store = resolve_store_scope(
        db=db,
        requested_store_id=req.store_id,
        demo_user_id=x_demo_user_id,
    )
    return run_forecasts(
        db=db,
        provider=provider,
        store_code=effective_store,
        horizon_days=req.horizon_days,
        product_codes=req.product_ids,
    )


@router.get(
    "",
    response_model=ForecastListResponse,
    status_code=status.HTTP_200_OK,
    summary="Retrieve persisted surplus forecast results",
)
def get_forecasts(
    store_id: str | None = Query(default=None, description="Filter by store_code"),
    product_id: str | None = Query(default=None, description="Filter by product_code"),
    status_param: Literal["pending_review", "approved", "dismissed"] | None = Query(
        default=None,
        alias="status",
        description="Filter by forecast review status",
    ),
    min_surplus: int | None = Query(default=None, ge=0, description="Minimum predicted surplus"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    x_demo_user_id: str | None = Header(default=None, alias="X-Demo-User-Id"),
    db: Session = Depends(get_db),
) -> ForecastListResponse:
    """List stored forecast results scoped by optional store_id and demo retailer user."""
    effective_store = resolve_store_scope(
        db=db,
        requested_store_id=store_id,
        demo_user_id=x_demo_user_id,
    )
    return list_forecasts(
        db=db,
        store_code=effective_store,
        product_code=product_id,
        status_filter=status_param,
        min_surplus=min_surplus,
        limit=limit,
        offset=offset,
    )
