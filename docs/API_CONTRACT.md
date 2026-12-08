# FoodLoop AI — API Contract & Integration Specification

**Version:** `v1`  
**Base URL:** `http://localhost:8000/api/v1`  
**Owner:** Person 1 (Backend, PostgreSQL & Inventory Integration)  
**Consumers:** Person 2 (ML Forecasting & Matching), Person 3 (Retailer Frontend), Person 4 (Charity Frontend)

---

## 1. Overview, Conventions & Guardrails

### 1.1 Demo Access Control Notice
> **Hackathon MVP Notice:** This API uses lightweight, demo-level access control based on seeded demo `store_id`, `charity_id`, and `user_id` identifiers passed in request payloads, query parameters, or optional demo headers (`X-Demo-User-Id`, `X-Demo-Role`). **This is strictly for hackathon demonstration and is NOT production authentication or security.**

### 1.2 Platform Guardrails
1. **Excel/CSV MVP Data Source:** Inventory and historical sales enter the system via uploaded `.xlsx` or `.csv` files (`.xls` is deferred for the MVP). No live external supermarket ERP/POS integrations exist.
2. **Human-in-the-Loop Donations:** Forecasting results are advisory predictions only. The system **never** automatically creates donation commitments from an unapproved forecast; a retailer must explicitly call `POST /api/v1/donations`.
3. **No Food-Safety Inference:** Expiry dates and forecast outputs track surplus risk and inventory timelines only. They **never** imply or certify food safety.

### 1.3 Request & Response Formats
- **JSON endpoints:** `Content-Type: application/json`, UTF-8 encoded, ISO-8601 dates (`YYYY-MM-DD`) and UTC timestamps (`YYYY-MM-DDTHH:MM:SSZ`).
- **File upload endpoint:** `Content-Type: multipart/form-data`.
- **Standard error format:**
```json
{
  "detail": "Human-readable error summary",
  "error_code": "INSUFFICIENT_QUANTITY",
  "errors": []
}
```
- **Common HTTP status codes:**
  - `200 OK` — Successful read, update, or import summary response.
  - `201 Created` — Resource created (`POST /donations`, `POST /donations/{id}/requests`).
  - `400 Bad Request` — Unsupported file type, malformed file, or missing required columns.
  - `404 Not Found` — Referenced `store_id`, `product_id`, `donation_id`, `request_id`, or `charity_id` not found.
  - `409 Conflict` — Quantity over-allocation, invalid status transition, or concurrent update conflict.
  - `422 Unprocessable Entity` — Pydantic schema validation failure.

---

## 2. Database Entities & Design Summary

All entities are stored in PostgreSQL and managed via SQLAlchemy 2.x.

| Table | Primary Key | Key Columns & Constraints | Purpose |
|---|---|---|---|
| `users` | `id` (int) | `user_code` (unique str), `email` (unique), `full_name`, `role` (`retailer` \| `charity` \| `admin`), `store_id` (FK nullable), `charity_id` (FK nullable), `created_at` | Lightweight demo actors |
| `stores` | `id` (int) | `store_code` (unique str, e.g. `STORE-001`), `name`, `location`, `contact_email`, `created_at` | Retailer locations |
| `charities` | `id` (int) | `charity_code` (unique str, e.g. `CHARITY-001`), `name`, `location`, `accepted_categories` (JSON/text), `contact_email`, `created_at` | Partner charities |
| `products` | `id` (int) | `product_code` (unique str, e.g. `PROD-101`), `product_name`, `category`, `default_unit_price` (Numeric 10,2), `created_at`, `updated_at` | Master product catalog |
| `inventory_batches` | `id` (int) | `store_id` (FK), `product_id` (FK), `batch_code` (str), `stock_quantity` (int >= 0), `expiry_date` (date), `unit_price` (Numeric 10,2 >= 0), `status` (`active` \| `near_expiry` \| `donated` \| `expired`), `created_at`, `updated_at`<br>**Unique:** `(store_id, product_id, batch_code)` | Batch-level stock imported from Excel/CSV (UPSERT target) |
| `sales_records` | `id` (int) | `sale_date` (date), `store_id` (FK), `product_id` (FK), `units_sold` (int >= 0), `created_at`, `updated_at`<br>**Unique:** `(sale_date, store_id, product_id)` | Daily aggregate historical sales per store, product, and date (UPSERT target) |
| `forecast_results` | `id` (int) | `store_id` (FK), `product_id` (FK), `batch_id` (FK nullable), `predicted_surplus_qty` (int >= 0), `confidence_score` (float 0..1), `forecast_horizon_days` (int), `model_version` (str), `status` (`pending_review` \| `approved` \| `dismissed`), `generated_at` | Surplus predictions from Person 2 |
| `donations` | `id` (int) | `store_id` (FK), `product_id` (FK), `batch_id` (FK nullable), `forecast_id` (FK nullable), `approved_by_user_code` (str nullable), `quantity_listed` (int > 0), `quantity_reserved` (int >= 0), `quantity_remaining` (int >= 0), `quantity_collected` (int >= 0), `unit_price` (Numeric 10,2), `expiry_date` (date), `pickup_window` (str nullable), `status` (`available` \| `partially_claimed` \| `claimed` \| `completed` \| `cancelled`), `created_at`, `updated_at` | Retailer-approved food donation listings |
| `donation_requests` | `id` (int) | `donation_id` (FK), `charity_id` (FK), `requested_quantity` (int > 0), `match_score` (float nullable), `notes` (text nullable), `status` (`pending` \| `approved` \| `rejected` \| `cancelled` \| `collected`), `created_at`, `updated_at` | Charity claim requests |
| `collection_records` | `id` (int) | `donation_id` (FK), `donation_request_id` (unique FK), `charity_id` (FK), `collected_quantity` (int > 0), `estimated_value_saved` (Numeric 12,2), `collected_at` (datetime), `notes` (text nullable) | Completed pickups powering `/impact` |

