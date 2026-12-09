# Retailer Frontend Design Prototype

Standalone Next.js App Router prototype for the **retailer-facing** pages and components.

## Scope & Structure

- `app/retailer/` — Next.js App Router pages:
  - `/retailer` — Demo store entry & shift readiness snapshot
  - `/retailer/upload` — `.xlsx` / `.csv` upload to `POST /api/v1/inventory/import` (`multipart/form-data`) with import summary & validation error table
  - `/retailer/inventory` — Inventory overview with shelf-life urgency distribution strip
  - `/retailer/forecasts` — Demand vs. on-hand stock chart & surplus action recommendations
  - `/retailer/donations` — Donation listing creation & charity pickup request approvals
- `components/retailer/` — Retailer UI views, provisional API adapter (`api/client.ts`, `api/types.ts`), clearly labelled mock dataset (`api/mock-data.ts`), and Vitest tests (`__tests__/`).

No backend models, Next.js API routes, charity pages, or duplicate API contract files are included.

## Running Locally

```bash
npm install
npm run dev
```

Run checks:

```bash
npm run typecheck
npm test
npm run build
```

## Linking to the Existing Backend

1. Copy `frontend/app/retailer` and `frontend/components/retailer` (plus any missing `components/ui` primitives) into the main repository once access is granted.
2. Set `NEXT_PUBLIC_API_BASE_URL` (see `.env.example`) and switch `NEXT_PUBLIC_DATA_MODE=live` or use the top-bar **Source: Live /api/v1** selector.
3. Reconcile `components/retailer/api/types.ts` and `components/retailer/api/client.ts` against the team's `docs/API_CONTRACT.md`.
