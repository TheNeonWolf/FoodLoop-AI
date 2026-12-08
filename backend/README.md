# FoodLoop AI — Backend Service

FastAPI + PostgreSQL 16 backend for FoodLoop AI (Person 1).

> **Hackathon MVP Notice:** This backend uses lightweight, demo-level access control via seeded demo IDs (`store_id`, `charity_id`, `user_id`) and the optional `X-Demo-User-Id` header. It is **not** production authentication or security.

---

## 1. Architecture Overview

Layered FastAPI architecture under `backend/app/`:
- **`core/`** — Pydantic settings ([`config.py`](app/core/config.py)) and structured [`DomainError`](app/core/exceptions.py) handling.
- **`database/`** — SQLAlchemy 2.x engine/session factory ([`connection.py`](app/database/connection.py)), `Base` + `TimestampMixin` ([`base.py`](app/database/base.py)), and idempotent demo seeder ([`seed.py`](app/database/seed.py)).
- **`models/`** — 10 PostgreSQL entities (`users`, `stores`, `charities`, `products`, `inventory_batches`, `sales_records`, `forecast_results`, `donations`, `donation_requests`, `collection_records`) with `CHECK` and `UNIQUE` constraints.
- **`schemas/`** — Pydantic v2 request/response DTOs and Person 2 integration contracts.
- **`utils/`** — `.xlsx` / `.csv` parser and row-level validator ([`parsers.py`](app/utils/parsers.py)).
- **`services/`** — Import UPSERT service, inventory/directory queries, forecasting orchestration + `ForecastProvider`, donation & transaction-locked request lifecycle, matching orchestration + `CharityMatcherProvider`, and impact analytics.
- **`api/routes/`** — Versioned REST endpoints under `/api/v1` plus `/health`.

---

## 2. Database Entities

| Table | Key Identity / Constraints | Purpose |
|---|---|---|
| `stores` | Unique `store_code` (`STORE-001`, `STORE-002`) | Participating retailers |
| `charities` | Unique `charity_code` (`CHARITY-001`, `CHARITY-002`) | Recipient charities + `accepted_categories` |
| `users` | Unique `user_code`, `role IN ('retailer', 'charity', 'admin')` | Demo actors (`USER-RET-001`, `USER-CHR-001`, `USER-ADM-001`) |
| `products` | Unique `product_code`, `default_unit_price >= 0` | Master product catalog |
| `inventory_batches` | Unique `(store_id, product_id, batch_code)`, `stock_quantity >= 0` | Batch stock imported via Excel/CSV (UPSERT target) |
| `sales_records` | Unique `(sale_date, store_id, product_id)`, `units_sold >= 0` | Daily aggregate historical sales (UPSERT target) |
| `forecast_results` | `predicted_surplus_qty >= 0`, `0 <= confidence_score <= 1` | Advisory predictions (`status='pending_review'` initially) |
| `donations` | `quantity_listed = quantity_reserved + quantity_remaining + quantity_collected`, all `>= 0` | Retailer-approved donation listings |
| `donation_requests` | `requested_quantity > 0`, `status IN ('pending','approved','rejected','cancelled','collected')` | Charity claim requests |
| `collection_records` | Unique `donation_request_id`, `collected_quantity > 0` | Completed rescues powering `/api/v1/impact` |

---

## 3. REST API Endpoints