### 2.1 Donation Quantity Invariants & Database Constraints
For every row in `donations`, PostgreSQL `CHECK` constraints (plus application-level checks) enforce:
```text
quantity_listed > 0
quantity_reserved >= 0
quantity_remaining >= 0
quantity_collected >= 0
quantity_listed = quantity_reserved + quantity_remaining + quantity_collected
```
Additional integrity rules:
- `quantity_listed` **cannot** be reduced below `quantity_reserved + quantity_collected` (any attempt returns `409 Conflict`).
- `collection_records.donation_request_id` has a `UNIQUE` constraint so a single request can never produce duplicate collection records.
- `inventory_batches.stock_quantity >= 0`, `inventory_batches.unit_price >= 0`, `sales_records.units_sold >= 0`, and `donation_requests.requested_quantity > 0` are also enforced via database `CHECK` constraints.

### 2.2 Seeded Demo IDs (Available After Running Seed Script)
- **Stores:** `STORE-001` (FreshMart Central), `STORE-002` (GreenGrocer North)
- **Charities:** `CHARITY-001` (City Harvest Kitchen), `CHARITY-002` (Neighborhood Food Bridge)
- **Users:** `USER-RET-001` (role `retailer`, `STORE-001`), `USER-CHR-001` (role `charity`, `CHARITY-001`)

---

## 3. Excel & CSV Inventory Integration Specification

### 3.1 Supported Formats
- **Supported:** `.xlsx` (Excel workbook) and `.csv` (UTF-8 / UTF-8-SIG).
- **Deferred for MVP:** `.xls` files return `400 Bad Request` (`error_code: "UNSUPPORTED_FILE_FORMAT"`) advising conversion to `.xlsx` or `.csv`.

### 3.2 Inventory Columns (Required)
Column headers are matched case-insensitively with leading/trailing whitespace trimmed.

| Column | Type | Constraints | Example |
|---|---|---|---|
| `store_id` | string | Non-empty; auto-creates demo store stub if unknown or matches existing `store_code` | `STORE-001` |
| `product_id` | string | Non-empty (`product_code`) | `PROD-101` |
| `product_name` | string | Non-empty | `Greek Yogurt 500g` |
| `category` | string | Non-empty | `Dairy` |
| `batch_id` | string | Non-empty (`batch_code`) | `BATCH-2026-01` |
| `stock_quantity` | integer | Integer `>= 0` | `45` |
| `expiry_date` | date | Valid date (`YYYY-MM-DD`, `DD/MM/YYYY`, or Excel date serial) | `2026-12-12` |
| `unit_price` | number | Decimal `>= 0` | `3.50` |

### 3.3 Historical Sales Columns (Optional)
Each row represents the **daily aggregate units sold** for a given `(date, store_id, product_id)`. Supported either as:
1. A second sheet named `sales_history` inside the `.xlsx` workbook, **or**
2. A separate `.csv` / `.xlsx` upload with query parameter `import_type=sales`.

| Column | Type | Constraints | Example |
|---|---|---|---|
| `date` | date | Valid date | `2026-12-01` |
| `store_id` | string | Non-empty | `STORE-001` |
| `product_id` | string | Non-empty | `PROD-101` |
| `units_sold` | integer | Daily aggregate integer `>= 0` | `18` |

### 3.4 Duplicate & UPSERT Rules
- **Inventory Batches (`store_id + product_id + batch_id`):**
  - **Within the same uploaded file:** If the same `(store_id, product_id, batch_id)` appears more than once in the same upload, the duplicate row(s) are **rejected** with a row-level `DUPLICATE_IN_FILE` error so ambiguous quantities in a single upload are never silently overwritten.
  - **Against existing database records (UPSERT):** If `(store_id, product_id, batch_id)` already exists in PostgreSQL, the backend **updates** `stock_quantity`, `expiry_date`, and `unit_price` (and product metadata if changed) rather than inserting a duplicate row, and counts the row under `updated_rows`.
  - **Interaction with Active Donation Commitments:** `inventory_batches.stock_quantity` is the physical on-hand stock. If an existing batch already has active donation commitments (`committed = SUM(quantity_reserved + quantity_remaining)` across `available`, `partially_claimed`, and `claimed` donations for that batch), a re-import attempting to set `stock_quantity < committed` is **rejected** with row-level `STOCK_BELOW_COMMITTED` so reserved or listed charity stock cannot be silently invalidated.
