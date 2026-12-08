"""Pydantic schemas for donation listings (Stage D2)."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

DonationStatus = Literal[
    "available",
    "partially_claimed",
    "claimed",
    "completed",
    "cancelled",
]

DonationRequestStatus = Literal[
    "pending",
    "approved",
    "rejected",
    "cancelled",
    "collected",
]


class DonationCreate(BaseModel):
    """Request payload for POST /api/v1/donations (explicit retailer approval)."""

    store_id: str = Field(min_length=1)
    product_id: str = Field(min_length=1)
    batch_id: str | None = None
    forecast_id: int | None = None
    quantity_listed: int = Field(gt=0)
    unit_price: float | None = Field(default=None, ge=0)
    expiry_date: date | None = None
    pickup_window: str = Field(min_length=1, max_length=120)
    approved_by_user_id: str | None = None

    @field_validator("store_id", "product_id", "pickup_window")
    @classmethod
    def _strip_required_strings(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Field cannot be empty or whitespace")
        return stripped

    @field_validator("batch_id", "approved_by_user_id")
    @classmethod
    def _strip_optional_strings(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None

    @model_validator(mode="after")
    def _require_expiry_without_batch(self) -> "DonationCreate":
        if self.batch_id is None and self.expiry_date is None:
            raise ValueError("expiry_date is required when batch_id is omitted")
        return self


class DonationItem(BaseModel):
    """Donation listing representation returned by donation endpoints."""

    id: int
    store_id: str
    store_name: str
    store_location: str | None = None
    product_id: str
    product_name: str
    category: str
    batch_id: str | None = None
    forecast_id: int | None = None
    quantity_listed: int
    quantity_reserved: int
    quantity_remaining: int
    quantity_collected: int
    unit_price: float
    expiry_date: date
    pickup_window: str | None = None
    status: DonationStatus | str
    created_at: datetime


class DonationListResponse(BaseModel):
    """Paginated donation listing response for GET /api/v1/donations."""

    total: int
    items: list[DonationItem] = Field(default_factory=list)


class DonationRequestCreate(BaseModel):
    """Request payload for POST /api/v1/donations/{id}/requests."""

    charity_id: str = Field(min_length=1)
    requested_quantity: int = Field(gt=0)
    notes: str | None = Field(default=None, max_length=1000)

    @field_validator("charity_id")
    @classmethod
    def _strip_charity_id(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("charity_id cannot be empty or whitespace")
        return stripped

    @field_validator("notes")
    @classmethod
    def _strip_notes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None


class DonationRequestItem(BaseModel):
    """Charity donation request representation."""

    id: int
    donation_id: int
    store_id: str
    product_id: str
    product_name: str
    charity_id: str
    charity_name: str
    requested_quantity: int
    match_score: float | None = None
    notes: str | None = None
    status: DonationRequestStatus | str
    created_at: datetime
    updated_at: datetime


class DonationRequestListResponse(BaseModel):
    """Paginated list of donation requests for GET /api/v1/requests."""

    total: int
    items: list[DonationRequestItem] = Field(default_factory=list)


class DonationRequestStatusUpdate(BaseModel):
    """Request payload for PATCH /api/v1/requests/{id}/status."""

    status: Literal["approved", "rejected", "cancelled", "collected"]
    collected_quantity: int | None = Field(default=None, gt=0)
    notes: str | None = Field(default=None, max_length=1000)

    @field_validator("notes")
    @classmethod
    def _strip_status_notes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        return stripped or None

    @model_validator(mode="after")
    def _validate_collected_quantity_usage(self) -> "DonationRequestStatusUpdate":
        if self.collected_quantity is not None and self.status != "collected":
            raise ValueError("collected_quantity is only valid when target status is 'collected'")
        return self


class DonationQuantitiesSnapshot(BaseModel):
    """Updated parent donation quantity counters returned after status changes."""

    quantity_listed: int
    quantity_reserved: int
    quantity_remaining: int
    quantity_collected: int
    donation_status: DonationStatus | str


class DonationRequestStatusUpdateResponse(BaseModel):
    """Response payload for PATCH /api/v1/requests/{id}/status."""

    id: int
    donation_id: int
    charity_id: str
    requested_quantity: int
    status: DonationRequestStatus | str
    donation_quantities: DonationQuantitiesSnapshot
    updated_at: datetime
