import {
  getMockCharityMatches,
  getMockForecasts,
  getMockInventory,
  getMockListings,
  getMockRecommendations,
  getMockRequests,
  simulateMockInventoryImport,
} from "./mock-data";
import type {
  CharityMatchesResponse,
  CreateDonationPayload,
  DataMode,
  DonationListing,
  DonationRequest,
  DonationsAndRequestsResponse,
  ForecastsAndSurplusResponse,
  ImportValidationError,
  InventoryImportSummary,
  InventoryItem,
  InventoryUrgency,
  SurplusRecommendation,
} from "./types";

export class ApiClientError extends Error {
  status: number;
  details?: string;

  constructor(message: string, status = 500, details?: string) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.details = details;
  }
}

function getBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_BASE_URL?.trim() ?? "";
  return configured.replace(/\/$/, "");
}

function buildUrl(path: string): string {
  const base = getBaseUrl();
  return `${base}${path}`;
}

function demoHeaders(storeId?: string): Record<string, string> {
  if (storeId && storeId !== "STORE-001") {
    return { "X-Demo-Role": "retailer" };
  }
  return {
    "X-Demo-User-Id": "USER-RET-001",
    "X-Demo-Role": "retailer",
  };
}

async function parseJsonSafe(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function urgencyFromDays(daysUntilExpiry: number): InventoryUrgency {
  if (daysUntilExpiry <= 1) return "critical";
  if (daysUntilExpiry <= 3) return "expiring_soon";
  if (daysUntilExpiry <= 7) return "healthy";
  return "long_shelf";
}

function normalizeImportResponse(
  raw: Record<string, unknown>,
  fileName: string
): InventoryImportSummary {
  const rawErrors = Array.isArray(raw.errors)
    ? raw.errors
    : Array.isArray(raw.validation_errors)
      ? raw.validation_errors
      : [];

  const errors: ImportValidationError[] = rawErrors.map((err) => {
    const item = (err ?? {}) as Record<string, unknown>;
    return {
      row: Number(item.row_number ?? item.row ?? 0),
      field: String(item.field ?? item.column ?? "unknown"),
      value: String(item.raw_value ?? item.value ?? ""),
      message: String(item.message ?? item.error ?? "Validation failed"),
      suggestion: item.suggestion ? String(item.suggestion) : undefined,
      sheet: item.sheet ? String(item.sheet) : undefined,
      errorCode: item.error_code ? String(item.error_code) : undefined,
    };
  });

  // Support both docs/API_CONTRACT.md nested inventory_summary and flat fields
  const invSummary = (raw.inventory_summary ?? raw) as Record<string, unknown>;
  const totalRows = Number(invSummary.total_rows ?? invSummary.totalRows ?? 0);
  const importedCount = Number(
    invSummary.imported_rows ??
      invSummary.inserted_rows ??
      invSummary.imported_count ??
      invSummary.importedCount ??
      0
  );
  const updatedCount = Number(
    invSummary.updated_rows ?? invSummary.updatedCount ?? 0
  );
  const rejectedCount = Number(
    invSummary.rejected_rows ?? invSummary.errorCount ?? errors.length
  );
  const skippedDuplicates =
    invSummary.skipped_duplicates !== undefined
      ? Number(invSummary.skipped_duplicates)
      : undefined;

  const rawSales = raw.sales_summary as Record<string, unknown> | null | undefined;
  const salesSummary =
    rawSales && typeof rawSales === "object"
      ? {
          totalRows: Number(rawSales.total_rows ?? 0),
          importedCount: Number(
            rawSales.imported_rows ?? rawSales.inserted_rows ?? 0
          ),
          updatedCount: Number(rawSales.updated_rows ?? 0),
          errorCount: Number(rawSales.rejected_rows ?? 0),
          skippedDuplicates:
            rawSales.skipped_duplicates !== undefined
              ? Number(rawSales.skipped_duplicates)
              : undefined,
        }
      : undefined;

  const statusRaw = String(raw.status ?? "");
  const status: InventoryImportSummary["status"] =
    statusRaw === "failed"
      ? "failed"
      : rejectedCount > 0 || errors.length > 0 || statusRaw === "completed_with_errors"
        ? "completed_with_errors"
        : "completed";

  return {
    importId: String(raw.import_id ?? raw.importId ?? `IMP-${Date.now()}`),
    fileName: String(raw.filename ?? raw.file_name ?? raw.fileName ?? fileName),
    uploadedAt: String(
      raw.uploaded_at ?? raw.uploadedAt ?? new Date().toISOString()
    ),
    status,
    totalRows,
    importedCount,
    updatedCount,
    errorCount: Math.max(rejectedCount, errors.length),
    skippedDuplicates,
    salesSummary,
    errors,
    source: "api",
  };
}

export async function uploadInventoryFile(
  file: File,
  storeId: string,
  options: { mode: DataMode; simulateErrors?: boolean } = { mode: "mock" }
): Promise<InventoryImportSummary> {
  if (options.mode === "mock") {
    let csvText: string | null = null;
    if (file.name.toLowerCase().endsWith(".csv") && typeof file.text === "function") {
      try {
        csvText = await file.text();
      } catch {
        csvText = null;
      }
    }
    return simulateMockInventoryImport(
      file.name,
      csvText,
      Boolean(options.simulateErrors)
    );
  }

  const formData = new FormData();
  formData.append("file", file);
  formData.append("store_id", storeId);

  // Do NOT set Content-Type manually so the runtime includes the multipart boundary.
  let response: Response;
  try {
    response = await fetch(buildUrl("/api/v1/inventory/import"), {
      method: "POST",
      body: formData,
    });
  } catch (error) {
    throw new ApiClientError(
      "Could not reach POST /api/v1/inventory/import. Verify NEXT_PUBLIC_API_BASE_URL or switch to Mock data.",
      0,
      error instanceof Error ? error.message : undefined
    );
  }

  const payload = (await parseJsonSafe(response)) as Record<
    string,
    unknown
  > | null;

  if (
    (response.status === 400 || response.status === 422) &&
    payload &&
    (Array.isArray(payload.errors) || Array.isArray(payload.validation_errors))
  ) {
    return normalizeImportResponse(payload, file.name);
  }

  if (!response.ok) {
    const detailMessage =
      payload && typeof payload.detail === "string"
        ? payload.detail
        : payload && typeof payload.message === "string"
          ? payload.message
          : `Import request failed with HTTP ${response.status}.`;
    throw new ApiClientError(detailMessage, response.status);
  }

  if (!payload) {
    return {
      importId: `API-${Date.now()}`,
      fileName: file.name,
      uploadedAt: new Date().toISOString(),
      status: "completed",
      totalRows: 0,
      importedCount: 0,
      updatedCount: 0,
      errorCount: 0,
      errors: [],
      source: "api",
    };
  }

  return normalizeImportResponse(payload, file.name);
}

export async function fetchInventory(
  storeId: string,
  mode: DataMode
): Promise<InventoryItem[]> {
  if (mode === "mock") {
    return getMockInventory(storeId);
  }

  let response: Response;
  try {
    response = await fetch(
      buildUrl(`/api/v1/inventory?store_id=${encodeURIComponent(storeId)}`),
      { headers: demoHeaders(storeId) }
    );
  } catch (error) {
    throw new ApiClientError(
      "Unable to fetch GET /api/v1/inventory. Check backend availability or switch to Mock data.",
      0,
      error instanceof Error ? error.message : undefined
    );
  }

  if (!response.ok) {
    throw new ApiClientError(
      `Failed to load inventory (HTTP ${response.status}).`,
      response.status
    );
  }

  const data = (await parseJsonSafe(response)) as
    | Record<string, unknown>[]
    | { items?: Record<string, unknown>[] }
    | null;

  const rawItems = Array.isArray(data)
    ? data
    : data && Array.isArray(data.items)
      ? data.items
      : [];

  return rawItems.map((row) => {
    const days = Number(row.days_until_expiry ?? 3);
    const statusStr = String(row.status ?? "active");
    return {
      id: String(row.id ?? ""),
      sku: String(row.product_id ?? row.sku ?? ""),
      name: String(row.product_name ?? row.name ?? ""),
      category: String(row.category ?? "General"),
      batchCode: String(row.batch_id ?? row.batchCode ?? ""),
      quantity: Number(row.stock_quantity ?? row.quantity ?? 0),
      unit: "units",
      unitCost: Number(row.unit_price ?? row.unitCost ?? 0),
      expiryDate: String(row.expiry_date ?? ""),
      hoursToExpiry: Math.max(0, days * 24),
      urgency: urgencyFromDays(days),
      storageType: "chilled",
      status: statusStr === "donated" ? "earmarked_donation" : "in_stock",
    };
  });
}

export async function fetchForecastsAndSurplus(
  storeId: string,
  horizonDays: number,
  mode: DataMode
): Promise<ForecastsAndSurplusResponse> {
  if (mode === "mock") {
    return {
      points: getMockForecasts(storeId, horizonDays),
      recommendations: getMockRecommendations(storeId),
    };
  }

  try {
    const forecastRes = await fetch(
      buildUrl(`/api/v1/forecasts?store_id=${encodeURIComponent(storeId)}`),
      { headers: demoHeaders(storeId) }
    );

    if (!forecastRes.ok) {
      throw new ApiClientError(
        `Failed to load forecasts (HTTP ${forecastRes.status}).`,
        forecastRes.status
      );
    }

    const forecastData = (await parseJsonSafe(forecastRes)) as
      | { items?: Record<string, unknown>[] }
      | Record<string, unknown>[]
      | null;

    const rawForecasts = Array.isArray(forecastData)
      ? forecastData
      : (forecastData?.items ?? []);

    const recommendations: SurplusRecommendation[] = rawForecasts.map((item) => {
      const surplus = Number(item.predicted_surplus_qty ?? 0);
      const stock = Number(item.stock_quantity ?? 0);
      const horizon = Number(item.forecast_horizon_days ?? horizonDays);
      const statusRaw = String(item.status ?? "pending_review");
      return {
        id: String(item.id ?? ""),
        sku: String(item.product_id ?? ""),
        productName: String(item.product_name ?? ""),
        category: "Perishables",
        batchCode: String(item.batch_id ?? ""),
        expiryDate: item.expiry_date ? String(item.expiry_date) : undefined,
        projectedDemandQty: Math.max(0, stock - surplus),
        projectedSurplusQty: surplus,
        unit: "units",
        hoursToExpiry: Math.max(12, horizon * 24),
        riskLevel: surplus >= 15 ? "high" : surplus > 0 ? "medium" : "low",
        recommendedAction:
          surplus >= 15 ? "donate" : surplus > 0 ? "markdown" : "monitor",
        confidence: Number(item.confidence_score ?? 0.75),
        estimatedWasteKg: Number((surplus * 0.5).toFixed(1)),
        estimatedValue: Number((surplus * 3.5).toFixed(2)),
        rationale: `Model ${String(item.model_version ?? "baseline")} forecasts ${surplus} surplus units out of ${stock} on hand.`,
        status:
          statusRaw === "approved"
            ? "accepted"
            : statusRaw === "dismissed"
              ? "dismissed"
              : "pending",
      };
    });

    const points = rawForecasts.slice(0, horizonDays).map((item) => {
      const stock = Number(item.stock_quantity ?? 0);
      const surplus = Number(item.predicted_surplus_qty ?? 0);
      const dateStr = String(item.expiry_date ?? "2026-12-08");
      return {
        id:
          item.id !== undefined && item.id !== null
            ? String(item.id)
            : undefined,
        productId: item.product_id ? String(item.product_id) : undefined,
        batchId: item.batch_id ? String(item.batch_id) : undefined,
        date: dateStr,
        label: String(item.product_id ?? dateStr),
        projectedDemand: Math.max(0, stock - surplus),
        onHandStock: stock,
        projectedSurplus: surplus,
      };
    });

    return { points, recommendations };
  } catch (error) {
    if (error instanceof ApiClientError) throw error;
    throw new ApiClientError(
      "Unable to reach GET /api/v1/forecasts.",
      0,
      error instanceof Error ? error.message : undefined
    );
  }
}

export async function runForecasts(
  storeId: string,
  horizonDays: number,
  mode: DataMode
): Promise<{ generatedCount: number; modelVersion: string }> {
  if (mode === "mock") {
    const recs = getMockRecommendations(storeId);
    return { generatedCount: recs.length, modelVersion: "baseline-mock-v1" };
  }

  let response: Response;
  try {
    response = await fetch(buildUrl("/api/v1/forecasts/run"), {
      method: "POST",
      headers: { "Content-Type": "application/json", ...demoHeaders(storeId) },
      body: JSON.stringify({
        store_id: storeId,
        horizon_days: horizonDays,
      }),
    });
  } catch (error) {
    throw new ApiClientError(
      "Unable to reach POST /api/v1/forecasts/run.",
      0,
      error instanceof Error ? error.message : undefined
    );
  }

  if (!response.ok) {
    throw new ApiClientError(
      `Failed to run forecasts (HTTP ${response.status}).`,
      response.status
    );
  }

  const data = (await parseJsonSafe(response)) as Record<string, unknown> | null;
  return {
    generatedCount: Number(data?.generated_count ?? 0),
    modelVersion: String(data?.model_version ?? "baseline-mock-v1"),
  };
}

export async function fetchDonationsAndRequests(
  storeId: string,
  mode: DataMode
): Promise<DonationsAndRequestsResponse> {
  if (mode === "mock") {
    return {
      listings: getMockListings(storeId),
      requests: getMockRequests(storeId),
    };
  }

  try {
    const [listingsRes, requestsRes] = await Promise.all([
      fetch(
        buildUrl(
          `/api/v1/donations?store_id=${encodeURIComponent(storeId)}&only_available=false`
        ),
        { headers: demoHeaders(storeId) }
      ),
      fetch(
        buildUrl(`/api/v1/requests?store_id=${encodeURIComponent(storeId)}`),
        { headers: demoHeaders(storeId) }
      ),
    ]);

    if (!listingsRes.ok) {
      throw new ApiClientError(
        `Failed to load donations (HTTP ${listingsRes.status}).`,
        listingsRes.status
      );
    }
    if (!requestsRes.ok) {
      throw new ApiClientError(
        `Failed to load donation requests (HTTP ${requestsRes.status}).`,
        requestsRes.status
      );
    }

    const listingsData = (await parseJsonSafe(listingsRes)) as
      | { items?: Record<string, unknown>[] }
      | Record<string, unknown>[]
      | null;
    const requestsData = (await parseJsonSafe(requestsRes)) as
      | { items?: Record<string, unknown>[] }
      | Record<string, unknown>[]
      | null;

    const rawListings = Array.isArray(listingsData)
      ? listingsData
      : (listingsData?.items ?? []);
    const rawRequests = Array.isArray(requestsData)
      ? requestsData
      : (requestsData?.items ?? []);

    const pickupWindowByDonation = new Map<string, string>();
    const listings: DonationListing[] = rawListings.map((row) => {
      const id = String(row.id ?? "");
      const pickupWindow = String(row.pickup_window ?? "09:00-17:00");
      pickupWindowByDonation.set(id, pickupWindow);
      const timeMatch = pickupWindow.match(/(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/);
      const start = timeMatch ? timeMatch[1] : pickupWindow;
      const end = timeMatch ? timeMatch[2] : "";
      const st = String(row.status ?? "available");
      return {
        id,
        sku: String(row.product_id ?? ""),
        productName: String(row.product_name ?? ""),
        quantity: Number(row.quantity_listed ?? 0),
        quantityReserved:
          row.quantity_reserved !== undefined
            ? Number(row.quantity_reserved)
            : undefined,
        quantityRemaining:
          row.quantity_remaining !== undefined
            ? Number(row.quantity_remaining)
            : undefined,
        quantityCollected:
          row.quantity_collected !== undefined
            ? Number(row.quantity_collected)
            : undefined,
        unit: "units",
        expiryDate: String(row.expiry_date ?? ""),
        pickupWindowStart: start.trim(),
        pickupWindowEnd: end.trim(),
        storageRequirement: "chilled",
        status:
          st === "completed"
            ? "completed"
            : st === "cancelled"
              ? "cancelled"
              : st === "claimed" || st === "partially_claimed"
                ? "scheduled"
                : "active",
        createdAt: String(row.created_at ?? new Date().toISOString()),
      };
    });

    const requests: DonationRequest[] = rawRequests.map((row) => {
      const st = String(row.status ?? "pending");
      const donationId = String(row.donation_id ?? "");
      return {
        id: String(row.id ?? ""),
        donationId,
        charityName: String(row.charity_name ?? row.charity_id ?? "Charity"),
        charityContact: String(row.charity_id ?? ""),
        productName: String(row.product_name ?? `Donation #${donationId}`),
        requestedQty: Number(row.requested_quantity ?? 0),
        unit: "units",
        proposedPickupWindow:
          pickupWindowByDonation.get(donationId) ?? "Scheduled window",
        status:
          st === "approved"
            ? "approved"
            : st === "rejected" || st === "cancelled"
              ? "declined"
              : st === "collected"
                ? "picked_up"
                : "pending",
        notes: row.notes ? String(row.notes) : undefined,
        requestedAt: String(row.created_at ?? new Date().toISOString()),
      };
    });

    return { listings, requests };
  } catch (error) {
    if (error instanceof ApiClientError) throw error;
    throw new ApiClientError(
      "Unable to reach /api/v1/donations or /api/v1/requests.",
      0,
      error instanceof Error ? error.message : undefined
    );
  }
}

export async function createDonationListing(
  payload: CreateDonationPayload,
  mode: DataMode
): Promise<DonationListing> {
  if (mode === "mock") {
    return {
      id: `don-${Date.now()}`,
      sku: payload.sku,
      productName: payload.productName,
      quantity: payload.quantity,
      unit: payload.unit,
      expiryDate: payload.expiryDate,
      pickupWindowStart: payload.pickupWindowStart,
      pickupWindowEnd: payload.pickupWindowEnd,
      storageRequirement: payload.storageRequirement,
      status: "active",
      notes: payload.notes,
      createdAt: new Date().toISOString(),
    };
  }

  const body: Record<string, unknown> = {
    store_id: payload.storeId,
    product_id: payload.sku,
    quantity_listed: payload.quantity,
    expiry_date: payload.expiryDate,
    pickup_window: `${payload.expiryDate} ${payload.pickupWindowStart}-${payload.pickupWindowEnd}`,
    approved_by_user_id: "USER-RET-001",
  };
  if (payload.batchId) {
    body.batch_id = payload.batchId;
  }
  if (payload.forecastId !== undefined) {
    body.forecast_id = payload.forecastId;
  }

  let response: Response;
  try {
    response = await fetch(buildUrl("/api/v1/donations"), {
      method: "POST",
      headers: { "Content-Type": "application/json", ...demoHeaders(payload.storeId) },
      body: JSON.stringify(body),
    });
  } catch (error) {
    throw new ApiClientError(
      "Unable to reach POST /api/v1/donations.",
      0,
      error instanceof Error ? error.message : undefined
    );
  }

  if (!response.ok) {
    const err = (await parseJsonSafe(response)) as Record<string, unknown> | null;
    const detail = typeof err?.detail === "string" ? err.detail : null;
    throw new ApiClientError(
      detail ?? `Failed to create donation listing (HTTP ${response.status}).`,
      response.status,
      typeof err?.error_code === "string" ? err.error_code : undefined
    );
  }

  const data = (await parseJsonSafe(response)) as Record<string, unknown> | null;
  if (!data) {
    throw new ApiClientError("Empty response from POST /api/v1/donations.", 500);
  }
  return {
    id: String(data.id ?? `don-${Date.now()}`),
    sku: String(data.product_id ?? payload.sku),
    productName: String(data.product_name ?? payload.productName),
    quantity: Number(data.quantity_listed ?? payload.quantity),
    unit: payload.unit,
    expiryDate: String(data.expiry_date ?? payload.expiryDate),
    pickupWindowStart: payload.pickupWindowStart,
    pickupWindowEnd: payload.pickupWindowEnd,
    storageRequirement: payload.storageRequirement,
    status: "active",
    notes: payload.notes,
    createdAt: String(data.created_at ?? new Date().toISOString()),
  };
}

export async function updateDonationRequestStatus(
  requestId: string,
  status: DonationRequest["status"],
  declineReason: string | undefined,
  mode: DataMode
): Promise<{ id: string; status: DonationRequest["status"]; declineReason?: string }> {
  if (mode === "mock") {
    return { id: requestId, status, declineReason };
  }

  // Map UI status to docs/API_CONTRACT.md Section 4.10 status enum
  const contractStatus =
    status === "declined"
      ? "rejected"
      : status === "picked_up"
        ? "collected"
        : status;

  let response: Response;
  try {
    response = await fetch(
      buildUrl(`/api/v1/requests/${encodeURIComponent(requestId)}/status`),
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...demoHeaders() },
        body: JSON.stringify({
          status: contractStatus,
          notes: declineReason,
        }),
      }
    );
  } catch (error) {
    throw new ApiClientError(
      `Unable to reach PATCH /api/v1/requests/${requestId}/status.`,
      0,
      error instanceof Error ? error.message : undefined
    );
  }

  if (!response.ok) {
    throw new ApiClientError(
      `Failed to update request status (HTTP ${response.status}).`,
      response.status
    );
  }

  return { id: requestId, status, declineReason };
}

