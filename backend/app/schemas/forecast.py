"""Pydantic schemas for forecasting integration endpoints and Person 2 provider contract."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field


class ForecastSalesPoint(BaseModel):
    """Single daily aggregate sales observation passed to ForecastProvider."""

    date: date
    units_sold: int = Field(ge=0)


class ForecastBatchInput(BaseModel):
    """Raw inventory batch + sales history payload passed to Person 2's ForecastProvider."""

    store_id: str
    store_name: str
    store_location: str | None = None
    product_id: str
    product_name: str
    category: str
    batch_id: str
    stock_quantity: int = Field(ge=0)
    expiry_date: date
    days_until_expiry: int
    unit_price: float = Field(ge=0)
    horizon_days: int = Field(ge=1)
    sales_history: list[ForecastSalesPoint] = Field(default_factory=list)


class ForecastPredictionOutput(BaseModel):
    """Structured surplus prediction returned by Person 2's ForecastProvider."""

    store_id: str
    product_id: str
    batch_id: str
    predicted_surplus_qty: int
    confidence_score: float
    model_version: str


class ForecastRunRequest(BaseModel):
    """Request body for POST /api/v1/forecasts/run."""

    store_id: str | None = Field(
        default=None,
        description="Optional store_code filter; auto-scoped if X-Demo-User-Id is a retailer.",
    )
    horizon_days: int = Field(default=3, ge=1, le=30)
    product_ids: list[str] | None = Field(
        default=None,
        description="Optional list of product_code values to forecast.",
    )


class ForecastItem(BaseModel):
    """Persisted surplus forecast item returned by forecast endpoints."""

    id: int
    store_id: str
    product_id: str
    product_name: str
    batch_id: str | None = None
    stock_quantity: int | None = None
    expiry_date: date | None = None
    predicted_surplus_qty: int
    confidence_score: float
    forecast_horizon_days: int
    model_version: str
    status: Literal["pending_review", "approved", "dismissed"] | str
    generated_at: datetime


class ForecastRunResponse(BaseModel):
    """Response payload for POST /api/v1/forecasts/run."""

    model_version: str
    generated_count: int
    note: str
    forecasts: list[ForecastItem] = Field(default_factory=list)


class ForecastListResponse(BaseModel):
    """Paginated response payload for GET /api/v1/forecasts."""

    total: int
    items: list[ForecastItem] = Field(default_factory=list)
