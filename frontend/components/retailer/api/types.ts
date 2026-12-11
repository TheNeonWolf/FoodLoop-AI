// Provisional types aligned to expected /api/v1 endpoints.
// Reconcile exact field names against docs/API_CONTRACT.md once repository access is available.
// Do not treat this file as a second API contract.

export type OperatorRole = "retailer" | "caterer";

export type DataMode = "mock" | "live";

export type PreviewState = "default" | "loading" | "empty" | "error";

export interface RetailerStore {
  id: string;
  code: string;
  name: string;
  region: string;
  managerName: string;
  role: string;
  isBlankDemo?: boolean;
}

export type InventoryUrgency =
  | "critical"
  | "expiring_soon"
  | "healthy"
  | "long_shelf";

export type StorageType = "chilled" | "frozen" | "ambient";

export interface InventoryItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  batchCode: string;
  quantity: number;
  unit: string;
  unitCost: number;
  expiryDate: string;
  hoursToExpiry: number;
  urgency: InventoryUrgency;
  storageType: StorageType;
  status: "in_stock" | "earmarked_donation" | "marked_down";
}

export interface ImportValidationError {
  row: number;
  field: string;
  value: string;
  message: string;
  suggestion?: string;
  sheet?: string;
  errorCode?: string;
}

export interface SheetImportSummary {
  totalRows: number;
  importedCount: number;
  updatedCount: number;
  errorCount: number;
  skippedDuplicates?: number;
}

export interface InventoryImportSummary {
  importId: string;
  fileName: string;
  uploadedAt: string;
  status: "completed" | "completed_with_errors" | "failed";
  totalRows: number;
  importedCount: number;
  updatedCount: number;
  errorCount: number;
  skippedDuplicates?: number;
  salesSummary?: SheetImportSummary;
  errors: ImportValidationError[];
  source: "api" | "mock";
}

export interface ForecastPoint {
  id?: string;
  productId?: string;
  batchId?: string;
  date: string;
  label: string;
  projectedDemand: number;
  onHandStock: number;
  projectedSurplus: number;
}

export type RecommendationAction = "donate" | "markdown" | "monitor";

export type RiskLevel = "high" | "medium" | "low";

export interface SurplusRecommendation {
  id: string;
  sku: string;
  productName: string;
  category: string;
  batchCode: string;
  expiryDate?: string;
  projectedDemandQty?: number;
  projectedSurplusQty: number;
  unit: string;
  hoursToExpiry: number;
  riskLevel?: RiskLevel;
  recommendedAction: RecommendationAction;
  confidence: number;
  estimatedWasteKg: number;
  estimatedValue: number;
  rationale: string;
  status: "pending" | "accepted" | "dismissed";
}

export interface PurchasingRecommendation {
  id: string;
  sku: string;
  productName: string;
  currentStock: number;
  projectedDemand: number;
  suggestedAdjustment: string;
  rationale: string;
}

export interface DonationListing {
  id: string;
  sku: string;
  productName: string;
  quantity: number;
  quantityReserved?: number;
  quantityRemaining?: number;
  quantityCollected?: number;
  unit: string;
  expiryDate: string;
  pickupWindowStart: string;
  pickupWindowEnd: string;
  storageRequirement: StorageType;
  status: "active" | "scheduled" | "completed" | "cancelled";
  notes?: string;
  createdAt: string;
}

export interface DonationRequest {
  id: string;
  donationId: string;
  charityName: string;
  charityContact: string;
  productName: string;
  requestedQty: number;
  unit: string;
  proposedPickupWindow: string;
  status: "pending" | "approved" | "declined" | "picked_up";
  notes?: string;
  declineReason?: string;
  requestedAt: string;
}

export interface CreateDonationPayload {
  storeId: string;
  sku: string;
  productName: string;
  batchId?: string;
  forecastId?: number;
  quantity: number;
  unit: string;
  expiryDate: string;
  pickupWindowStart: string;
  pickupWindowEnd: string;
  storageRequirement: StorageType;
  notes?: string;
}

export interface ForecastsAndSurplusResponse {
  points: ForecastPoint[];
  recommendations: SurplusRecommendation[];
}

export interface DonationsAndRequestsResponse {
  listings: DonationListing[];
  requests: DonationRequest[];
}

export interface CharityMatchCandidate {
  charityId: string;
  charityName: string;
  location: string;
  acceptedCategories: string[];
  matchScore: number;
  matchReasons: string[];
  distanceLabel?: string;
  capacityFit?: string;
}

export interface CharityMatchesResponse {
  donationId?: number;
  modelVersion: string;
  isMock: boolean;
  matches: CharityMatchCandidate[];
}
