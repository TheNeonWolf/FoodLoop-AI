
import pandas as pd
import joblib
from pathlib import Path

from sklearn.ensemble import RandomForestRegressor
from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import OneHotEncoder
from sklearn.pipeline import Pipeline
from sklearn.metrics import mean_absolute_error

base_dir = Path(__file__).parent

df = pd.read_csv(base_dir / "data" / "synthetic_sales.csv")

df["date"] = pd.to_datetime(df["date"])

df = df.sort_values("date")

# Create features
df["weekday"] = df["date"].dt.day_of_week
df["month"] = df["date"].dt.month
df["is_weekend"] = (df["weekday"] >= 5).astype(int)

features = [
    "store_id",
    "product_id",
    "weekday",
    "month",
    "is_weekend"
]

target = "units_sold"

# Time-based train/test split
dates = df["date"].drop_duplicates().sort_values()

split_date = dates.iloc[int(len(dates) * 0.8)]

train = df[df["date"] < split_date].copy()
test = df[df["date"] >= split_date].copy()

X_train = train[features]
y_train = train[target]

X_test = test[features]
y_test = test[target]

# Baseline: recent average sales
recent_train = train[
    train["date"] >= split_date - pd.Timedelta(days=14)
]

average_sales = recent_train.groupby(
    ["store_id", "product_id"]
)["units_sold"].mean()

test["baseline_prediction"] = [
    average_sales.get(
        (store, product),
        train["units_sold"].mean()
    )
    for store, product in zip(
        test["store_id"], test["product_id"]
    )
]

baseline_mae = mean_absolute_error(
    y_test, test["baseline_prediction"]
)

# Convert categorical features
preprocessor = ColumnTransformer(
    transformers=[
        (
            "categories",
            OneHotEncoder(handle_unknown="ignore"),
            ["store_id", "product_id"]
        )
    ],
    remainder="passthrough"
)

model = Pipeline([
    ("preprocessing", preprocessor),
    ("regressor", RandomForestRegressor(
        n_estimators=100,
        max_depth=8,
        random_state=42
    ))
])

# Train and evaluate
model.fit(X_train, y_train)

predictions = model.predict(X_test)

model_mae = mean_absolute_error(
    y_test, predictions
)

print("Training records:", len(train))
print("Testing records:", len(test))
print("Split date:", split_date.date())

print("\nModel Evaluation")
print("------------------------")
print("Baseline MAE:", round(baseline_mae, 3))
print("Random Forest MAE:", round(model_mae, 3))

if baseline_mae > 0:
    improvement = (
        (baseline_mae - model_mae) / baseline_mae
    ) * 100

    print("MAE improvement:", round(improvement, 2), "%")

# Save model
model_dir = base_dir / "models"
model_dir.mkdir(exist_ok=True)

joblib.dump(
    model,
    model_dir / "demand_model.pkl"
)

print("\nModel saved successfully")