- **Sales History (`date + store_id + product_id` — daily aggregate):**
  - **Within the same uploaded file:** Duplicate `(date, store_id, product_id)` rows in the same upload are **rejected** with a row-level `DUPLICATE_IN_FILE` error (multiple rows for the same store/product/date inside one file are treated as ambiguous rather than summed automatically).
  - **Against existing database records (UPSERT):** If `(sale_date, store_id, product_id)` already exists in PostgreSQL, the backend **updates** `units_sold` with the newly uploaded daily aggregate instead of creating a duplicate record, and counts the row under `updated_rows`.
  - **Product lookup:** Each sales row must match an existing `product_id` (either already in `products` or imported in the same workbook's `inventory` sheet); otherwise the row is rejected with `UNKNOWN_PRODUCT`.

---

## 4. REST API Endpoints

### 4.1 Health Check
- **`GET /health`** (root path, outside `/api/v1`)
  - **Response (`200 OK`):**
  ```json
  { "status": "ok", "database": "connected" }
  ```

---

### 4.2 Inventory Import
- **`POST /api/v1/inventory/import`**
- **Content-Type:** `multipart/form-data`
- **Form / Query Parameters:**
  - `file` (required file): `.xlsx` or `.csv`
  - `import_type` (optional query param, default `"auto"`): `"auto"` | `"inventory"` | `"sales"`
    - `"auto"`: imports primary inventory sheet/CSV, and if an `.xlsx` file also contains a `sales_history` sheet, imports that too.
- **Response (`200 OK`):**
  - Top-level counts aggregate across all imported sheets in the upload; `inventory_summary` and `sales_summary` provide per-sheet breakdowns (`imported_rows` = newly inserted rows, `updated_rows` = existing rows updated via UPSERT, `skipped_duplicates` = intra-file duplicate rows rejected, `rejected_rows` = total rejected rows including `skipped_duplicates` and validation errors, so `imported_rows + updated_rows + rejected_rows == total_rows`).
```json
{
  "filename": "inventory_template.xlsx",
  "import_type": "auto",
  "total_rows": 22,
  "imported_rows": 18,
  "updated_rows": 2,
  "rejected_rows": 2,
  "skipped_duplicates": 1,
  "inventory_summary": {
    "total_rows": 12,
    "imported_rows": 8,
    "updated_rows": 2,
    "rejected_rows": 2,
    "skipped_duplicates": 1
  },
  "sales_summary": {
    "total_rows": 10,
    "imported_rows": 10,
    "updated_rows": 0,
    "rejected_rows": 0,
    "skipped_duplicates": 0
  },
  "errors": [
    {
      "sheet": "inventory",
      "row_number": 5,
      "field": "stock_quantity",
      "error_code": "INVALID_VALUE",
      "message": "stock_quantity must be a non-negative integer",
      "raw_value": "-4"
    },
    {
      "sheet": "inventory",
      "row_number": 9,
      "field": "batch_id",
      "error_code": "DUPLICATE_IN_FILE",
      "message": "Duplicate batch identity (STORE-001, PROD-101, BATCH-2026-01) in upload",
      "raw_value": "BATCH-2026-01"
    }
  ]
}
```
- **Error (`400 Bad Request`):** Returned if file extension is unsupported (`.xls`, `.txt`, etc.), file is empty/corrupt, file exceeds the upload size limit (`413` or `400`), or required columns are missing (`missing_columns` listed in `errors`).

---

### 4.3 List Inventory
- **`GET /api/v1/inventory`**
- **Store Scoping (Demo Access Control):**
  - If `X-Demo-User-Id` header references a `retailer` demo user (e.g., `USER-RET-001`), queries are strictly scoped to that retailer's `store_id`; requesting a different `store_id` returns `403 Forbidden` (`DEMO_ACCESS_DENIED`).
- **Query Parameters (all optional):**
  - `store_id` (string, e.g., `STORE-001`)
  - `category` (string, e.g., `Dairy`)
  - `expiring_within_days` (integer >= 0, e.g., `3` — matches batches expiring between today and `today + expiring_within_days`)
  - `search` (string, case-insensitive match on `product_id` or `product_name`)
  - `limit` (integer, default `50`, max `200`)
  - `offset` (integer, default `0`)
- **Response (`200 OK`):**
```json
{
  "total": 2,
  "items": [
    {
      "id": 1,
      "store_id": "STORE-001",
      "store_name": "FreshMart Central",
      "product_id": "PROD-101",
      "product_name": "Greek Yogurt 500g",
      "category": "Dairy",
      "batch_id": "BATCH-2026-01",
      "stock_quantity": 45,
      "expiry_date": "2026-12-10",
      "days_until_expiry": 3,
      "unit_price": 3.5,
      "status": "near_expiry",
      "updated_at": "2026-12-07T02:50:00Z"
    }
  ]
}
```

---

### 4.4 Retrieve Product Details
- **`GET /api/v1/inventory/{product_id}`**
- **Path Parameter:** `product_id` (the business `product_code`, e.g., `PROD-101`)
- **Query Parameter (optional):** `store_id` (filter batches to a specific store; also respects `X-Demo-User-Id` retailer store scoping)
- **Response (`200 OK`):**
```json
{
  "product_id": "PROD-101",
  "product_name": "Greek Yogurt 500g",
  "category": "Dairy",
  "default_unit_price": 3.5,
  "total_stock_quantity": 65,
  "batches": [
    {
      "id": 1,
      "store_id": "STORE-001",
      "batch_id": "BATCH-2026-01",
      "stock_quantity": 45,
      "expiry_date": "2026-12-10",
      "days_until_expiry": 3,
      "unit_price": 3.5,
      "status": "near_expiry"
    }
  ]
}
```
- **Error (`404 Not Found`):** If `product_id` does not exist (or has zero batches in the scoped `store_id` when store scoping is active).
- **Error (`403 Forbidden`):** If a `retailer` demo user attempts to query a different `store_id`.

---

### 4.5 Run Surplus Forecast (Person 2 Integration Endpoint)
- **`POST /api/v1/forecasts/run`**
- **Purpose:** Retrieves active/near-expiry inventory batches and chronological sales history from PostgreSQL, passes them to Person 2's `ForecastProvider` (or the fixture-based `MockForecastProvider` until Person 2's module is connected), validates outputs, and persists `ForecastResult` records with `status="pending_review"`. **Never auto-creates donations or modifies inventory quantities.**
- **Headers (optional):** `X-Demo-User-Id` (retailer scoping; `403 DEMO_ACCESS_DENIED` on cross-store access)
- **Request Body (optional JSON; defaults to all matching active batches):**
```json
{
  "store_id": "STORE-001",
  "horizon_days": 3,
  "product_ids": ["PROD-101"]
}
```
- **Response (`200 OK`):**
```json
{
  "model_version": "mock-fixture-v1",
  "generated_count": 1,
  "note": "Forecasts are advisory surplus predictions only and do not create donations or assess food safety.",
  "forecasts": [
    {
      "id": 10,
      "store_id": "STORE-001",
      "product_id": "PROD-101",
      "product_name": "Greek Yogurt 500g",
      "batch_id": "BATCH-2026-101A",
      "stock_quantity": 45,
      "expiry_date": "2026-12-09",
      "predicted_surplus_qty": 18,
      "confidence_score": 0.82,
      "forecast_horizon_days": 3,
      "model_version": "mock-fixture-v1",
      "status": "pending_review",
      "generated_at": "2026-12-07T02:55:00Z"
    }
  ]
}
```
- **Error Responses:**
  - `404 STORE_NOT_FOUND` — if `store_id` does not exist.
  - `502 FORECAST_PROVIDER_ERROR` — if `ForecastProvider.predict(...)` raises an error.
  - `502 INVALID_FORECAST_OUTPUT` — if provider returns out-of-range quantities (`predicted_surplus_qty > stock_quantity` or `< 0`), invalid `confidence_score`, unknown/duplicate batch keys, or missing predictions.

