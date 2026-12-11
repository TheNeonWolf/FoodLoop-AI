import React, { Suspense, act } from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CharityShell } from "@/components/charity/charity-shell";
import { DemoEntryView } from "../demo-entry-view";
import { RetailerProvider } from "../retailer-context";
import { RetailerShell } from "../retailer-shell";

vi.mock("next/navigation", () => ({
  usePathname: () => "/retailer",
}));

describe("Clean hydration behavior", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("hydrates RetailerProvider + RetailerShell + DemoEntryView without mismatch warnings", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ items: [], total: 0 }), { status: 200 }))
    );

    const tree = (
      <RetailerProvider>
        <RetailerShell>
          <DemoEntryView />
        </RetailerShell>
      </RetailerProvider>
    );

    const ssrHtml = renderToString(tree);
    expect(ssrHtml).toContain('href="#retailer-main-content"');
    expect(ssrHtml).toContain("Skip to main content");

    const container = document.createElement("div");
    container.innerHTML = ssrHtml;
    document.body.appendChild(container);

    const recoverableErrors: unknown[] = [];
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    let root: ReturnType<typeof hydrateRoot> | null = null;
    await act(async () => {
      root = hydrateRoot(container, tree, {
        onRecoverableError: (err) => {
          recoverableErrors.push(err);
        },
      });
    });

    const hydrationErrors = errorSpy.mock.calls
      .flat()
      .map(String)
      .filter((msg) => /hydrat|mismatch|did not match/i.test(msg));

    expect(recoverableErrors).toEqual([]);
    expect(hydrationErrors).toEqual([]);

    await act(async () => {
      root?.unmount();
    });
  });

  it("hydrates CharityShell and streaming metadata hidden container cleanly without DOM mutation", async () => {
    const tree = (
      <>
        <div hidden={true}>
          <Suspense fallback={null} />
        </div>
        <CharityShell>
          <div>Marketplace</div>
        </CharityShell>
      </>
    );

    const ssrHtml = renderToString(tree);
    expect(ssrHtml).toContain('<div hidden="">');

    const container = document.createElement("div");
    container.innerHTML = ssrHtml;
    document.body.appendChild(container);

    const recoverableErrors: unknown[] = [];
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    let root: ReturnType<typeof hydrateRoot> | null = null;
    await act(async () => {
      root = hydrateRoot(container, tree, {
        onRecoverableError: (err) => {
          recoverableErrors.push(err);
        },
      });
    });

    const hydrationErrors = errorSpy.mock.calls
      .flat()
      .map(String)
      .filter((msg) => /hydrat|mismatch|did not match/i.test(msg));

    expect(recoverableErrors).toEqual([]);
    expect(hydrationErrors).toEqual([]);

    await act(async () => {
      root?.unmount();
    });
  });
});
