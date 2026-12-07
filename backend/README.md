# FoodLoop AI — Backend Service

FastAPI + PostgreSQL 16 backend for FoodLoop AI (Person 1).

> **Hackathon MVP Notice:** This backend uses lightweight, demo-level actor identification (`store_id`, `charity_id`, `user_id` and seeded demo records). It is **not** production authentication or security.

---

## 1. Local Setup & Startup

### 1.1 Configure Environment Variables
From the repository root (`FoodLoop-AI/`), copy `.env.example` to `.env`:

```powershell
Copy-Item .env.example .env
```

> Never commit `.env` to version control. `.env.example` uses port `5433` for Docker PostgreSQL to avoid colliding with any local PostgreSQL installation on port `5432`.

### 1.2 Start PostgreSQL via Docker Compose
From the repository root:

```powershell
docker compose up -d
docker compose ps
```

Confirm `foodloop-postgres` shows status `healthy` on port `5433 -> 5432`.

### 1.3 Create & Activate the Python Virtual Environment
From the repository root (using Python 3.13):

```powershell
py -3.13 -m venv backend\.venv
.\backend\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt
```

### 1.4 Seed Demo Data
From `backend/` (with `.venv` activated):

```powershell
cd backend
python -m app.database.seed
```

Seeded demo IDs:
- **Stores:** `STORE-001` (`FreshMart Central`), `STORE-002` (`GreenGrocer North`)
- **Charities:** `CHARITY-001` (`City Harvest Kitchen`), `CHARITY-002` (`Neighborhood Food Bridge`)
- **Users:** `USER-RET-001`, `USER-CHR-001`, `USER-ADM-001`

### 1.5 Start the FastAPI Server
From `backend/`:

```powershell
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

- Health check: `GET http://localhost:8000/health`
- Interactive Swagger UI: `http://localhost:8000/docs`
- API Contract: [`docs/API_CONTRACT.md`](../docs/API_CONTRACT.md)

---

## 2. Excel / CSV Inventory Integration

### 2.1 Sample Template
A ready-to-use Excel workbook is provided at [`sample_data/inventory_template.xlsx`](../sample_data/inventory_template.xlsx) containing:
- **`inventory` worksheet:** `store_id`, `product_id`, `product_name`, `category`, `batch_id`, `stock_quantity`, `expiry_date`, `unit_price`
- **`sales_history` worksheet (optional):** `date`, `store_id`, `product_id`, `units_sold`

Supported upload formats: `.xlsx` and `.csv` (`.xls` is deferred for MVP and returns HTTP `400`).

### 2.2 Uploading via Swagger UI
1. Start the FastAPI server and open `http://localhost:8000/docs`.
2. Expand **`POST /api/v1/inventory/import`**.
3. Click **Try it out**.
4. Leave `import_type` as `auto` (or choose `inventory` / `sales`), upload `sample_data/inventory_template.xlsx` in the `file` field, and click **Execute**.

### 2.3 Example Request (`curl`)

```bash
curl -X POST "http://localhost:8000/api/v1/inventory/import?import_type=auto" \
  -F "file=@../sample_data/inventory_template.xlsx"
```

### 2.4 Example Response (`200 OK`)

```json
{
  "filename": "inventory_template.xlsx",
  "import_type": "auto",
  "total_rows": 18,
  "imported_rows": 18,
  "updated_rows": 0,
  "rejected_rows": 0,
  "skipped_duplicates": 0,
  "inventory_summary": {
    "total_rows": 8,
    "imported_rows": 8,
    "updated_rows": 0,
    "rejected_rows": 0,
    "skipped_duplicates": 0
  },
  "sales_summary": {
    "total_rows": 10,
    "imported_rows": 10,
    "updated_rows": 0,
    "rejected_rows": 0,
    "skipped_duplicates": 0
  },
  "errors": []
}
```

### 2.5 UPSERT & Duplicate Behavior
- **Inventory batches** are uniquely keyed by `(store_id, product_id, batch_id)`:
  - Re-uploading an existing batch updates `stock_quantity`, `expiry_date`, and `unit_price` (`updated_rows`).
  - Duplicate batch rows within the same uploaded file are rejected (`DUPLICATE_IN_FILE`, `skipped_duplicates`).
- **Sales history** represents daily aggregate units sold keyed by `(date, store_id, product_id)`:
  - Re-uploading an existing `(date, store_id, product_id)` updates `units_sold` (`updated_rows`).
  - Duplicate rows within the same upload are rejected (`DUPLICATE_IN_FILE`).

### 2.6 Common Validation Error Codes

| HTTP Status | `error_code` | Meaning |
|---|---|---|
| `400` | `UNSUPPORTED_FILE_FORMAT` | File is not `.xlsx` or `.csv` (e.g. `.xls`, `.txt`) |
| `400` | `EMPTY_FILE` | File has 0 bytes, no worksheets, or headers without data rows |
| `400` | `MISSING_REQUIRED_COLUMNS` | One or more required columns are missing |
| `400` | `MALFORMED_FILE` / `MALFORMED_WORKSHEET` | Corrupt file, duplicate column headers, or invalid sheet layout |
| `413` | `FILE_TOO_LARGE` | File exceeds `MAX_UPLOAD_SIZE_BYTES` (default 10 MB) |
| `200` (row error) | `MISSING_VALUE` | Required cell value is blank |
| `200` (row error) | `INVALID_VALUE` | Negative or non-numeric `stock_quantity`, `unit_price`, or `units_sold` |
| `200` (row error) | `INVALID_DATE` | Unrecognized date format (use `YYYY-MM-DD`, `DD/MM/YYYY`, or Excel date cells) |
| `200` (row error) | `DUPLICATE_IN_FILE` | Duplicate `(store_id, product_id, batch_id)` or `(date, store_id, product_id)` in same upload |
| `200` (row error) | `UNKNOWN_PRODUCT` | Sales row references a `product_id` not yet imported |

---

## 3. Forecasting Integration (Person 2 Interface)

The backend forecasting routes (`POST /api/v1/forecasts/run` and `GET /api/v1/forecasts`) are decoupled from ML model logic via [`ForecastProvider`](app/services/forecast_provider.py).

- **Default Mock:** `MockForecastProvider` (`model_version = "mock-fixture-v1"`) returns predetermined/configurable fixture predictions for backend integration testing and does **not** perform demand forecasting or statistical calculations.
- **How Person 2 Connects the Real Model:**
  1. Create an adapter implementing `ForecastProvider` (`model_version: str` and `predict(batches: list[ForecastBatchInput]) -> list[ForecastPredictionOutput]`).
  2. Accept `list[ForecastBatchInput]` (raw inventory + chronological `sales_history` as documented in [`docs/API_CONTRACT.md`](../docs/API_CONTRACT.md)) and return one `ForecastPredictionOutput` per `(store_id, product_id, batch_id)`.
  3. Raise `ForecastProviderError` on inference errors.
  4. Return the real adapter from `get_forecast_provider()` in `backend/app/services/forecast_provider.py`. REST endpoints, validation, and PostgreSQL persistence require no changes.

---

## 4. Running Tests

### Default SQLite Unit Tests
From `backend/`:

```powershell
pytest -v
```

### PostgreSQL 16 Integration Tests
With `foodloop-postgres` running and `.env` configured:

```powershell
$env:TEST_USE_ENV_DB="1"
pytest -v
Remove-Item Env:TEST_USE_ENV_DB
```

PostgreSQL tests run inside an isolated temporary schema (`pytest_smoke`) and clean up that schema afterward without resetting `public` data or the Docker volume.
