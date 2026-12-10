
from datetime import date, timedelta

from app.schemas.matching import (
    MatchDonationContext,
    MatchCharityProfile,
    MatchRequestInput
)

from app.services.charity_matching import (
    WeightedCharityMatcher
)


def create_donation(days=1):
    return MatchDonationContext(
        donation_id=1,
        store_id="STORE-001",
        store_name="Sample Bakery",
        store_location="Jurong",
        product_id="PROD-102",
        product_name="Bread",
        category="Bakery",
        quantity_remaining=30,
        expiry_date=date.today() + timedelta(days=days),
        days_until_expiry=days,
        pickup_window="2 PM - 5 PM"
    )


def create_charities():
    return [
        MatchCharityProfile(
            charity_id="CHARITY-001",
            name="Charity A",
            location="Jurong",
            accepted_categories=["Bakery"]
        ),
        MatchCharityProfile(
            charity_id="CHARITY-002",
            name="Charity B",
            location="Tampines",
            accepted_categories=["Bakery"]
        ),
        MatchCharityProfile(
            charity_id="CHARITY-003",
            name="Charity C",
            location="Jurong",
            accepted_categories=["Vegetables"]
        )
    ]


def test_matching_ranking():
    request = MatchRequestInput(
        donation=create_donation(),
        charities=create_charities()
    )

    matcher = WeightedCharityMatcher()
    result = matcher.match(request)

    assert len(result.matches) == 2
    assert result.matches[0].charity_id == "CHARITY-001"
    assert result.matches[0].match_score == 1.0
    assert result.matches[1].match_score == 0.7


def test_expired_donation():
    request = MatchRequestInput(
        donation=create_donation(days=-1),
        charities=create_charities()
    )

    matcher = WeightedCharityMatcher()
    result = matcher.match(request)

    assert len(result.matches) == 0


def test_no_charities():
    request = MatchRequestInput(
        donation=create_donation(),
        charities=[]
    )

    matcher = WeightedCharityMatcher()
    result = matcher.match(request)

    assert len(result.matches) == 0


def test_case_insensitive_category():
    charity = MatchCharityProfile(
        charity_id="CHARITY-004",
        name="Charity D",
        location="jurong",
        accepted_categories=["bakery"]
    )

    request = MatchRequestInput(
        donation=create_donation(),
        charities=[charity]
    )

    result = WeightedCharityMatcher().match(request)

    assert len(result.matches) == 1
    assert result.matches[0].match_score == 1.0
