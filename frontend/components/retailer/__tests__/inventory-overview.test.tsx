import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InventoryOverviewView } from "../inventory-overview-view";
import { RetailerProvider } from "../retailer-context";

describe("InventoryOverviewView", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders inventory items and filters by search query and shelf-life urgency", async () => {
    const user = userEvent.setup();
    render(
      <RetailerProvider initialMode="mock" initialStoreId="STORE-001">
        <InventoryOverviewView />
      </RetailerProvider>
    );

    expect(
      await screen.findByRole("heading", { name: /inventory overview/i })
    ).toBeInTheDocument();

    expect(screen.getAllByText("Whole Pasture Milk 1L").length).toBeGreaterThan(
      0
    );
    expect(screen.getAllByText("Honeycrisp Apples 2kg").length).toBeGreaterThan(
      0
    );

    const searchInput = screen.getByLabelText(
      /search inventory by sku, product name, or batch/i
    );
    await user.type(searchInput, "PROD-102");

    expect(screen.getAllByText("Whole Pasture Milk 1L").length).toBeGreaterThan(
      0
    );
    expect(screen.queryByText("Honeycrisp Apples 2kg")).not.toBeInTheDocument();

    await user.clear(searchInput);
    const criticalPill = screen.getByRole("button", {
      name: /^critical \(< 24h\)/i,
    });
    await user.click(criticalPill);

    expect(criticalPill).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Honeycrisp Apples 2kg")).not.toBeInTheDocument();
  });

  it("renders empty state for an unpopulated store", async () => {
    render(
      <RetailerProvider initialMode="mock" initialStoreId="STORE-EMPTY">
        <InventoryOverviewView />
      </RetailerProvider>
    );

    expect(
      await screen.findByText(/no perishable lots tracked yet/i)
    ).toBeInTheDocument();
  });

  it("renders error state when live API fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("Network down"))
    );

    render(
      <RetailerProvider initialMode="live" initialStoreId="STORE-001">
        <InventoryOverviewView />
      </RetailerProvider>
    );

    expect(
      await screen.findByText(/could not load store inventory/i)
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /use mock data/i })
    ).toBeInTheDocument();
  });
});