Full request/response JSON schemas live in [`docs/API_CONTRACT.md`](../docs/API_CONTRACT.md).

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/health` | Health check and PostgreSQL connectivity |
| `POST` | `/api/v1/inventory/import` | Upload `.xlsx` or `.csv` inventory & optional `sales_history` (UPSERT) |
| `GET` | `/api/v1/inventory` | List inventory batches (`store_id`, `category`, `expiring_within_days`, `search`) |
| `GET` | `/api/v1/inventory/{product_id}` | Product details and batch breakdown |
| `POST` | `/api/v1/forecasts/run` | Invoke `ForecastProvider` and store `pending_review` predictions |
| `GET` | `/api/v1/forecasts` | Retrieve persisted forecasts (`store_id`, `product_id`, `status`, `min_surplus`) |
| `POST` | `/api/v1/donations` | Retailer approves/publishes a donation listing |
| `GET` | `/api/v1/donations` | Browse/filter donation listings (`store_id`, `category`, `status`, `only_available`, `expiring_before`) |
| `GET` | `/api/v1/matches?donation_id=...` | Invoke `CharityMatcherProvider` for ranked charity recommendations (read-only) |
| `POST` | `/api/v1/donations/{id}/requests` | Charity submits a `pending` request |
| `GET` | `/api/v1/requests` | List requests scoped by retailer store or charity |
| `PATCH` | `/api/v1/requests/{id}/status` | Transaction-safe `approved`, `rejected`, `cancelled`, or `collected` (full/partial) |
| `GET` | `/api/v1/impact` | Rescued food analytics from `collection_records` (`by_category`, `by_store`, `by_charity`) |
| `GET` | `/api/v1/stores` | List participating stores |
| `GET` | `/api/v1/charities` | List partner charities |

---

## 4. Local Setup, Docker PostgreSQL & Startup

### 4.1 Environment Variables
From the repository root (`FoodLoop-AI/`):

```powershell
Copy-Item .env.example .env
```

Key variables (see [`.env.example`](../.env.example); never commit `.env`):
- `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_PORT` (default `5433`)
- `DATABASE_URL` (`postgresql+psycopg://foodloop:foodloop_dev_password@localhost:5433/foodloop_ai`)
- `CORS_ORIGINS` (comma-separated origins, e.g. `http://localhost:3000,http://localhost:5173`)
- `NEAR_EXPIRY_THRESHOLD_DAYS` (default `3`), `MAX_UPLOAD_SIZE_BYTES` (default `10485760`)

### 4.2 Start PostgreSQL with Docker Compose
From the repository root:

```powershell
docker compose up -d
docker compose ps
```

Verify `foodloop-postgres` is `healthy` on host port `5433 -> 5432` (host port `5433` avoids collisions with any local PostgreSQL installation on `5432`).

### 4.3 Virtual Environment & Dependencies
From the repository root:

```powershell
py -3.13 -m venv backend\.venv
.\backend\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt
```

### 4.4 Seed Demo Data & Run Server
From `backend/`:

```powershell
python -m app.database.seed
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

- **Swagger UI:** `http://localhost:8000/docs`
- **Health Check:** `http://localhost:8000/health`

### 4.5 Demo User IDs & Access Scoping (`X-Demo-User-Id`)
- `USER-RET-001` (`retailer`, `STORE-001`) — scoped to `STORE-001` across inventory, forecasts, donations, matches, requests, and impact; can `approved`/`rejected`/`collected` requests for `STORE-001`.
- `USER-CHR-001` (`charity`, `CHARITY-001`) — can browse `/donations`, submit requests for `CHARITY-001`, view own `/matches` and `/impact`, and `cancelled` only its own requests.
- `USER-ADM-001` (`admin`) — unrestricted demo access.

---

## 5. Excel / CSV Inventory Integration

- **Sample Workbook:** [`sample_data/inventory_template.xlsx`](../sample_data/inventory_template.xlsx) (`inventory` sheet + optional `sales_history` sheet).
- **Supported Formats:** `.xlsx` and `.csv` (`.xls` returns `400 UNSUPPORTED_FILE_FORMAT`).
- **Swagger Upload:** Open `http://localhost:8000/docs` -> `POST /api/v1/inventory/import` -> **Try it out** -> upload `inventory_template.xlsx` -> **Execute**.
- **UPSERT & Commitment Rules:**
  - Inventory batches UPSERT on `(store_id, product_id, batch_code)` and reject intra-file duplicates (`DUPLICATE_IN_FILE`).
  - Re-imports attempting to reduce `stock_quantity` below active donation commitments (`SUM(quantity_reserved + quantity_remaining)`) are rejected with `STOCK_BELOW_COMMITTED`.
  - Sales history UPSERTs daily aggregates on `(sale_date, store_id, product_id)` and requires an existing `product_id` (`UNKNOWN_PRODUCT` otherwise).

