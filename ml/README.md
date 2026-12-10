# FoodLoop AI — Demand Forecasting

## Objective
Predict daily product demand to support surplus food detection and reduce avoidable food wastage.

## Dataset
- Synthetic historical sales data
- 180 days of sales history
- 8 store-product combinations
- 1,440 total records
- Simulated weekday and weekend demand patterns

## Models
- Baseline: Recent 14-day average sales
- Machine learning: Random Forest Regressor

## Input Features
- Store ID
- Product ID
- Day of the week
- Month
- Weekend indicator

## Evaluation Method
- Chronological 80/20 train-test split
- Training records: 1,152
- Testing records: 288
- Evaluation metric: Mean Absolute Error (MAE)

## Results

| Model | MAE |
|---|---:|
| Average-sales baseline | 2.290 |
| Random Forest | 1.656 |

Random Forest achieved a 27.7% reduction in MAE compared to the baseline.

## Limitations
- Evaluation is based on synthetic data, not actual retailer sales.
- Demand patterns are simulated.
- Real-world performance requires validation using actual historical sales.
- The model has not yet been integrated into the backend.

## Reproduction

Run the following from the ml directory:

`python generate_sales_data.py`

`python train_forecast_model.py`