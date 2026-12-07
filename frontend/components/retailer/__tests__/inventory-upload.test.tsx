import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InventoryUploadView } from "../inventory-upload-view";
import { RetailerProvider } from "../retailer-context";

describe("InventoryUploadView", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("uploads .csv via POST /api/v1/inventory/import with multipart/form-data and renders summary + validation errors", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          import_id: "IMP-9921",
          file_name: "stock.csv",
          status: "completed_with_errors",
          total_rows: 10,
          imported_count: 8,
          updated_count: 1,
          error_count: 1,
          errors: [
            {
              row: 4,
              field: "quantity",
              value: "-5",
              message: "Quantity must be non-negative.",
              suggestion: "Enter 0 or a positive integer.",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <RetailerProvider initialMode="live">
        <InventoryUploadView />
      </RetailerProvider>
    );

    const fileInput = screen.getByLabelText(
      /choose \.xlsx or \.csv inventory file/i
    ) as HTMLInputElement;
    const csvFile = new File(["sku,quantity\nGRN-1,10"], "stock.csv", {
      type: "text/csv",
    });

    await user.upload(fileInput, csvFile);
    await user.click(
      screen.getByRole("button", { name: /upload and validate/i })
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(calledUrl).toContain("/api/v1/inventory/import");
    expect(calledInit.method).toBe("POST");
    expect(calledInit.body).toBeInstanceOf(FormData);
    const body = calledInit.body as FormData;
    expect(body.get("file")).toBeInstanceOf(File);
    expect(body.get("store_id")).toBe("STORE-001");
    expect(calledInit.headers).toBeUndefined();

    expect(
      await screen.findByText(/import completed with validation errors/i)
    ).toBeInTheDocument();
    expect(screen.getByText("IMP-9921")).toBeInTheDocument();
    expect(
      screen.getByText("Quantity must be non-negative.")
    ).toBeInTheDocument();
  });

  it("rejects unsupported file extensions without calling fetch", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(
      <RetailerProvider initialMode="live">
        <InventoryUploadView />
      </RetailerProvider>
    );

    const fileInput = screen.getByLabelText(
      /choose \.xlsx or \.csv inventory file/i
    ) as HTMLInputElement;
    const badFile = new File(["hello"], "notes.pdf", {
      type: "application/pdf",
    });

    fireEvent.change(fileInput, { target: { files: [badFile] } });

    expect(
      await screen.findByText(/unsupported file "notes\.pdf"/i)
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("renders error alert when upload fails in live mode", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("Connection refused"))
    );

    render(
      <RetailerProvider initialMode="live">
        <InventoryUploadView />
      </RetailerProvider>
    );

    const fileInput = screen.getByLabelText(
      /choose \.xlsx or \.csv inventory file/i
    ) as HTMLInputElement;
    const csvFile = new File(["sku\nGRN-1"], "stock.csv", { type: "text/csv" });

    await user.upload(fileInput, csvFile);
    await user.click(
      screen.getByRole("button", { name: /upload and validate/i })
    );

    expect(
      await screen.findByText(/import request failed/i)
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /retry request/i })
    ).toBeInTheDocument();
  });
});
