import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ForecastsSurplusView } from "../forecasts-surplus-view";
import { RetailerProvider } from "../retailer-context";

describe("ForecastsSurplusView", () => {
  it("renders forecast chart, switches horizon, and accepts a donation recommendation", async () => {
    const user = userEvent.setup();
    render(
      <RetailerProvider initialMode="mock" initialStoreId="STORE-001">
        <ForecastsSurplusView />
      </RetailerProvider>
    );

    expect(
      await screen.findByRole("img", {
        name: /projected demand versus on-hand stock over 7 days/i,
      })
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "14 days" }));
    expect(
      screen.getByRole("img", {
        name: /projected demand versus on-hand stock over 14 days/i,
      })
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /run forecast/i }));
    expect(
      await screen.findByText(/generated 4 surplus predictions/i)
    ).toBeInTheDocument();

    expect(
      screen.getByText(/food safety verification required/i)
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: /purchasing & production recommendations/i,
      })
    ).toBeInTheDocument();

    const createOfferButtons = screen.getAllByRole("button", {
      name: /create donation offer/i,
    });
    await user.click(createOfferButtons[0]);

    expect(
      await screen.findByText(/created donation offer for/i)
    ).toBeInTheDocument();
  });

  it("renders empty state for blank demo store", async () => {
    render(
      <RetailerProvider initialMode="mock" initialStoreId="STORE-EMPTY">
        <ForecastsSurplusView />
      </RetailerProvider>
    );

    expect(
      await screen.findByText(/no forecast data available yet/i)
    ).toBeInTheDocument();
  });
});
