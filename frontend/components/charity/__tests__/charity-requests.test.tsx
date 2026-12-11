import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../api/client", () => ({
  mockMode: () => true,
  fetchRequests: vi.fn(async () => [{
    id: 12,
    donationId: 4,
    charityId: "CHARITY-001",
    requestedQuantity: 5,
    matchScore: 0.91,
    notes: "Refrigerated van",
    status: "approved",
    createdAt: "2026-12-10T03:05:00Z",
  }]),
  updateRequestStatus: vi.fn(async () => ({ id: 12, status: "cancelled" })),
}));

import { CharityRequestsView } from "../charity-requests-view";

describe("CharityRequestsView", () => {
  it("renders approved request status", async () => {
    render(<CharityRequestsView />);
    expect(await screen.findByText(/Request #12/)).toBeInTheDocument();
    expect(screen.getByText("Approved — coordinate pickup with retailer")).toBeInTheDocument();
  });
});
