
import pandas as pd
import numpy as np
from pathlib import Path
from datetime import date, timedelta

rng = np.random.default_rng(42)

products = [
    ("STORE-001", "PROD-101", 10),
    ("STORE-001", "PROD-102", 8),
    ("STORE-001", "PROD-103", 15),
    ("STORE-001", "PROD-104", 12),
    ("STORE-002", "PROD-101", 9),
    ("STORE-002", "PROD-105", 6),
    ("STORE-002", "PROD-106", 14),
    ("STORE-002", "PROD-107", 11)
]

records = []
start_date = date.today() - timedelta(days=180)

for store_id, product_id, base_demand in products:
    for day in range(180):
        sales_date = start_date + timedelta(days=day)

        demand = base_demand

        if sales_date.weekday() >= 5:
            demand *= 1.3

        if sales_date.weekday() == 0:
            demand *= 0.8

        noise = rng.normal(0, 2)
        units_sold = max(0, round(demand + noise))

        records.append({
            "date": sales_date,
            "store_id": store_id,
            "product_id": product_id,
            "units_sold": units_sold
        })

df = pd.DataFrame(records)

output_dir = Path(__file__).parent / "data"
output_dir.mkdir(exist_ok=True)

output_file = output_dir / "synthetic_sales.csv"
df.to_csv(output_file, index=False)

print("Synthetic sales data generated")
print("Total records:", len(df))
print(df.head(10))
print("Saved to:", output_file)