---

## 6. Donation Lifecycle, Reservations & Impact Methodology

- **Status Recomputation:** `available` (0 reserved, 0 collected, >0 remaining), `partially_claimed` (>0 reserved or collected, >0 remaining), `claimed` (0 remaining, >0 reserved), `completed` (0 remaining, 0 reserved, >0 collected), `cancelled` (explicit retailer cancel).
- **Transaction Safety (`PATCH /api/v1/requests/{id}/status`):** Acquires PostgreSQL `SELECT ... FOR UPDATE` locks in strict `Donation -> DonationRequest -> InventoryBatch` order:
  - `pending -> approved`: validates `expiry_date >= today` and reserves `requested_quantity` from `quantity_remaining`.
  - `approved -> rejected | cancelled`: releases `requested_quantity` back to `quantity_remaining`.
  - `approved -> collected`: validates `expiry_date >= today`, records `collected_quantity` (default `requested_quantity`), returns any uncollected partial difference to `quantity_remaining`, decrements `inventory_batches.stock_quantity` by `collected_quantity`, and inserts one unique `CollectionRecord`.
- **Impact Calculation:** `GET /api/v1/impact` queries **only** `collection_records` (`estimated_value_saved = collected_quantity * donation.unit_price`). Pending, approved-uncollected, rejected, cancelled, and forecast quantities are never counted.

---

## 7. Person 2 ML Integration (`ForecastProvider` & `CharityMatcherProvider`)

Both AI components live behind clean `Protocol` interfaces with pure fixture mocks (`model_version = "mock-fixture-v1"`):
- **Forecasting ([`forecast_provider.py`](app/services/forecast_provider.py)):** Implement `ForecastProvider` (`model_version: str`, `predict(batches: list[ForecastBatchInput]) -> list[ForecastPredictionOutput]`), raise `ForecastProviderError` on failures, and return your adapter from `get_forecast_provider()`.
- **Charity Matching ([`matching_provider.py`](app/services/matching_provider.py)):** Implement `CharityMatcherProvider` (`model_version: str`, `is_mock: bool = False`, `match(request: MatchRequestInput) -> CharityMatchOutput`), raise `MatchingProviderError` on failures, and return your adapter from `get_charity_matcher_provider()`.

---

## 8. Testing & Troubleshooting

### Run SQLite Unit & API Suite
From `backend/`:
```powershell
pytest -v
```

### Run PostgreSQL 16 Integration & Concurrency Suite
With `foodloop-postgres` running and `.env` configured:
```powershell
$env:TEST_USE_ENV_DB="1"
pytest -v
Remove-Item Env:TEST_USE_ENV_DB
```
*(Runs inside isolated schema `pytest_smoke` with `-csearch_path=pytest_smoke` and cleans up afterward without touching `public` or `foodloop_postgres_data`.)*

### Common Errors
- **`UNSUPPORTED_FILE_FORMAT` (`400`):** Convert `.xls` to `.xlsx` or `.csv`.
- **`STOCK_BELOW_COMMITTED` (row error):** Uploaded `stock_quantity` is below units already reserved/listed in active donations.
- **`INSUFFICIENT_QUANTITY` / `INVALID_STATUS_TRANSITION` (`409`):** Concurrent request claimed remaining units or invalid/duplicate transition attempted.
- **`EXPIRED_DONATION` (`409`):** Donation `expiry_date` is before today during approval or collection.
- **Port `5432` conflict on Windows:** `.env.example` and `docker-compose.yml` default to host port `5433` to avoid conflicting with local Windows PostgreSQL services.
