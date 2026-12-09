
def predict_daily_demand(sales_history):
    if not sales_history:
        return None

    total_sales = sum(sale.units_sold for sale in sales_history)
    average_sales = total_sales / len(sales_history)

    return average_sales


def predict_demand(sales_history, days):
    daily_demand = predict_daily_demand(sales_history)

    if daily_demand is None:
        return None

    return daily_demand * max(days, 0)


def calculate_surplus(stock_quantity, predicted_demand):
    if predicted_demand is None:
        return None

    return max(stock_quantity - predicted_demand, 0)
