"""Orchestration service for GET /api/v1/matches."""

from datetime import date

from fastapi import status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.exceptions import DomainError
from app.models.charity import Charity
from app.models.donation import Donation
from app.schemas.matching import (
    CharityMatchOutput,
    DonationMatchItem,
    DonationMatchListResponse,
    MatchCharityProfile,
    MatchDonationContext,
    MatchRequestInput,
)
from app.services.inventory_service import get_demo_user
from app.services.matching_provider import CharityMatcherProvider, MatchingProviderError

MATCHING_NOTE = (
    "Recommendations are advisory only and do not reserve stock or create donation requests."
)


def get_matches_for_donation(
    db: Session,
    provider: CharityMatcherProvider,
    *,
    donation_id: int,
    limit: int = 20,
    demo_user_id: str | None = None,
) -> DonationMatchListResponse:
    """Retrieve donation + charities, invoke CharityMatcherProvider, validate, and return ranked matches."""
    scoped_charity_code: str | None = None
    user = get_demo_user(db, demo_user_id) if demo_user_id else None

    donation = db.scalar(
        select(Donation)
        .options(joinedload(Donation.store), joinedload(Donation.product))
        .where(Donation.id == donation_id)
    )
    if donation is None:
        raise DomainError(
            status_code=status.HTTP_404_NOT_FOUND,
            error_code="DONATION_NOT_FOUND",
            message=f"Donation '{donation_id}' not found",
        )

    if user is not None:
        if user.role == "retailer":
            if user.store_id != donation.store_id:
                raise DomainError(
                    status_code=status.HTTP_403_FORBIDDEN,
                    error_code="DEMO_ACCESS_DENIED",
                    message=(
                        f"Retailer '{demo_user_id}' cannot access matches for store "
                        f"'{donation.store.store_code}'"
                    ),
                )
        elif user.role == "charity":
            if user.charity is None:
                raise DomainError(
                    status_code=status.HTTP_403_FORBIDDEN,
                    error_code="DEMO_ACCESS_DENIED",
                    message=f"Charity user '{demo_user_id}' is not assigned to a charity",
                )
            scoped_charity_code = user.charity.charity_code

    if donation.status not in ("available", "partially_claimed") or donation.quantity_remaining <= 0:
        raise DomainError(
            status_code=status.HTTP_409_CONFLICT,
            error_code="DONATION_NOT_AVAILABLE",
            message=f"Donation '{donation_id}' is not available for matching",
        )

    charities = db.scalars(select(Charity).order_by(Charity.charity_code.asc())).all()
    if not charities:
        return DonationMatchListResponse(
            donation_id=donation.id,
            model_version=provider.model_version,
            is_mock=bool(getattr(provider, "is_mock", False)),
            note=MATCHING_NOTE,
            matches=[],
        )

    charity_map = {charity.charity_code: charity for charity in charities}
    today = date.today()
    match_input = MatchRequestInput(
        donation=MatchDonationContext(
            donation_id=donation.id,
            store_id=donation.store.store_code,
            store_name=donation.store.name,
            store_location=donation.store.location,
            product_id=donation.product.product_code,
            product_name=donation.product.product_name,
            category=donation.product.category,
            quantity_remaining=donation.quantity_remaining,
            expiry_date=donation.expiry_date,
            days_until_expiry=(donation.expiry_date - today).days,
            pickup_window=donation.pickup_window,
        ),
        charities=[
            MatchCharityProfile(
                charity_id=charity.charity_code,
                name=charity.name,
                location=charity.location,
                accepted_categories=list(charity.accepted_categories or []),
            )
            for charity in charities
        ],
    )

    try:
        output = provider.match(match_input)
    except MatchingProviderError as exc:
        raise DomainError(
            status_code=status.HTTP_502_BAD_GATEWAY,
            error_code="MATCHING_PROVIDER_ERROR",
            message=str(exc),
        ) from exc
    except Exception as exc:
        raise DomainError(
            status_code=status.HTTP_502_BAD_GATEWAY,
            error_code="MATCHING_PROVIDER_ERROR",
            message=f"Matching provider raised an unexpected error: {exc}",
        ) from exc

    if not isinstance(output, CharityMatchOutput) or not output.model_version.strip():
        raise DomainError(
            status_code=status.HTTP_502_BAD_GATEWAY,
            error_code="INVALID_MATCH_OUTPUT",
            message="Matching provider returned an invalid response structure",
        )

    seen_charities: set[str] = set()
    validated_items: list[DonationMatchItem] = []
    for rec in output.matches:
        charity_obj = charity_map.get(rec.charity_id)
        if charity_obj is None:
            raise DomainError(
                status_code=status.HTTP_502_BAD_GATEWAY,
                error_code="INVALID_MATCH_OUTPUT",
                message=f"Matching provider returned unknown charity_id '{rec.charity_id}'",
            )
        if rec.charity_id in seen_charities:
            raise DomainError(
                status_code=status.HTTP_502_BAD_GATEWAY,
                error_code="INVALID_MATCH_OUTPUT",
                message=f"Matching provider returned duplicate charity_id '{rec.charity_id}'",
            )
        if not (0.0 <= rec.match_score <= 1.0):
            raise DomainError(
                status_code=status.HTTP_502_BAD_GATEWAY,
                error_code="INVALID_MATCH_OUTPUT",
                message=f"match_score ({rec.match_score}) must be within [0.0, 1.0]",
            )
        seen_charities.add(rec.charity_id)
        if scoped_charity_code and rec.charity_id != scoped_charity_code:
            continue
        validated_items.append(
            DonationMatchItem(
                charity_id=charity_obj.charity_code,
                charity_name=charity_obj.name,
                location=charity_obj.location,
                accepted_categories=list(charity_obj.accepted_categories or []),
                match_score=float(rec.match_score),
                match_reasons=list(rec.match_reasons),
            )
        )

    validated_items.sort(key=lambda item: (-item.match_score, item.charity_id))

    return DonationMatchListResponse(
        donation_id=donation.id,
        model_version=output.model_version.strip(),
        is_mock=bool(getattr(provider, "is_mock", False)),
        note=MATCHING_NOTE,
        matches=validated_items[:limit],
    )