export async function updateDonationListingStatus(
  donationId: string,
  status: DonationListing["status"],
  mode: DataMode
): Promise<{ id: string; status: DonationListing["status"] }> {
  if (mode === "mock") {
    return { id: donationId, status };
  }
  return { id: donationId, status };
}

export async function fetchCharityMatches(
  donationId: number | undefined,
  storeId: string,
  mode: DataMode
): Promise<CharityMatchesResponse> {
  if (mode === "mock" || !donationId) {
    return {
      donationId,
      modelVersion: "heuristic-mock-v1",
      isMock: true,
      matches: getMockCharityMatches(storeId),
    };
  }

  let response: Response;
  try {
    response = await fetch(
      buildUrl(`/api/v1/matches?donation_id=${donationId}&limit=5`),
      { headers: demoHeaders(storeId) }
    );
  } catch (error) {
    throw new ApiClientError(
      "Unable to reach GET /api/v1/matches.",
      0,
      error instanceof Error ? error.message : undefined
    );
  }

  if (!response.ok) {
    throw new ApiClientError(
      `Failed to load charity matches (HTTP ${response.status}).`,
      response.status
    );
  }

  const data = (await parseJsonSafe(response)) as Record<string, unknown> | null;
  const rawMatches = Array.isArray(data?.matches)
    ? (data.matches as Record<string, unknown>[])
    : [];

  return {
    donationId: Number(data?.donation_id ?? donationId),
    modelVersion: String(data?.model_version ?? "mock-fixture-v1"),
    isMock: Boolean(data?.is_mock ?? true),
    matches: rawMatches.map((m) => ({
      charityId: String(m.charity_id ?? ""),
      charityName: String(m.charity_name ?? ""),
      location: String(m.location ?? ""),
      acceptedCategories: Array.isArray(m.accepted_categories)
        ? m.accepted_categories.map(String)
        : [],
      matchScore: Number(m.match_score ?? 0),
      matchReasons: Array.isArray(m.match_reasons)
        ? m.match_reasons.map(String)
        : [],
    })),
  };
}
