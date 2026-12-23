# FoodLoop AI

**FoodLoop AI** is an AI-powered food waste prevention and surplus food redistribution platform that connects food retailers with local charities through inventory tracking, demand forecasting, surplus donation workflows, and verified impact analytics.

> **Hackathon MVP Notice:** Demo access control uses seeded store, charity, and user identifiers (`STORE-001`, `CHARITY-001`, `USER-RET-001`, `USER-CHR-001`) via optional `X-Demo-User-Id` headers rather than production authentication. Inventory and sales data are ingested from uploaded `.xlsx` / `.csv` files rather than live supermarket POS/ERP integrations.

---

## End-to-End Platform Workflow

1. **Inventory & Sales Upload:** Retailers upload `.xlsx` or `.csv` inventory batches (and optional daily `sales_history`) via `/retailer/upload` (`POST /api/v1/inventory/import`).
2. **Validation & Storage:** The FastAPI backend validates schemas row-by-row, enforces commitment checks, and UPSERTs records into PostgreSQL 16.
3. **Demand & Surplus Forecasting:** Retailers trigger advisory demand forecasts (`POST /api/v1/forecasts/run`) powered by the forecasting integration (`RealForecastProvider`) with FIFO batch demand allocation.
4. **Human-in-the-Loop Donation Approval:** Forecasts never auto-create donations. Retailers explicitly review surplus recommendations and publish approved donation listings (`POST /api/v1/donations`).
5. **Charity Matching & Discovery:** Charities browse available listings on `/charity`, and retailers view ranked charity compatibility recommendations (`GET /api/v1/matches?donation_id=...`).
6. **Transaction-Safe Requests & Collections:** Charities submit pickup requests (`POST /api/v1/donations/{id}/requests`). Retailers approve, reject, or record full/partial collections (`PATCH /api/v1/requests/{id}/status`) using PostgreSQL row locks (`SELECT ... FOR UPDATE`) and strict quantity balance constraints.
7. **Verified Impact Analytics:** Completed `collection_records` power `GET /api/v1/impact` (units rescued, completed collections, and estimated monetary value saved).

---

## Repository Structure

```text
FoodLoop-AI/
├── backend/                  # FastAPI API, SQLAlchemy 2.x models, services, and pytest suite
│   ├── app/
│   │   ├── api/routes/       # /health and /api/v1/* REST endpoints
│   │   ├── core/             # Pydantic settings and DomainError handling
│   │   ├── database/         # PostgreSQL connection, Base models, and demo seeder
│   │   ├── models/           # 10 SQLAlchemy entities with CHECK/UNIQUE constraints
│   │   ├── schemas/          # Pydantic v2 DTOs
│   │   ├── services/         # Import, inventory, forecasting, matching, donations, impact
│   │   └── utils/            # .xlsx / .csv parser & row-level validation
│   ├── tests/                # SQLite & PostgreSQL integration + concurrency tests
│   ├── requirements.txt
│   └── README.md
├── frontend/                 # Next.js 15 + React 19 + Tailwind CSS + Recharts app
│   ├── app/
│   │   ├── retailer/         # Retailer console (/retailer/*)
│   │   └── charity/          # Charity marketplace, requests & profile (/charity/*)
│   ├── components/           # Retailer, charity, donation, and shadcn/ui components
│   └── README.md
├── ml/                       # Synthetic data generator, RF training script & demand_model.pkl
│   ├── data/                 # synthetic_sales.csv (180 days, 1,440 daily records)
│   ├── models/               # Serialized demand_model.pkl
│   ├── generate_sales_data.py
│   ├── train_forecast_model.py
│   └── README.md
├── sample_data/              # Downloadable sample workbook (inventory_template.xlsx)
├── docs/
│   └── API_CONTRACT.md       # Versioned v1 REST contract & DB schema specification
├── Dockerfile                # Root-level FastAPI + ML production image for Railway
├── docker-compose.yml        # Local PostgreSQL 16 service (host port 5433 -> 5432)
└── .env.example              # Backend environment variable template
```

---

## Tech Stack

- **Backend:** Python 3.13, FastAPI, SQLAlchemy 2.x, Pydantic v2, PostgreSQL 16 (`psycopg[binary]`), Pandas, OpenPyXL, Pytest
- **Machine Learning:** scikit-learn (`Pipeline`, `OneHotEncoder`, `RandomForestRegressor`), joblib, NumPy
- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, Radix UI, Recharts, Vitest
- **Infrastructure:** Docker / Docker Compose (local Postgres), Railway (FastAPI backend container)

---

## Quick Start (Local Development)

### 1. Configure Environment Variables

From the repository root:

```powershell
Copy-Item .env.example .env
```

Configure the frontend environment file inside `frontend/`:

```powershell
Copy-Item frontend\.env.example frontend\.env.local
```

Key backend variables (`.env`):
- `DATABASE_URL` — Defaults to `postgresql+psycopg://foodloop:foodloop_dev_password@localhost:5433/foodloop_ai`
- `CORS_ORIGINS` — Comma-separated frontend origins (e.g., `http://localhost:3000,http://localhost:5173`)
- `FOODLOOP_ML_DEMO` — Set to `1` to enable `ml/models/demand_model.pkl` for supported demo SKUs (otherwise falls back to `historical-baseline-v1`)

### 2. Start PostgreSQL 16 with Docker Compose

From the repository root:

```powershell
docker compose up -d
docker compose ps
```

PostgreSQL is exposed on host port `5433` (`5433 -> 5432`) to avoid conflicts with local PostgreSQL installations on port `5432`.

### 3. Run the FastAPI Backend

