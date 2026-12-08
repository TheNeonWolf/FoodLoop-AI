"""Pydantic schemas for charity matching integration and GET /api/v1/matches."""

from datetime import date

from pydantic import BaseModel, Field


class MatchDonationContext(BaseModel):
    """Donation attributes passed to Person 2's CharityMatcherProvider."""

    donation_id: int
    store_id: str
    store_name: str
    store_location: str | None = None
    product_id: str
    product_name: str
    category: str
    quantity_remaining: int = Field(gt=0)
    expiry_date: date
    days_until_expiry: int
    pickup_window: str | None = None


class MatchCharityProfile(BaseModel):
    """Charity profile attributes passed to Person 2's CharityMatcherProvider."""

    charity_id: str
    name: str
    location: str | None = None
    accepted_categories: list[str] = Field(default_factory=list)


class MatchRequestInput(BaseModel):
    """Input payload sent to CharityMatcherProvider.match(...)."""

    donation: MatchDonationContext
    charities: list[MatchCharityProfile] = Field(default_factory=list)


class CharityMatchRecommendation(BaseModel):
    """Single charity recommendation returned by CharityMatcherProvider."""

    charity_id: str
    match_score: float
    match_reasons: list[str] = Field(default_factory=list)


class CharityMatchOutput(BaseModel):
    """Structured recommendation response returned by CharityMatcherProvider."""

    model_version: str
    matches: list[CharityMatchRecommendation] = Field(default_factory=list)


class DonationMatchItem(BaseModel):
    """Enriched charity recommendation returned by GET /api/v1/matches."""

    charity_id: str
    charity_name: str
    location: str | None = None
    accepted_categories: list[str] = Field(default_factory=list)
    match_score: float
    match_reasons: list[str] = Field(default_factory=list)


class DonationMatchListResponse(BaseModel):
    """Response payload for GET /api/v1/matches."""

    donation_id: int
    model_version: str
    is_mock: bool
    note: str
    matches: list[DonationMatchItem] = Field(default_factory=list)
