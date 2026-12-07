"""Pydantic schemas for store and charity directory endpoints."""

from datetime import datetime

from pydantic import BaseModel, Field


class StoreItem(BaseModel):
    """Store summary returned by GET /api/v1/stores."""

    store_id: str
    name: str
    location: str | None = None
    contact_email: str | None = None
    created_at: datetime


class StoreListResponse(BaseModel):
    """Paginated list of stores."""

    total: int
    items: list[StoreItem] = Field(default_factory=list)


class CharityItem(BaseModel):
    """Charity summary returned by GET /api/v1/charities."""

    charity_id: str
    name: str
    location: str | None = None
    accepted_categories: list[str] = Field(default_factory=list)
    contact_email: str | None = None
    created_at: datetime


class CharityListResponse(BaseModel):
    """Paginated list of charities."""

    total: int
    items: list[CharityItem] = Field(default_factory=list)
