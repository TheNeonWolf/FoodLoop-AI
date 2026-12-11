import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

let mockPath = "/charity";
vi.mock("next/navigation", () => ({ usePathname: () => mockPath }));

import { CharityShell } from "../charity-shell";

function active(name: string) {
  return screen.getAllByRole("link", { name }).map((link) => link.getAttribute("aria-current"));
}

describe("CharityShell navigation", () => {
  beforeEach(() => { mockPath = "/charity"; });

  it("marks Marketplace active on /charity", () => {
    render(<CharityShell>x</CharityShell>);
    expect(active("Marketplace")).toEqual(["page", "page"]);
    expect(active("My requests")).toEqual([null, null]);
  });

  it("marks Marketplace active on a listing detail page", () => {
    mockPath = "/charity/donations/1";
    render(<CharityShell>x</CharityShell>);
    expect(active("Marketplace")).toEqual(["page", "page"]);
  });

  it("does not mark Marketplace active on /charity/requests", () => {
    mockPath = "/charity/requests";
    render(<CharityShell>x</CharityShell>);
    expect(active("Marketplace")).toEqual([null, null]);
    expect(active("My requests")).toEqual(["page", "page"]);
  });
});