---

### 4.6 Retrieve Forecast Results
- **`GET /api/v1/forecasts`**
- **Headers (optional):** `X-Demo-User-Id` (retailer store scoping)
- **Query Parameters (all optional):**
  - `store_id` (string)
  - `product_id` (string)
  - `status` (`pending_review` | `approved` | `dismissed`)
  - `min_surplus` (integer >= 0)
  - `limit` (integer, default `50`, max `200`)
  - `offset` (integer, default `0`)
- **Response (`200 OK`):**
```json
{
  "total": 1,
  "items": [
    {
      "id": 10,
      "store_id": "STORE-001",
      "product_id": "PROD-101",
      "product_name": "Greek Yogurt 500g",
      "batch_id": "BATCH-2026-101A",
      "stock_quantity": 45,
      "expiry_date": "2026-12-09",
      "predicted_surplus_qty": 18,
      "confidence_score": 0.82,
      "forecast_horizon_days": 3,
      "model_version": "mock-fixture-v1",
      "status": "pending_review",
      "generated_at": "2026-12-07T02:55:00Z"
    }
  ]
}
```

---

### 4.7 Create Donation Listing (Retailer Approval)
- **`POST /api/v1/donations`**
- **Purpose:** Retailer explicitly approves and publishes a donation listing (optionally linked to a `forecast_id`, which marks that forecast `approved`).
- **Headers (optional):** `X-Demo-User-Id` — if provided, must be a `retailer` assigned to `store_id` (or `admin`); charities and cross-store retailers receive `403 DEMO_ACCESS_DENIED`.
- **Request Body:**
```json
{
  "store_id": "STORE-001",
  "product_id": "PROD-101",
  "batch_id": "BATCH-2026-01",
  "forecast_id": 10,
  "quantity_listed": 15,
  "pickup_window": "2026-12-08 09:00-17:00",
  "approved_by_user_id": "USER-RET-001"
}
```
- **Validation & Transaction Rules (Single Source of Truth for Available Inventory):**
  - `quantity_listed` must be `> 0`, and `pickup_window` must be non-empty.
  - Inside a database transaction (`SELECT ... FOR UPDATE` on the target `inventory_batches` row):
    - If `batch_id` is supplied, validates that `(store_id, product_id, batch_id)` exists (`404 BATCH_NOT_FOUND`), `unit_price` and `expiry_date` default from the batch, and `expiry_date >= today` (`409 EXPIRED_BATCH`).
    - Computes `committed = SUM(quantity_reserved + quantity_remaining)` across active (`available`, `partially_claimed`, `claimed`) donations for that batch, and requires `quantity_listed <= (batch.stock_quantity - committed)` (else `409 INSUFFICIENT_INVENTORY`). When requests are collected, `batch.stock_quantity` is decremented by `collected_quantity` so collected food can never be listed again.
    - If `batch_id` is omitted, `expiry_date` (`YYYY-MM-DD`, `>= today`) is required in the request body and `unit_price` defaults to `product.default_unit_price` if omitted.
    - Initializes `quantity_remaining = quantity_listed`, `quantity_reserved = 0`, `quantity_collected = 0`, `status = "available"`.
    - If `forecast_id` is provided, locks and verifies the forecast exists, matches `(store_id, product_id)` (and `batch_id` if present), and is not already `approved` (else `409 DUPLICATE_DONATION`), then marks it `"approved"`.
