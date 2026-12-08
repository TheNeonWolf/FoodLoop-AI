"""Charity matching API route connecting Person 2's CharityMatcherProvider."""

from fastapi import APIRouter, Depends, Header, Query, status
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.schemas.matching import DonationMatchListResponse
from app.services.matching_provider import (
    CharityMatcherProvider,
    get_charity_matcher_provider,
)
from app.services.matching_service import get_matches_for_donation

router = APIRouter(tags=["matches"])


@router.get(
    "/matches",
    response_model=DonationMatchListResponse,
    status_code=status.HTTP_200_OK,
    summary="Retrieve ranked charity matching recommendations for a donation",
)
def get_donation_matches(
    donation_id: int = Query(..., gt=0, description="Target donation listing ID"),
    limit: int = Query(default=20, ge=1, le=100),
    x_demo_user_id: str | None = Header(default=None, alias="X-Demo-User-Id"),
    db: Session = Depends(get_db),
    provider: CharityMatcherProvider = Depends(get_charity_matcher_provider),
) -> DonationMatchListResponse:
    """Return advisory charity recommendations without creating requests or reserving stock."""
    return get_matches_for_donation(
        db=db,
        provider=provider,
        donation_id=donation_id,
        limit=limit,
        demo_user_id=x_demo_user_id,
    )
