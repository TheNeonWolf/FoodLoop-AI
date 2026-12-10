export interface CharityProfile {
  charityId: string;
  name: string;
  location: string;
  contactEmail: string;
  acceptedCategories: string[];
}

export type DonationStatus = "available" | "partially_claimed" | "claimed" | "completed" | "cancelled";

export interface DonationListing {
  id: number;
  storeId: string;
  storeName: string;
  storeLocation: string;
  productId: string;
  productName: string;
  category: string;
  quantityListed: number;
  quantityReserved: number;
  quantityRemaining: number;
  quantityCollected: number;
  unitPrice: number;
  expiryDate: string;
  pickupWindow: string;
  status: DonationStatus;
  createdAt: string;
}

export interface MatchCandidate {
  charityId: string;
  charityName: string;
  location: string;
  acceptedCategories: string[];
  matchScore: number;
  matchReasons: string[];
}

export type RequestStatus = "pending" | "approved" | "rejected" | "cancelled" | "collected";

export interface DonationRequest {
  id: number;
  donationId: number;
  charityId: string;
  charityName?: string;
  requestedQuantity: number;
  matchScore: number | null;
  notes: string | null;
  status: RequestStatus;
  createdAt: string;
  updatedAt?: string;
}