- **Response (`201 Created`):**
```json
{
  "id": 4,
  "store_id": "STORE-001",
  "store_name": "FreshMart Central",
  "product_id": "PROD-101",
  "product_name": "Greek Yogurt 500g",
  "category": "Dairy",
  "batch_id": "BATCH-2026-01",
  "forecast_id": 10,
  "quantity_listed": 15,
  "quantity_reserved": 0,
  "quantity_remaining": 15,
  "quantity_collected": 0,
  "unit_price": 3.5,
  "expiry_date": "2026-12-10",
  "pickup_window": "2026-12-08 09:00-17:00",
  "status": "available",
  "created_at": "2026-12-07T03:00:00Z"
}
```

---

### 4.8 View Available Donations (Charity Marketplace)
- **`GET /api/v1/donations`**
- **Purpose:** Retrieve and filter donation listings (separate from AI charity matching, which is exposed at `GET /api/v1/matches`).
- **Headers (optional):** `X-Demo-User-Id` — if a `retailer` user is passed, listings are scoped to their store (`403 DEMO_ACCESS_DENIED` on mismatched `store_id`); charities and admins can browse across all stores.
- **Query Parameters (all optional):**
  - `store_id` (string)
  - `category` (string)
  - `status` (`available` | `partially_claimed` | `claimed` | `completed` | `cancelled`)
  - `only_available` (boolean, default `true` — returns listings where `quantity_remaining > 0` and status in `["available", "partially_claimed"]`)
  - `expiring_before` (date `YYYY-MM-DD`)
  - `limit` (integer, default `50`, max `200`)
  - `offset` (integer, default `0`)
- **Response (`200 OK`):**
```json
{
  "total": 1,
  "items": [
    {
      "id": 4,
      "store_id": "STORE-001",
      "store_name": "FreshMart Central",
      "store_location": "Downtown District",
      "product_id": "PROD-101",
      "product_name": "Greek Yogurt 500g",
      "category": "Dairy",
      "batch_id": "BATCH-2026-01",
      "quantity_listed": 15,
      "quantity_reserved": 5,
      "quantity_remaining": 10,
      "quantity_collected": 0,
      "unit_price": 3.5,
      "expiry_date": "2026-12-10",
      "pickup_window": "2026-12-08 09:00-17:00",
      "status": "partially_claimed",
      "created_at": "2026-12-07T03:00:00Z"
    }
  ]
}
```

---

### 4.8b Retrieve Charity Matching Recommendations (Person 2 Integration Endpoint)
- **`GET /api/v1/matches`**
- **Purpose:** Calls `CharityMatcherProvider` to return ranked charity recommendations for a specific donation listing. **Advisory only — never creates `DonationRequest` rows, never reserves stock, and never modifies inventory.**
- **Headers (optional):** `X-Demo-User-Id`
  - `retailer`: must own the donation's store (`403 DEMO_ACCESS_DENIED` otherwise).
  - `charity`: returns recommendations scoped to that charity's `charity_id`.
- **Query Parameters:**
  - `donation_id` (required integer `> 0` — target donation listing ID)
  - `limit` (optional integer, default `20`, max `100`)
