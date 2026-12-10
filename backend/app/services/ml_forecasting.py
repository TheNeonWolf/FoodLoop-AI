
import pandas as pd
import joblib

from datetime import timedelta
from pathlib import Path
from functools import lru_cache

MODEL_PATH = (
    Path(__file__).resolve().parents[3]
    / "ml"
    / "models"
    / "demand_model.pkl"
)


@lru_cache(maxsize=1)
def load_model():
    return joblib.load(MODEL_PATH)


def predict_ml_demand(store_id, product_id, start_date, days):
    if days <= 0:
        return 0.0

    model = load_model()
    records = []

    for day in range(days):
        future_date = start_date + timedelta(days=day)

        records.append({
            "store_id": store_id,
            "product_id": product_id,
            "weekday": future_date.weekday(),
            "month": future_date.month,
            "is_weekend": int(future_date.weekday() >= 5)
        })

    features = pd.DataFrame(records)

    predictions = model.predict(features)

    return float(predictions.clip(min=0).sum())
