
import math


def calculate_surplus(stock_quantity, predicted_demand):
    if predicted_demand is None:
        return None

    return max(
        stock_quantity - math.ceil(predicted_demand),
        0
    )


def assess_expiry_risk(stock_quantity, surplus, days_to_expiry):
    if days_to_expiry < 0:
        return "expired"

    if stock_quantity == 0:
        return "low"

    if surplus is None:
        return "unknown"

    surplus_ratio = surplus / stock_quantity

    if surplus == 0:
        return "low"

    if days_to_expiry <= 1:
        return "high"

    if surplus_ratio >= 0.5:
        return "high"

    if surplus_ratio >= 0.2:
        return "medium"

    return "low"


def recommend_action(surplus, days_to_expiry, risk_level):
    if days_to_expiry < 0:
        return "exclude"

    if surplus is None:
        return "review"

    if surplus == 0:
        return "monitor"

    if days_to_expiry <= 1:
        return "consider_donation"

    if risk_level in ["medium", "high"]:
        return "consider_markdown"

    return "monitor"
