import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { DonationsManagementView } from "../donations-management-view";
import { RetailerProvider } from "../retailer-context";

describe("DonationsManagementView", () => {
  it("approves an incoming charity pickup request and creates a new donation listing", async () => {
    const user = userEvent.setup();
    render(
      <RetailerProvider initialMode="mock" initialStoreId="STORE-001">
        <DonationsManagementView />
      </RetailerProvider>
    );

    expect(
      await screen.findByText("City Harvest Kitchen")
    ).toBeInTheDocument();

    const approveButtons = screen.getAllByRole("button", {
      name: /approve pickup/i,
    });
    await user.click(approveButtons[0]);

    expect(
      await screen.findByText(
        /approved pickup request from city harvest kitchen/i
      )
    ).toBeInTheDocument();

    // Open New donation listing dialog and publish
    await user.click(
      screen.getByRole("button", { name: /new donation listing/i })
    );
    await user.type(screen.getByLabelText("SKU"), "PRD-3321");
    await user.type(
      screen.getByLabelText("Product name"),
      "Organic Strawberries 500g"
    );
    await user.click(
      screen.getByRole("button", { name: /publish donation/i })
    );

    expect(
      await screen.findByText(
        /published donation listing for 20 packs of organic strawberries 500g/i
      )
    ).toBeInTheDocument();
  });

  it("renders empty state when store has no donations or requests", async () => {
    render(
      <RetailerProvider initialMode="mock" initialStoreId="STORE-EMPTY">
        <DonationsManagementView />
      </RetailerProvider>
    );

    expect(
      await screen.findByText(/no active donations or charity requests/i)
    ).toBeInTheDocument();
  });
});
