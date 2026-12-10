
from app.schemas.matching import (
    CharityMatchRecommendation,
    CharityMatchOutput
)


def normalise(value):
    return value.strip().lower() if value else ""


def is_eligible(donation, charity):
    if donation.days_until_expiry < 0:
        return False

    if donation.quantity_remaining <= 0:
        return False

    category = normalise(donation.category)

    accepted_categories = [
        normalise(item)
        for item in charity.accepted_categories
    ]

    if not category or category not in accepted_categories:
        return False

    return True


def calculate_match_score(donation, charity):
    score = 0.7
    reasons = [
        f"Charity accepts {donation.category} products"
    ]

    store_location = normalise(donation.store_location)
    charity_location = normalise(charity.location)

    if store_location and charity_location:
        if store_location == charity_location:
            score += 0.3
            reasons.append("Store and charity locations match")
        else:
            reasons.append("Different recorded locations")
    else:
        reasons.append("Location information unavailable")

    if donation.days_until_expiry <= 1:
        reasons.append("Donation requires urgent collection")

    return round(score, 2), reasons


class WeightedCharityMatcher:
    model_version = "weighted-matching-v1"
    is_mock = False

    def match(self, request):
        donation = request.donation
        recommendations = []

        for charity in request.charities:
            if not is_eligible(donation, charity):
                continue

            score, reasons = calculate_match_score(
                donation, charity
            )

            recommendations.append(
                CharityMatchRecommendation(
                    charity_id=charity.charity_id,
                    match_score=score,
                    match_reasons=reasons
                )
            )

        recommendations.sort(
            key=lambda item: (
                -item.match_score,
                item.charity_id
            )
        )

        return CharityMatchOutput(
            model_version=self.model_version,
            matches=recommendations
        )
