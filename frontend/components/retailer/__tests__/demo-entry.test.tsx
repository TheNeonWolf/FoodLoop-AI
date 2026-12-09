import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { DemoEntryView } from "../demo-entry-view";
import { RetailerProvider } from "../retailer-context";

describe("DemoEntryView (AI Surplus Hub)", () => {
  it("renders 3-column inspection layout, telemetry cards, and recent batches feed", async () => {
    render(
      <RetailerProvider initialMode="mock" initialStoreId="STORE-001">
        <DemoEntryView />
      </RetailerProvider>
    );

    expect(
      await screen.findByRole("heading", { name: /ai surplus hub/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /batch & surplus overview/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /surplus & recovery overview/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: /charity matching & pickup window/i,
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /recent batches/i })
    ).toBeInTheDocument();
  });

  it("requires food-safety checkbox before approving donation and switches batches on click", async () => {
    const user = userEvent.setup();
    render(
      <RetailerProvider initialMode="mock" initialStoreId="STORE-001">
        <DemoEntryView />
      </RetailerProvider>
    );

    const approveBtn = await screen.findByRole("button", {
      name: /approve donation/i,
    });
    expect(approveBtn).toBeDisabled();

    // Switch to Greek Yogurt batch in Recent Batches
    const yogurtBtn = screen.getByRole("button", {
      name: /greek yogurt 500g/i,
    });
    await user.click(yogurtBtn);

    expect(
      await screen.findByRole("heading", { name: /greek yogurt 500g/i })
    ).toBeInTheDocument();

    // Check mandatory food safety verification
    const safetyCheckbox = screen.getByRole("checkbox", {
      name: /human food-safety check/i,
    });
    await user.click(safetyCheckbox);

    const activeApproveBtn = screen.getByRole("button", {
      name: /approve donation/i,
    });
    expect(activeApproveBtn).toBeEnabled();

    await user.click(activeApproveBtn);
    await user.click(
      screen.getByRole("button", { name: /publish donation/i })
    );

    expect(
      await screen.findByText(/approved donation listing:/i)
    ).toBeInTheDocument();
  });

  it("renders empty state when store has no batches", async () => {
    render(
      <RetailerProvider initialMode="mock" initialStoreId="STORE-EMPTY">
        <DemoEntryView />
      </RetailerProvider>
    );

    expect(
      await screen.findByText(/no batches imported for this store/i)
    ).toBeInTheDocument();
  });
});
