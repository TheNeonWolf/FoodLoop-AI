"""Pydantic schemas for GET /api/v1/impact."""

from pydantic import BaseModel, Field


class CategoryImpactItem(BaseModel):
    """Food rescued breakdown for a single food category."""

    category: str
    units_rescued: int
    estimated_value_saved: float


class StoreImpactItem(BaseModel):
    """Food rescued breakdown for a single contributing store."""

    store_id: str
    store_name: str
    completed_collections: int
    units_rescued: int
    estimated_value_saved: float


class CharityImpactItem(BaseModel):
    """Food rescued breakdown for a single recipient charity."""

    charity_id: str
    charity_name: str
    completed_collections: int
    units_rescued: int
    estimated_value_saved: float


class ImpactResponse(BaseModel):
    """Aggregated food rescue impact computed strictly from CollectionRecord rows."""

    total_completed_collections: int
    total_units_rescued: int
    estimated_value_saved: float
    active_stores_contributing: int
    active_charities_served: int
    by_category: list[CategoryImpactItem] = Field(default_factory=list)
    by_store: list[StoreImpactItem] = Field(default_factory=list)
    by_charity: list[CharityImpactItem] = Field(default_factory=list)