```powershell
py -3.13 -m venv backend\.venv
.\backend\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt

cd backend
python -m app.database.seed
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

- **Swagger UI:** `http://localhost:8000/docs`
- **Health Check:** `http://localhost:8000/health`

### 4. Run the Next.js Frontend

In a second terminal from `frontend/`:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000` (redirects to `/retailer`) or `http://localhost:3000/charity`.

---

## Application Routes & API Overview

### Frontend Routes

| Area | Route | Purpose |
|---|---|---|
| Entry | `/` | Redirects to `/retailer` |
| Retailer | `/retailer` | Surplus hub, batch expiry snapshot & store readiness |
| Retailer | `/retailer/inventory` | Inventory table & shelf-life urgency filtering |
| Retailer | `/retailer/upload` | `.xlsx` / `.csv` workbook uploader & row-level error report |
| Retailer | `/retailer/forecasts` | Demand vs. stock chart & surplus recommendations |
| Retailer | `/retailer/donations` | Donation listing creation & charity request approvals |
| Charity | `/charity` | Available surplus donation marketplace (`/donations` redirects here) |
| Charity | `/charity/donations/[id]` | Donation details & pickup request submission |
| Charity | `/charity/requests` | Request status tracking & cancellation |
| Charity | `/charity/profile` | Partner profile & category preferences |

### Core Backend Endpoints (`/api/v1`)

Full request/response contracts are documented in [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md) and [`backend/README.md`](backend/README.md).

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/health` | Service and PostgreSQL health check |
| `POST` | `/api/v1/inventory/import` | Upload `.xlsx` or `.csv` inventory & optional `sales_history` (UPSERT) |
| `GET` | `/api/v1/inventory` | List inventory batches with store, category, expiry, and search filters |
| `GET` | `/api/v1/inventory/{product_id}` | Product details and batch breakdown |
| `POST` | `/api/v1/forecasts/run` | Run demand forecasts and store `pending_review` surplus results |
| `GET` | `/api/v1/forecasts` | Retrieve persisted surplus forecasts |
| `POST` | `/api/v1/donations` | Publish retailer-approved donation listing |
| `GET` | `/api/v1/donations` | Browse and filter donation listings |
| `GET` | `/api/v1/matches?donation_id=...` | Ranked charity compatibility recommendations |
| `POST` | `/api/v1/donations/{id}/requests` | Submit charity pickup request |
| `GET` | `/api/v1/requests` | Retrieve retailer or charity requests |
| `PATCH` | `/api/v1/requests/{id}/status` | Transaction-safe `approved`, `rejected`, `cancelled`, or `collected` updates |
| `GET` | `/api/v1/impact` | Completed rescue & estimated value analytics (`collection_records` only) |
| `GET` | `/api/v1/stores`, `/api/v1/charities` | Store and charity directory endpoints |

---

## Excel / CSV Inventory Integration

A ready-to-use workbook is provided at [`sample_data/inventory_template.xlsx`](sample_data/inventory_template.xlsx):
- **`inventory` sheet (required columns):** `store_id`, `product_id`, `product_name`, `category`, `batch_id`, `stock_quantity`, `expiry_date`, `unit_price`.
- **`sales_history` sheet (optional):** `date`, `store_id`, `product_id`, `units_sold`.
- Inventory batches UPSERT on `(store_id, product_id, batch_id)`, reject intra-file duplicates (`DUPLICATE_IN_FILE`), and prevent reducing `stock_quantity` below active donation commitments (`STOCK_BELOW_COMMITTED`).

---

## Machine Learning & Guardrails

- **Demand Model (`ml/models/demand_model.pkl`):** `Pipeline(OneHotEncoder + RandomForestRegressor)` trained chronologically on an 80/20 split of [`ml/data/synthetic_sales.csv`](ml/data/synthetic_sales.csv) (`1,440` synthetic daily rows across `8` store–product pairs; `1,152` train / `288` test):
  - **Held-out test performance:** `MAE = 1.656`, `RMSE = 2.071`, `R² = 0.738`, `MAPE = 18.28%` vs. 14-day rolling average baseline (`MAE = 2.290`, `R² = 0.512`) — a **27.7% MAE reduction**.
  - **Disclosure & fallback:** Training data is synthetic and scoped to the 8 demo SKUs; unseen SKUs automatically fall back to `historical-baseline-v1` (or `insufficient-data-v1`).
- **Platform Guardrails:**
  - Forecasting outputs never auto-create donations.
  - Expiry dates and ML predictions never imply or certify food safety.

---

## Testing

### Backend (from `backend/`)

```powershell
# SQLite unit & API suite
pytest -v

# PostgreSQL 16 integration & concurrency suite (requires running Postgres)
$env:TEST_USE_ENV_DB="1"
pytest -v
Remove-Item Env:TEST_USE_ENV_DB
```

### Frontend (from `frontend/`)

```powershell
npx tsc --noEmit
npm test -- --run
npm run build
```

---

## Deployment Notes (Backend on Railway)

- Use repository root `/` as the Railway **Root Directory** with [`Dockerfile`](Dockerfile) so `backend/`, `ml/` (`demand_model.pkl`), and `sample_data/` are packaged together.
- The container binds to `0.0.0.0:$PORT`, exposes `/health`, and automatically normalizes `postgres://` / `postgresql://` `DATABASE_URL` strings for SQLAlchemy + `psycopg`.
- Set `CORS_ORIGINS` to your deployed frontend origin(s), `FOODLOOP_ML_DEMO=1` if using the demo ML model, and run `python -m app.database.seed` once if demo stores/charities/users are needed in an empty database.
