import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { DemoEntryView } from "../demo-entry-view";
import { RetailerProvider } from "../retailer-context";

describe("DemoEntryView", () => {
  it("renders demo entry heading, backend integration notice, and store switcher", () => {
    render(
      <RetailerProvider initialMode="mock">
        <DemoEntryView />
      </RetailerProvider>
    );

    expect(
      screen.getByRole("heading", { name: /retailer shift console/i })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/backend integration status/i)
    ).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: /freshmart central/i })
    ).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByRole("link", { name: /open inventory overview/i })
    ).toHaveAttribute("href", "/retailer/inventory");
    expect(
      screen.getByRole("link", { name: /upload inventory file/i })
    ).toHaveAttribute("href", "/retailer/upload");
  });

  it("updates shift readiness snapshot when switching store profiles", async () => {
    const user = userEvent.setup();
    render(
      <RetailerProvider initialMode="mock">
        <DemoEntryView />
      </RetailerProvider>
    );

    const emptyStoreRadio = screen.getByRole("radio", {
      name: /harbor fresh/i,
    });
    await user.click(emptyStoreRadio);

    expect(emptyStoreRadio).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByText(/new store onboarding profile/i)
    ).toBeInTheDocument();
  });
});
