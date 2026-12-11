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

  it("shows a 409 donation error in the dialog without a page-level load error", async () => {
    const user = userEvent.setup();
    const detail =
      "Requested donation quantity (18) exceeds available unallocated batch stock (17)";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) =>
        init?.method === "POST"
          ? new Response(
              JSON.stringify({ detail, error_code: "INSUFFICIENT_INVENTORY", errors: [] }),
              { status: 409, headers: { "Content-Type": "application/json" } }
            )
          : new Response(
              JSON.stringify([
                {
                  id: "1",
                  product_id: "PROD-1",
                  product_name: "Test Yogurt",
                  batch_id: "BATCH-2026-104A",
                  stock_quantity: 35,
                  expiry_date: "2099-01-01",
                  days_until_expiry: 3,
                },
              ]),
              { status: 200, headers: { "Content-Type": "application/json" } }
            )
      )
    );

    render(
      <RetailerProvider initialMode="live" initialStoreId="STORE-001">
        <InventoryOverviewView />
      </RetailerProvider>
    );

    await user.click(
      (await screen.findAllByRole("button", { name: /create donation/i }))[0]
    );
    await user.click(screen.getByRole("button", { name: /publish donation/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(detail);
    expect(screen.queryByText(/could not load/i)).not.toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
