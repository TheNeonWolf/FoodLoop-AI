
def predict_daily_demand(sales_history):
    if not sales_history:
        return None

    sorted_sales = sorted(
        sales_history, key=lambda sale: sale.date
    )

    recent_sales = sorted_sales[-14:]

    total_sales = sum(
        sale.units_sold for sale in recent_sales
    )

    return total_sales / len(recent_sales)


def predict_demand(sales_history, days):
    daily_demand = predict_daily_demand(sales_history)

    if daily_demand is None:
        return None

    return daily_demand * max(days, 0)


def calculate_surplus(stock_quantity, predicted_demand):
    if predicted_demand is None:
        return None

    return max(stock_quantity - predicted_demand, 0)
