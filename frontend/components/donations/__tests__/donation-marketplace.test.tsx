import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const base = {
  storeId: "STORE-001",
  storeName: "FreshMart Central",
  storeLocation: "Downtown District",
  unitPrice: 3.5,
  quantityReserved: 5,
  quantityCollected: 0,
  createdAt: "2026-12-10T03:00:00Z",
};

vi.mock("@/components/charity/api/client", () => ({
  fetchDonations: vi.fn(async () => [
    { ...base, id: 4, productId: "PROD-101", productName: "Greek Yogurt 500g", category: "Dairy", quantityListed: 15, quantityRemaining: 10, expiryDate: "2026-12-12", pickupWindow: "2026-12-11 09:00-17:00", status: "partially_claimed" },
    { ...base, id: 5, productId: "PROD-102", productName: "Sourdough Loaf", category: "Bakery", quantityListed: 8, quantityRemaining: 8, expiryDate: "2026-12-20", pickupWindow: "2026-12-11 09:00-17:00", status: "available" },
  ]),
}));

import { DonationMarketplace } from "../donation-marketplace";

describe("DonationMarketplace", () => {
  it("renders available donations and expiry details", async () => {
    render(<DonationMarketplace />);
    expect(await screen.findByText("Greek Yogurt 500g")).toBeInTheDocument();
    expect(screen.getByText("2026-12-12")).toBeInTheDocument();
    expect(screen.getAllByText(/Pickup:/)).toHaveLength(2);
    expect(screen.getByText("2 available")).toBeInTheDocument();
  });

  it("links to the donation detail page", async () => {
    render(<DonationMarketplace />);
    expect(await screen.findByRole("link", { name: /View listing Greek Yogurt 500g/ })).toHaveAttribute("href", "/charity/donations/4");
  });

  it("filters cards by product name from the search box", async () => {
    render(<DonationMarketplace />);
    await screen.findByText("Greek Yogurt 500g");
    fireEvent.change(screen.getByLabelText("Search listings"), { target: { value: "sourdough" } });
    expect(screen.queryByText("Greek Yogurt 500g")).not.toBeInTheDocument();
    expect(screen.getByText("Sourdough Loaf")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Search listings"), { target: { value: "zzz" } });
    expect(screen.getByText("No listings right now")).toBeInTheDocument();
  });
});

describe("expiry and quantity display", () => {
  it("shows days left with warning tone and x of y left", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 11, 9, 0, 0));
    try {
      render(<DonationMarketplace />);
      expect(await screen.findByText("1 day")).toBeInTheDocument();
      expect(screen.getByText("10 of 15 left")).toBeInTheDocument();
      expect(screen.getAllByTestId("expiry-countdown")[0].className).toMatch(/text-urgency-soon/);
    } finally { vi.useRealTimers(); }
  });
});
