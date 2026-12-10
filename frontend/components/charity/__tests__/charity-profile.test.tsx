import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../api/client", () => ({
  mockMode: () => true,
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
  it("renders the demo charity profile", async () => {
    render(<CharityProfileView />);
    expect(await screen.findByText("City Harvest Kitchen")).toBeInTheDocument();
  });

  it("labels preference saving as session-only in mock mode", async () => {
    render(<CharityProfileView />);
    expect(await screen.findByText(/Preference changes are local/)).toBeInTheDocument();
  });
});