- **Response (`200 OK`):**
```json
{
  "donation_id": 4,
  "model_version": "mock-fixture-v1",
  "is_mock": true,
  "note": "Recommendations are advisory only and do not reserve stock or create donation requests.",
  "matches": [
    {
      "charity_id": "CHARITY-001",
      "charity_name": "City Harvest Kitchen",
      "location": "Downtown District",
      "accepted_categories": ["Dairy", "Produce", "Bakery", "Prepared Meals"],
      "match_score": 0.9,
      "match_reasons": ["Static mock fixture recommendation for CHARITY-001"]
    }
  ]
}
```
- **Error Responses:**
  - `403 DEMO_ACCESS_DENIED` — retailer queries another store's donation.
  - `404 DONATION_NOT_FOUND` — `donation_id` does not exist.
  - `409 DONATION_NOT_AVAILABLE` — donation is `claimed`, `completed`, or `cancelled`.
  - `502 MATCHING_PROVIDER_ERROR` / `INVALID_MATCH_OUTPUT` — provider failure or invalid recommendation schema/bounds.

---

### 4.9 Submit Charity Donation Request
- **`POST /api/v1/donations/{id}/requests`**
- **Path Parameter:** `id` (integer `donation.id`)
- **Request Body:**
```json
{
  "charity_id": "CHARITY-001",
  "requested_quantity": 5,
  "notes": "Can pick up tomorrow morning with refrigerated van."
}
```
- **Validation Rules:**
  - **Headers (optional):** `X-Demo-User-Id` — if provided, must be a `charity` assigned to `charity_id` (or `admin`); retailers and mismatched charities receive `403 DEMO_ACCESS_DENIED`.
  - Donation must exist and be in `available` or `partially_claimed` status (`409 Conflict` otherwise).
  - `requested_quantity` must be `> 0` and `<= donation.quantity_remaining` (`409 Conflict` if exceeds remaining quantity).
  - Prevents duplicate active (`pending` or `approved`) requests from the same `charity_id` for the same `donation_id` (`409 DUPLICATE_ACTIVE_REQUEST`).
  - Creates request in `pending` status (does **not** reserve stock until approved). `match_score` remains `null` unless populated separately.
- **Response (`201 Created`):**
```json
{
  "id": 12,
  "donation_id": 4,
  "charity_id": "CHARITY-001",
  "charity_name": "City Harvest Kitchen",
  "requested_quantity": 5,
  "match_score": 0.91,
  "notes": "Can pick up tomorrow morning with refrigerated van.",
  "status": "pending",
  "created_at": "2026-12-07T03:05:00Z"
}
```

---

### 4.10 Update Request Status (Reserve, Release, or Collect)
- **`PATCH /api/v1/requests/{id}/status`**
- **Path Parameter:** `id` (integer `donation_request.id`)
- **Request Body:**
```json
{
  "status": "approved",
  "collected_quantity": null,
  "notes": "Confirmed for 10:00 pickup."
}
```
- **Allowed Status Transitions & Transactional Concurrency Rules:**
  All updates execute inside a single database transaction that acquires row-level locks (`SELECT ... FOR UPDATE`) on **both** the target `donation_requests` row and its parent `donations` row (ordered consistently to avoid deadlocks). This guarantees that:
  1. Concurrent approvals cannot over-allocate `quantity_remaining` or create duplicate reservations.
  2. Repeated or already-applied status transitions (for example `approved -> approved` or `collected -> collected`) are rejected with `409 Conflict` (`error_code: "INVALID_STATUS_TRANSITION"`), ensuring quantities are never mutated twice and duplicate `collection_records` are never created.
  3. Partial collections (`0 < collected_quantity < requested_quantity`) release the uncollected difference (`requested_quantity - collected_quantity`) back into `quantity_remaining`, keeping `quantity_listed = quantity_reserved + quantity_remaining + quantity_collected`.

| Current Status | Target Status | Quantity Mutation on Parent `Donation` | Side Effects |
|---|---|---|---|
| `pending` | `approved` | Requires `expiry_date >= today` (else `409 EXPIRED_DONATION`) and `quantity_remaining >= requested_quantity` (else `409 INSUFFICIENT_QUANTITY`).<br>`quantity_reserved += requested_quantity`<br>`quantity_remaining -= requested_quantity` | Reserves stock; recomputes donation `status` |
| `pending` | `rejected` | None | — |
| `pending` | `cancelled` | None | — |
| `approved` | `rejected` | `quantity_reserved -= requested_quantity`<br>`quantity_remaining += requested_quantity` | Releases reservation; recomputes donation `status` |
| `approved` | `cancelled` | `quantity_reserved -= requested_quantity`<br>`quantity_remaining += requested_quantity` | Releases reservation; recomputes donation `status` |
| `approved` | `collected` | Requires `expiry_date >= today` (else `409 EXPIRED_DONATION`) and `collected = collected_quantity ?? requested_quantity` (`0 < collected <= requested_quantity`).<br>`quantity_reserved -= requested_quantity`<br>`quantity_collected += collected`<br>`quantity_remaining += (requested_quantity - collected)` | Creates one `CollectionRecord` (enforced unique per request); decrements `inventory_batches.stock_quantity` by `collected` (locks `Donation -> DonationRequest -> InventoryBatch`); releases uncollected portion to `quantity_remaining`; recomputes donation `status` |

