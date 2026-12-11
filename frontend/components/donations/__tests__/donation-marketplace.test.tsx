import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/charity/api/client", () => ({
  fetchDonations: vi.fn(async () => [{
    id: 4,
    storeId: "STORE-001",
    storeName: "FreshMart Central",
    storeLocation: "Downtown District",
    productId: "PROD-101",
    productName: "Greek Yogurt 500g",
    category: "Dairy",
    quantityListed: 15,
    quantityReserved: 5,
    quantityRemaining: 10,
    quantityCollected: 0,
    unitPrice: 3.5,
    expiryDate: "2026-12-12",
    pickupWindow: "2026-12-11 09:00-17:00",
    status: "partially_claimed",
    createdAt: "2026-12-10T03:00:00Z",
  }]),
}));

import { DonationMarketplace } from "../donation-marketplace";

describe("DonationMarketplace", () => {
  it("renders available donations and expiry details", async () => {
    render(<DonationMarketplace />);
    expect(await screen.findByText("Greek Yogurt 500g")).toBeInTheDocument();
    expect(screen.getByText(/Expires 2026-12-12/)).toBeInTheDocument();
    expect(screen.getByText(/Pickup:/)).toBeInTheDocument();
  });

  it("links to the donation detail page", async () => {
    render(<DonationMarketplace />);
    expect(await screen.findByRole("link", { name: /View and request Greek Yogurt 500g/ })).toHaveAttribute("href", "/donations/4");
  });
});

describe("expiry and quantity display", () => {
  it("shows relative expiry with warning style and x of y left", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 11, 9, 0, 0));
    try {
      render(<DonationMarketplace />);
      expect(await screen.findByText(/expires tomorrow/)).toBeInTheDocument();
      expect(screen.getByText("10 of 15 left")).toBeInTheDocument();
      expect(screen.getByText(/Expires 2026-12-12/).parentElement?.className).toMatch(/text-urgency-soon/);
    } finally { vi.useRealTimers(); }
  });
});
