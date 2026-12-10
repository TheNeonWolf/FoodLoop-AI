import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/charity/api/client", () => ({
  fetchDonation: vi.fn(async () => ({
    id: 4,
    storeId: "STORE-001",
    storeName: "FreshMart Central",
    storeLocation: "Downtown",
    productId: "PROD-101",
    productName: "Greek Yogurt 500g",
    category: "Dairy",
    quantityListed: 15,
    quantityReserved: 5,
    quantityRemaining: 10,
    quantityCollected: 0,
    unitPrice: 3.5,
    expiryDate: "2026-12-12",
    pickupWindow: "09:00-17:00",
    status: "partially_claimed",
    createdAt: "2026-12-10T03:00:00Z",
  })),
  fetchMatches: vi.fn(async () => ({
    isMock: true,
    matches: [{
      charityId: "CHARITY-001",
      charityName: "City Harvest Kitchen",
      location: "Downtown",
      acceptedCategories: ["Dairy"],
      matchScore: 0.91,
      matchReasons: ["Category accepted"],
    }],
  })),
  mockMode: () => true,
  submitDonationRequest: vi.fn(async () => ({})),
}));

import { DonationDetailView } from "../donation-detail-view";

describe("DonationDetailView", () => {
  it("shows expiry and pickup information", async () => {
    render(<DonationDetailView donationId={4} />);
    expect(await screen.findByText("Greek Yogurt 500g")).toBeInTheDocument();
    expect(screen.getByText("2026-12-12")).toBeInTheDocument();
    expect(screen.getByText("09:00-17:00")).toBeInTheDocument();
  });

  it("shows advisory mock matching copy", async () => {
    render(<DonationDetailView donationId={4} />);
    expect(await screen.findByText(/Advisory mock match/)).toBeInTheDocument();
  });
});