Any other transition (including repeated transitions to the same status, e.g. `approved -> approved`, or transitions out of terminal states `rejected`, `cancelled`, `collected`) returns `409 Conflict` (`error_code: "INVALID_STATUS_TRANSITION"`).

- **Donation `status` Definitions & Recomputation Rule:**
  - `available`: `quantity_reserved == 0` AND `quantity_collected == 0` AND `quantity_remaining > 0` (no active reservations or collections yet).
  - `partially_claimed`: `(quantity_reserved > 0 OR quantity_collected > 0)` AND `quantity_remaining > 0` (some units are reserved or collected, and unallocated units remain).
  - `claimed`: `quantity_remaining == 0` AND `quantity_reserved > 0` (all remaining units are reserved for pickup, none unallocated, awaiting final collection).
  - `completed`: `quantity_remaining == 0` AND `quantity_reserved == 0` AND `quantity_collected > 0` (all listed units have been collected; if a partial collection later leaves `quantity_remaining > 0`, status returns to `partially_claimed`).
  - `cancelled`: donation listing closed/cancelled by the retailer (only permitted when `quantity_reserved == 0`).

- **Required Edge-Case Test Coverage (Backend Test Suite):**
  - Concurrent donation request approvals competing for limited `quantity_remaining` (only valid non-overlapping approvals succeed; conflicting request receives `409 Conflict`).
  - Partial collection releasing uncollected units back into `quantity_remaining` and preserving the quantity invariant.
  - Cancellation and rejection of `approved` requests releasing reservations vs `pending` requests leaving quantities unchanged.
  - Repeated/duplicate status transitions and duplicate collection attempts returning `409 Conflict` without double-counting.
  - Insufficient available quantity on request submission and approval.

- **Response (`200 OK`):**
```json
{
  "id": 12,
  "donation_id": 4,
  "charity_id": "CHARITY-001",
  "requested_quantity": 5,
  "status": "approved",
  "donation_quantities": {
    "quantity_listed": 15,
    "quantity_reserved": 5,
    "quantity_remaining": 10,
    "quantity_collected": 0,
    "donation_status": "partially_claimed"
  },
  "updated_at": "2026-12-07T03:10:00Z"
}
```

---

### 4.11 Retrieve Impact Statistics
- **`GET /api/v1/impact`**
- **Purpose:** Aggregates impact strictly from `collection_records` (**only** successfully collected quantities are counted; `pending`, `approved`, `rejected`, `cancelled` requests, cancelled donations, uncollected quantities, and forecast predictions are excluded).
- **Headers (optional):** `X-Demo-User-Id` (`retailer` scoped to own store; `charity` scoped to own charity; `403 DEMO_ACCESS_DENIED` on cross-actor queries).
- **Query Parameters (optional):**
  - `store_id` (string)
  - `charity_id` (string)
- **Response (`200 OK`):**
```json
{
  "total_completed_collections": 2,
  "total_units_rescued": 14,
  "estimated_value_saved": 54.0,
  "active_stores_contributing": 2,
  "active_charities_served": 2,
  "by_category": [
    { "category": "Bakery", "units_rescued": 10, "estimated_value_saved": 40.0 },
    { "category": "Dairy", "units_rescued": 4, "estimated_value_saved": 14.0 }
  ],
  "by_store": [
    { "store_id": "STORE-002", "store_name": "GreenGrocer North", "completed_collections": 1, "units_rescued": 10, "estimated_value_saved": 40.0 },
    { "store_id": "STORE-001", "store_name": "FreshMart Central", "completed_collections": 1, "units_rescued": 4, "estimated_value_saved": 14.0 }
  ],
  "by_charity": [
    { "charity_id": "CHARITY-001", "charity_name": "City Harvest Kitchen", "completed_collections": 1, "units_rescued": 10, "estimated_value_saved": 40.0 },
    { "charity_id": "CHARITY-002", "charity_name": "Neighborhood Food Bridge", "completed_collections": 1, "units_rescued": 4, "estimated_value_saved": 14.0 }
  ]
}
```

---

### 4.12 Supporting Frontend Read Endpoints (MVP Convenience)
To help Person 3 and Person 4 render dropdowns and manage pending requests cleanly:
- **`GET /api/v1/stores`** — Lists seeded/imported stores (`search`, `limit`, `offset`), returning `{"total": N, "items": [{"store_id", "name", "location", "contact_email", "created_at"}]}`.
- **`GET /api/v1/charities`** — Lists seeded charities (`category`, `search`, `limit`, `offset`), returning `{"total": N, "items": [{"charity_id", "name", "location", "accepted_categories", "contact_email", "created_at"}]}`.
- **`GET /api/v1/requests`** — Lists donation requests (`donation_id`, `store_id`, `charity_id`, `status`, `limit`, `offset`), returning `{"total": N, "items": [...]}`.

---

## 5. Person 2 Integration Interfaces (Forecasting & Charity Matching)

