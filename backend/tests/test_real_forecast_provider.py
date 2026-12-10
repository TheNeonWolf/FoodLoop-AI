
from datetime import date, timedelta

from app.schemas.forecast import (
    ForecastBatchInput,
    ForecastSalesPoint
)

from app.services.real_forecast_provider import (
    RealForecastProvider
)


def create_batch():
    today = date.today()

    return ForecastBatchInput(
        store_id="STORE-001",
        store_name="Sample Caterer",
        product_id="PROD-101",
        product_name="Bread",
        category="Bakery",
        batch_id="BATCH-001",
        stock_quantity=50,
        expiry_date=today + timedelta(days=2),
        days_until_expiry=2,
        unit_price=2.0,
        horizon_days=3,
        sales_history=[
            ForecastSalesPoint(
                date=today - timedelta(days=i),
                units_sold=10
            )
            for i in range(1, 15)
        ]
    )


def test_surplus_prediction():
    provider = RealForecastProvider()
    result = provider.predict([create_batch()])

    assert len(result) == 1
    assert result[0].predicted_surplus_qty == 30


def test_missing_sales_history():
    batch = create_batch()
    batch.sales_history = []

    result = RealForecastProvider().predict([batch])

    assert result[0].predicted_surplus_qty == 0


def test_expired_batch():
    batch = create_batch()
    batch.days_until_expiry = -1

    result = RealForecastProvider().predict([batch])

    assert result[0].predicted_surplus_qty == 0


def test_empty_inventory():
    result = RealForecastProvider().predict([])

    assert result == []


def test_multiple_batches():
    first = create_batch()
    first.stock_quantity = 15
    first.days_until_expiry = 1
    first.expiry_date = date.today() + timedelta(days=1)

    second = create_batch()
    second.batch_id = "BATCH-002"
    second.stock_quantity = 30

    results = RealForecastProvider().predict(
        [first, second]
    )

    assert results[0].predicted_surplus_qty == 5
    assert results[1].predicted_surplus_qty == 20
