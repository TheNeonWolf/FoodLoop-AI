import type { CharityProfile, DonationListing, DonationRequest, MatchCandidate } from "../types";

export class CharityApiError extends Error {
  status: number;
  errorCode?: string;
  constructor(message: string, status = 500, errorCode?: string) {
    super(message);
    this.name = "CharityApiError";
    this.status = status;
    this.errorCode = errorCode;
  }
}

const CHARITY_ID = "CHARITY-001";
const USER_ID = "USER-CHR-001";

function baseUrl() {
  return (process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000").replace(/\/$/, "");
}

function headers(json = false) {
  return {
    "X-Demo-User-Id": USER_ID,
    ...(json ? { "Content-Type": "application/json" } : {}),
  };
}

async function readJson(response: Response): Promise<any> {
  const text = await response.text();
  if (!text) return null;
  try { return JSON.parse(text); } catch { return null; }
}

async function apiFetch(path: string, init?: RequestInit) {
  let response: Response;
  try {
    response = await fetch(`${baseUrl()}${path}`, init);
  } catch (error) {
    throw new CharityApiError("Unable to reach the FoodLoop API.", 0);
  }
  const payload = await readJson(response);
  if (!response.ok) {
    throw new CharityApiError(payload?.detail ?? `Request failed (HTTP ${response.status}).`, response.status, payload?.error_code);
  }
  return payload;
}

export function mockMode() {
  return (process.env.NEXT_PUBLIC_DATA_MODE ?? "mock") === "mock";
}

export async function fetchCharityProfile(): Promise<CharityProfile> {
  if (mockMode()) return mockProfile;
  const payload = await apiFetch(`/api/v1/charities?search=${encodeURIComponent(CHARITY_ID)}&limit=20`, { headers: headers() });
  const item = (payload.items ?? []).find((row: any) => String(row.charity_id) === CHARITY_ID) ?? payload.items?.[0];
  if (!item) throw new CharityApiError("The demo charity profile could not be found.", 404);
  return normalizeProfile(item);
}

export async function fetchDonations(category?: string): Promise<DonationListing[]> {
  if (mockMode()) return mockDonations.filter((item) => !category || item.category === category);
  const params = new URLSearchParams({ only_available: "true", limit: "100" });
  if (category) params.set("category", category);
  const payload = await apiFetch(`/api/v1/donations?${params}`, { headers: headers() });
  return (payload.items ?? []).map(normalizeDonation);
}

export async function fetchDonation(id: number): Promise<DonationListing> {
  if (mockMode()) {
    const item = mockDonations.find((entry) => entry.id === id);
    if (!item) throw new CharityApiError("Donation not found.", 404);
    return item;
  }
  const payload = await apiFetch(`/api/v1/donations?only_available=false&limit=200`, { headers: headers() });
  const item = (payload.items ?? []).find((row: any) => Number(row.id) === id);
  if (!item) throw new CharityApiError("Donation not found.", 404);
  return normalizeDonation(item);
}

export async function fetchMatches(donationId: number): Promise<{ matches: MatchCandidate[]; isMock: boolean }> {
  if (mockMode()) return { isMock: true, matches: mockMatches };
  const payload = await apiFetch(`/api/v1/matches?donation_id=${donationId}&limit=20`, { headers: headers() });
  return {
    isMock: Boolean(payload.is_mock),
    matches: (payload.matches ?? []).map((row: any) => ({
      charityId: String(row.charity_id), charityName: String(row.charity_name), location: String(row.location ?? ""),
      acceptedCategories: Array.isArray(row.accepted_categories) ? row.accepted_categories.map(String) : [],
      matchScore: Number(row.match_score ?? 0), matchReasons: Array.isArray(row.match_reasons) ? row.match_reasons.map(String) : [],
    })),
  };
}

export async function submitDonationRequest(donationId: number, requestedQuantity: number, notes: string) {
  if (mockMode()) {
    return { id: 9001, donationId, charityId: CHARITY_ID, charityName: mockProfile.name, requestedQuantity, matchScore: null, notes, status: "pending", createdAt: new Date().toISOString() } satisfies DonationRequest;
  }
  const payload = await apiFetch(`/api/v1/donations/${donationId}/requests`, {
    method: "POST", headers: headers(true), body: JSON.stringify({ charity_id: CHARITY_ID, requested_quantity: requestedQuantity, notes }),
  });
  return normalizeRequest(payload);
}

export async function fetchRequests(): Promise<DonationRequest[]> {
  if (mockMode()) return mockRequests;
  const payload = await apiFetch(`/api/v1/requests?charity_id=${CHARITY_ID}&limit=100`, { headers: headers() });
  return (payload.items ?? []).map(normalizeRequest);
}

export async function updateRequestStatus(requestId: number, status: "cancelled" | "collected", collectedQuantity?: number, notes?: string) {
  if (mockMode()) return { id: requestId, status };
  return apiFetch(`/api/v1/requests/${requestId}/status`, {
    method: "PATCH", headers: headers(true),
    body: JSON.stringify({ status, collected_quantity: collectedQuantity ?? null, notes: notes ?? null }),
  });
}

function normalizeProfile(row: any): CharityProfile { return { charityId: String(row.charity_id), name: String(row.name), location: String(row.location ?? ""), contactEmail: String(row.contact_email ?? ""), acceptedCategories: Array.isArray(row.accepted_categories) ? row.accepted_categories.map(String) : [] }; }
function normalizeDonation(row: any): DonationListing { return { id: Number(row.id), storeId: String(row.store_id), storeName: String(row.store_name ?? ""), storeLocation: String(row.store_location ?? ""), productId: String(row.product_id), productName: String(row.product_name), category: String(row.category ?? "General"), quantityListed: Number(row.quantity_listed ?? 0), quantityReserved: Number(row.quantity_reserved ?? 0), quantityRemaining: Number(row.quantity_remaining ?? 0), quantityCollected: Number(row.quantity_collected ?? 0), unitPrice: Number(row.unit_price ?? 0), expiryDate: String(row.expiry_date ?? ""), pickupWindow: String(row.pickup_window ?? ""), status: String(row.status ?? "available") as DonationListing["status"], createdAt: String(row.created_at ?? "") }; }
function normalizeRequest(row: any): DonationRequest { return { id: Number(row.id), donationId: Number(row.donation_id), charityId: String(row.charity_id), charityName: row.charity_name ? String(row.charity_name) : undefined, requestedQuantity: Number(row.requested_quantity ?? 0), matchScore: row.match_score == null ? null : Number(row.match_score), notes: row.notes == null ? null : String(row.notes), status: String(row.status ?? "pending") as DonationRequest["status"], createdAt: String(row.created_at ?? ""), updatedAt: row.updated_at ? String(row.updated_at) : undefined }; }

export const mockProfile: CharityProfile = { charityId: CHARITY_ID, name: "City Harvest Kitchen", location: "Downtown District", contactEmail: "ops@cityharvest.example", acceptedCategories: ["Dairy", "Produce", "Bakery", "Prepared Meals"] };
export const mockDonations: DonationListing[] = [
  { id: 4, storeId: "STORE-001", storeName: "FreshMart Central", storeLocation: "Downtown District", productId: "PROD-101", productName: "Greek Yogurt 500g", category: "Dairy", quantityListed: 15, quantityReserved: 5, quantityRemaining: 10, quantityCollected: 0, unitPrice: 3.5, expiryDate: "2026-12-12", pickupWindow: "2026-12-11 09:00-17:00", status: "partially_claimed", createdAt: "2026-12-10T03:00:00Z" },
  { id: 5, storeId: "STORE-002", storeName: "GreenGrocer North", storeLocation: "North District", productId: "PROD-205", productName: "Mixed Fresh Produce Box", category: "Produce", quantityListed: 20, quantityReserved: 0, quantityRemaining: 20, quantityCollected: 0, unitPrice: 8, expiryDate: "2026-12-13", pickupWindow: "2026-12-11 08:00-14:00", status: "available", createdAt: "2026-12-10T03:10:00Z" },
];
export const mockMatches: MatchCandidate[] = [{ charityId: CHARITY_ID, charityName: mockProfile.name, location: mockProfile.location, acceptedCategories: mockProfile.acceptedCategories, matchScore: 0.91, matchReasons: ["Category accepted by charity", "Mock recommendation for demo purposes"] }];
export const mockRequests: DonationRequest[] = [{ id: 12, donationId: 4, charityId: CHARITY_ID, charityName: mockProfile.name, requestedQuantity: 5, matchScore: 0.91, notes: "Refrigerated van available tomorrow morning.", status: "approved", createdAt: "2026-12-10T03:05:00Z", updatedAt: "2026-12-10T03:10:00Z" }];