Backend routes depend only on clean Python service interfaces (`Protocol` classes) so Person 2's ML modules can be developed independently and swapped in without changing routes, schemas, or database logic.

### 5.1 Forecasting Service Interface (`ForecastProvider`)
- **Python Interface Location:** `backend/app/services/forecast_provider.py`
  ```python
  class ForecastProvider(Protocol):
      @property
      def model_version(self) -> str: ...

      def predict(self, batches: list[ForecastBatchInput]) -> list[ForecastPredictionOutput]: ...
  ```
- **Input passed by backend (`list[ForecastBatchInput]`):**
  ```json
  [
    {
      "store_id": "STORE-001",
      "store_name": "FreshMart Central",
      "store_location": "Downtown District",
      "product_id": "PROD-101",
      "product_name": "Greek Yogurt 500g",
      "category": "Dairy",
      "batch_id": "BATCH-2026-101A",
      "stock_quantity": 45,
      "expiry_date": "2026-12-09",
      "days_until_expiry": 2,
      "unit_price": 3.5,
      "horizon_days": 3,
      "sales_history": [
        { "date": "2026-12-04", "units_sold": 9 },
        { "date": "2026-12-05", "units_sold": 11 },
        { "date": "2026-12-06", "units_sold": 8 }
      ]
    }
  ]
  ```
- **Output expected from Person 2 (`list[ForecastPredictionOutput]`):**
  ```json
  [
    {
      "store_id": "STORE-001",
      "product_id": "PROD-101",
      "batch_id": "BATCH-2026-101A",
      "predicted_surplus_qty": 18,
      "confidence_score": 0.82,
      "model_version": "ml-surplus-v1"
    }
  ]
  ```
- **Validation Constraints Enforced by Backend:**
  - Every input batch must receive exactly one prediction matching `(store_id, product_id, batch_id)`.
  - `0 <= predicted_surplus_qty <= stock_quantity`
  - `0.0 <= confidence_score <= 1.0`
  - `model_version` must be a non-empty string.
- **How Person 2 Connects Their Model:**
  1. Implement a class satisfying `ForecastProvider` (`model_version: str` and `predict(batches: list[ForecastBatchInput]) -> list[ForecastPredictionOutput]`).
  2. Raise `ForecastProviderError` if inference fails.
  3. Update `get_forecast_provider()` in `backend/app/services/forecast_provider.py` to return Person 2's provider instance (no changes to routes, schemas, or DB persistence needed).
- **Temporary MVP Fallback:** Pure fixture-based mock (`MockForecastProvider`, `model_version = "mock-fixture-v1"`). Performs zero statistical or demand calculations.

### 5.2 Charity Matching Service Interface (`CharityMatcherProvider`)
- **Python Interface Location:** `backend/app/services/matching_provider.py`
  ```python
  class CharityMatcherProvider(Protocol):
      @property
      def model_version(self) -> str: ...

      @property
      def is_mock(self) -> bool: ...

      def match(self, request: MatchRequestInput) -> CharityMatchOutput: ...
  ```
- **Input passed by backend (`MatchRequestInput`):**
  ```json
  {
    "donation": {
      "donation_id": 4,
      "store_id": "STORE-001",
      "store_name": "FreshMart Central",
      "store_location": "Downtown District",
      "product_id": "PROD-101",
      "product_name": "Greek Yogurt 500g",
      "category": "Dairy",
      "quantity_remaining": 15,
      "expiry_date": "2026-12-10",
      "days_until_expiry": 3,
      "pickup_window": "2026-12-08 09:00-17:00"
    },
    "charities": [
      {
        "charity_id": "CHARITY-001",
        "name": "City Harvest Kitchen",
        "location": "Downtown District",
        "accepted_categories": ["Dairy", "Produce", "Bakery"]
      }
    ]
  }
  ```
- **Output expected from Person 2 (`CharityMatchOutput`):**
  ```json
  {
    "model_version": "ml-matcher-v1",
    "matches": [
      {
        "charity_id": "CHARITY-001",
        "match_score": 0.91,
        "match_reasons": ["Category accepted by charity", "Close pickup distance"]
      }
    ]
  }
  ```
- **Validation Constraints Enforced by Backend:**
  - `0.0 <= match_score <= 1.0`
  - Every `charity_id` must match an input charity with no duplicates.
  - `model_version` must be a non-empty string.
- **How Person 2 Connects Their Matcher:**
  1. Implement a class satisfying `CharityMatcherProvider` (`model_version: str`, `is_mock: bool = False`, and `match(request: MatchRequestInput) -> CharityMatchOutput`).
  2. Raise `MatchingProviderError` on matching/inference failures.
  3. Update `get_charity_matcher_provider()` in `backend/app/services/matching_provider.py` to return Person 2's adapter (no route or DB changes required).
- **Temporary MVP Fallback:** Pure fixture-based mock (`MockCharityMatcherProvider`, `model_version = "mock-fixture-v1"`, `is_mock = True`). Performs zero distance, suitability, or allocation calculations.
