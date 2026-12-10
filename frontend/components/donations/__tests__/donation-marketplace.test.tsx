import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/charity/api/client", () => ({
  fetchDonations: vi.fn(async () => [
    {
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
    },
  ]),
}));

import { DonationMarketplace } from "../donation-marketplace";

describe("DonationMarketplace", () => {
  it("renders available donations and expiry details", async () => {
    render(<DonationMarketplace />);
    expect(await screen.findByText("Greek Yogurt 500g")).toBeInTheDocument();
    expect(screen.getByText(/Expires 2026-12-12/)).toBeInTheDocument();
    expect(screen.getByText(/Pickup:/)).toBeInTheDocument();
  });

  it("provides a link to the donation detail page", async () => {
    render(<DonationMarketplace />);
    expect(await screen.findByRole("link", { name: "View & request" })).toHaveAttribute(
      "href",
      "/donations/4"
    );
  });
});
