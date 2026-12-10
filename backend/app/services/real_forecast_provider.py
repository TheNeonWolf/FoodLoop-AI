
import math
from collections import defaultdict

from app.schemas.forecast import ForecastPredictionOutput
from app.services.demand_forecasting import predict_daily_demand
from app.services.surplus_service import calculate_surplus


class RealForecastProvider:
    model_version = "historical-baseline-v1"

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

                if daily_demand is not None and days >= 0:
                    forecast_days = min(
                        days, batch.horizon_days
                    )

                    total_demand = math.ceil(
                        daily_demand * forecast_days
                    )

                    remaining_demand = max(
                        total_demand - allocated_demand, 0
                    )

                    expected_sales = min(
                        batch.stock_quantity,
                        remaining_demand
                    )

                    allocated_demand += expected_sales

                    if 0 < days <= batch.horizon_days:
                        surplus = calculate_surplus(
                            batch.stock_quantity,
                            expected_sales
                        )

                predictions.append(
                    ForecastPredictionOutput(
                        store_id=batch.store_id,
                        product_id=batch.product_id,
                        batch_id=batch.batch_id,
                        predicted_surplus_qty=int(surplus),
                        confidence_score=0.0,
                        model_version=self.model_version
                    )
                )

        return predictions
