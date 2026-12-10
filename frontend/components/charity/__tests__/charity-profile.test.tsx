import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api/client", () => ({
  fetchCharityProfile: vi.fn(async () => ({
    charityId: "CHARITY-001",
    name: "City Harvest Kitchen",
    location: "Downtown",
    contactEmail: "test@example.com",
    acceptedCategories: ["Dairy"],
  })),
}));

import { CharityProfileView } from "../charity-profile-view";

describe("CharityProfileView", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders the demo charity profile", async () => {
    render(<CharityProfileView />);
    expect(await screen.findByText("City Harvest Kitchen")).toBeInTheDocument();
  });

  it("explains that preference persistence is browser-local", async () => {
    render(<CharityProfileView />);
    expect(await screen.findByText(/Preferences are saved only in this browser/)).toBeInTheDocument();
  });

  it("allows a preference to be selected and saved", async () => {
    render(<CharityProfileView />);
    fireEvent.click(await screen.findByRole("button", { name: "Produce" }));
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    expect(screen.getByRole("status")).toHaveTextContent("Preferences saved on this browser.");
    expect(JSON.parse(window.localStorage.getItem("foodloop-charity-preferences") ?? "[]")).toContain("Produce");
  });
});
