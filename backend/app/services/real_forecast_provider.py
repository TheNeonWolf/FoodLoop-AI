
import math
import os

from collections import defaultdict
from datetime import timedelta
from pathlib import Path

from app.schemas.forecast import ForecastPredictionOutput
from app.services.demand_forecasting import predict_daily_demand
from app.services.surplus_service import calculate_surplus


DEMO_PRODUCTS = {
    ("STORE-001", "PROD-101"),
    ("STORE-001", "PROD-102"),
    ("STORE-001", "PROD-103"),
    ("STORE-001", "PROD-104"),
    ("STORE-002", "PROD-101"),
    ("STORE-002", "PROD-105"),
    ("STORE-002", "PROD-106"),
    ("STORE-002", "PROD-107")
}

MODEL_PATH = (
    Path(__file__).resolve().parents[3]
    / "ml"
    / "models"
    / "demand_model.pkl"
)


class RealForecastProvider:

    def __init__(self):
        self.demo_mode = (
            os.getenv("FOODLOOP_ML_DEMO", "0") == "1"
        )

        self.model_version = (
            "hybrid-synthetic-demo-v1"
            if self.demo_mode and MODEL_PATH.exists()
            else "historical-baseline-v1"
        )

    def forecast_demand(self, batch, daily_demand, days):
        if days <= 0:
            return 0.0, "historical-baseline-v1"

        key = (batch.store_id, batch.product_id)

        if (
            self.demo_mode
            and key in DEMO_PRODUCTS
            and MODEL_PATH.exists()
        ):
            from app.services.ml_forecasting import predict_ml_demand

            start_date = (
                batch.expiry_date
                - timedelta(days=batch.days_until_expiry)
            )

            demand = predict_ml_demand(
                batch.store_id,
                batch.product_id,
                start_date,
                days
            )

            return demand, "random-forest-synthetic-v1"

        if daily_demand is None:
            return None, "insufficient-data-v1"

        return (
            daily_demand * days,
            "historical-baseline-v1"
        )

    def predict(self, batches):
        predictions = []
        grouped_batches = defaultdict(list)

        for batch in batches:
            key = (batch.store_id, batch.product_id)
            grouped_batches[key].append(batch)

        for group in grouped_batches.values():

            group.sort(
                key=lambda batch: (
                    batch.expiry_date,
                    batch.batch_id
                )
            )

            daily_demand = predict_daily_demand(
                group[0].sales_history
            )

            allocated_demand = 0

            for batch in group:
                days = batch.days_until_expiry
                surplus = 0
                version = "outside-forecast-window-v1"

                if days > 0:
                    forecast_days = min(
                        days, batch.horizon_days
                    )

                    demand, version = self.forecast_demand(
                        batch,
                        daily_demand,
                        forecast_days
                    )

                    if demand is not None:
                        remaining_demand = max(
                            math.ceil(demand)
                            - allocated_demand,
                            0
                        )

                        expected_sales = min(
                            batch.stock_quantity,
                            remaining_demand
                        )

                        allocated_demand += expected_sales

                        if days <= batch.horizon_days:
                            surplus = calculate_surplus(
                                batch.stock_quantity,
                                expected_sales
                            )
                        else:
                            version = "outside-forecast-window-v1"

                predictions.append(
                    ForecastPredictionOutput(
                        store_id=batch.store_id,
                        product_id=batch.product_id,
                        batch_id=batch.batch_id,
                        predicted_surplus_qty=int(surplus),
                        confidence_score=0.0,
                        model_version=version
                    )
                )

        return predictions
