import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchForecastsAndSurplus } from "../api/client";
import type { ForecastPoint } from "../api/types";
import { ForecastChart, getForecastPointKey } from "../forecast-chart";

describe("ForecastChart", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders multiple products sharing Dec 12 and Dec 18 forecast dates without duplicate-key warnings", async () => {
    const user = userEvent.setup();
    const errorSpy = vi.spyOn(console, "error");

    const points: ForecastPoint[] = [
      {
        id: "101",
        productId: "PROD-101",
        batchId: "BATCH-101A",
        date: "2026-12-12",
        label: "PROD-101",
        projectedDemand: 10,
        onHandStock: 45,
        projectedSurplus: 35,
      },
      {
        id: "102",
        productId: "PROD-102",
        batchId: "BATCH-102A",
        date: "2026-12-12",
        label: "PROD-102",
        projectedDemand: 12,
        onHandStock: 30,
        projectedSurplus: 18,
      },
      {
        id: "103",
        productId: "PROD-103",
        batchId: "BATCH-103A",
        date: "2026-12-18",
        label: "PROD-103",
        projectedDemand: 14,
        onHandStock: 36,
        projectedSurplus: 22,
      },
      {
        id: "104",
        productId: "PROD-104",
        batchId: "BATCH-104A",
        date: "2026-12-18",
        label: "PROD-104",
        projectedDemand: 8,
        onHandStock: 24,
        projectedSurplus: 16,
      },
    ];

    render(<ForecastChart points={points} horizonDays={7} />);

    const dupKeyErrors = errorSpy.mock.calls
      .flat()
      .map(String)
      .filter((msg) => /same key/i.test(msg));
    expect(dupKeyErrors).toEqual([]);

    expect(screen.getByRole("button", { name: "PROD-101 (BATCH-101A)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "PROD-102 (BATCH-102A)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "PROD-103 (BATCH-103A)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "PROD-104 (BATCH-104A)" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "PROD-104 (BATCH-104A)" }));
    expect(screen.getByText(/16 units/i)).toBeInTheDocument();
  });

  it("renders multiple batches of the same product on the same date without duplicate-key warnings", async () => {
    const user = userEvent.setup();
    const errorSpy = vi.spyOn(console, "error");

    const points: ForecastPoint[] = [
      {
        productId: "PROD-101",
        batchId: "BATCH-101A",
        date: "2026-12-12",
        label: "PROD-101",
        projectedDemand: 15,
        onHandStock: 40,
        projectedSurplus: 25,
      },
      {
        productId: "PROD-101",
        batchId: "BATCH-101B",
        date: "2026-12-12",
        label: "PROD-101",
        projectedDemand: 5,
        onHandStock: 18,
        projectedSurplus: 13,
      },
    ];

    expect(getForecastPointKey(points[0])).not.toBe(getForecastPointKey(points[1]));

    render(<ForecastChart points={points} horizonDays={7} />);

    const dupKeyErrors = errorSpy.mock.calls
      .flat()
      .map(String)
      .filter((msg) => /same key/i.test(msg));
    expect(dupKeyErrors).toEqual([]);

    await user.click(screen.getByRole("button", { name: "PROD-101 (BATCH-101B)" }));
    expect(screen.getByText(/13 units/i)).toBeInTheDocument();
  });

  it("preserves selection across forecast updates and resets cleanly when switching products", async () => {
    const user = userEvent.setup();

    const initialProductPoints: ForecastPoint[] = [
      {
        id: "201",
        productId: "PROD-101",
        batchId: "BATCH-A",
        date: "2026-12-12",
        label: "PROD-101",
        projectedDemand: 10,
        onHandStock: 30,
        projectedSurplus: 20,
      },
      {
        id: "202",
        productId: "PROD-101",
        batchId: "BATCH-B",
        date: "2026-12-18",
        label: "PROD-101",
        projectedDemand: 5,
        onHandStock: 19,
        projectedSurplus: 14,
      },
    ];

    const { rerender } = render(
      <ForecastChart points={initialProductPoints} horizonDays={7} />
    );

    const batchBBtn = screen.getByRole("button", { name: "PROD-101 (BATCH-B)" });
    await user.click(batchBBtn);
    expect(batchBBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/14 units/i)).toBeInTheDocument();

    // Update forecast data with an extra prepended point and updated quantities for id=202
    const refreshedPoints: ForecastPoint[] = [
      {
        id: "200",
        productId: "PROD-101",
        batchId: "BATCH-EARLY",
        date: "2026-12-11",
        label: "PROD-101",
        projectedDemand: 8,
        onHandStock: 16,
        projectedSurplus: 8,
      },
      initialProductPoints[0],
      {
        ...initialProductPoints[1],
        projectedSurplus: 11,
      },
    ];

    rerender(<ForecastChart points={refreshedPoints} horizonDays={14} />);
    expect(screen.getByRole("button", { name: "PROD-101 (BATCH-B)" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByText(/11 units/i)).toBeInTheDocument();

    // Switch to a different product's forecast set -> selection resets cleanly to the first point
    const otherProductPoints: ForecastPoint[] = [
      {
        id: "301",
        productId: "PROD-204",
        batchId: "BATCH-C",
        date: "2026-12-12",
        label: "PROD-204",
        projectedDemand: 4,
        onHandStock: 18,
        projectedSurplus: 14,
      },
    ];

    rerender(<ForecastChart points={otherProductPoints} horizonDays={7} />);
    expect(screen.getByRole("button", { name: "PROD-204 (BATCH-C)" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByText(/14 units/i)).toBeInTheDocument();
  });

  it("maps backend ForecastItem IDs, product_id, and batch_id onto ForecastPoint", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            total: 2,
            items: [
              {
                id: 501,
                store_id: "STORE-001",
                product_id: "PROD-101",
                product_name: "Greek Yogurt 500g",
                batch_id: "BATCH-101A",
                stock_quantity: 40,
                expiry_date: "2026-12-12",
                predicted_surplus_qty: 25,
                confidence_score: 0.85,
                forecast_horizon_days: 7,
                model_version: "rf-demand-v1",
                status: "pending_review",
                generated_at: "2026-12-11T00:00:00Z",
              },
              {
                id: 502,
                store_id: "STORE-001",
                product_id: "PROD-102",
                product_name: "Whole Milk 1L",
                batch_id: "BATCH-102A",
                stock_quantity: 30,
                expiry_date: "2026-12-12",
                predicted_surplus_qty: 12,
                confidence_score: 0.82,
                forecast_horizon_days: 7,
                model_version: "rf-demand-v1",
                status: "pending_review",
                generated_at: "2026-12-11T00:00:00Z",
              },
            ],
          }),
          { status: 200 }
        )
      )
    );

    const { points } = await fetchForecastsAndSurplus("STORE-001", 7, "live");
    expect(points).toHaveLength(2);
    expect(points[0]).toMatchObject({
      id: "501",
      productId: "PROD-101",
      batchId: "BATCH-101A",
      date: "2026-12-12",
    });
    expect(points[1]).toMatchObject({
      id: "502",
      productId: "PROD-102",
      batchId: "BATCH-102A",
      date: "2026-12-12",
    });
  });
});
