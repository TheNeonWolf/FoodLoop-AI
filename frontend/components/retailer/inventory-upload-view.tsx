"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Search,
  UploadCloud,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ApiClientError, uploadInventoryFile } from "./api/client";
import { SAMPLE_INVENTORY_CSV } from "./api/mock-data";
import type { InventoryImportSummary } from "./api/types";
import { useRetailer } from "./retailer-context";
import {
  RetailerEmptyState,
  RetailerErrorState,
  RetailerLoadingState,
} from "./state-views";

const ACCEPTED_EXTENSIONS = [".csv", ".xlsx"];
const MAX_FILE_BYTES = 10 * 1024 * 1024;

const EXPECTED_COLUMNS = [
  { name: "store_id", req: "Required", example: "STORE-001" },
  { name: "product_id", req: "Required", example: "PROD-101" },
  { name: "product_name", req: "Required", example: "Greek Yogurt 500g" },
  { name: "category", req: "Required", example: "Dairy" },
  { name: "batch_id", req: "Required", example: "BATCH-2026-01" },
  { name: "stock_quantity", req: "Required (int >= 0)", example: "45" },
  { name: "expiry_date", req: "Required (YYYY-MM-DD)", example: "2026-12-10" },
  { name: "unit_price", req: "Required (>= 0)", example: "3.50" },
];

function validateSelectedFile(file: File): string | null {
  const lower = file.name.toLowerCase();
  const hasValidExtension = ACCEPTED_EXTENSIONS.some((ext) =>
    lower.endsWith(ext)
  );
  if (!hasValidExtension) {
    return `Unsupported file "${file.name}". Upload a .csv or .xlsx spreadsheet.`;
  }
  if (file.size > MAX_FILE_BYTES) {
    return `File "${file.name}" exceeds the 10 MB upload limit.`;
  }
  return null;
}

export function InventoryUploadView() {
  const {
    activeStore,
    dataMode,
    setDataMode,
    previewState,
    setPreviewState,
    lastImportSummary,
    setLastImportSummary,
  } = useRetailer();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewHeaders, setPreviewHeaders] = useState<string[]>([]);
  const [previewRows, setPreviewRows] = useState<string[][]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [simulateErrors, setSimulateErrors] = useState(false);

  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [summary, setSummary] = useState<InventoryImportSummary | null>(
    lastImportSummary
  );
  const [errorSearch, setErrorSearch] = useState("");

  const filteredErrors = useMemo(() => {
    if (!summary) return [];
    const term = errorSearch.trim().toLowerCase();
    if (!term) return summary.errors;
    return summary.errors.filter(
      (err) =>
        err.field.toLowerCase().includes(term) ||
        err.message.toLowerCase().includes(term) ||
        err.value.toLowerCase().includes(term) ||
        String(err.row).includes(term)
    );
  }, [summary, errorSearch]);

  if (previewState === "loading") {
    return <RetailerLoadingState label="Uploading inventory spreadsheet" rows={4} />;
  }

  if (previewState === "error") {
    return (
      <RetailerErrorState
        title="Inventory import failed"
        message="POST /api/v1/inventory/import returned HTTP 500 while parsing the uploaded workbook. Verify column headers and retry."
        onRetry={() => setPreviewState("default")}
        showMockFallback={dataMode === "live"}
        onSwitchToMock={() => {
          setDataMode("mock");
          setPreviewState("default");
        }}
      />
    );
  }

  const handleFilePicked = (file: File | null) => {
    setUploadError(null);
    setPreviewHeaders([]);
    setPreviewRows([]);
    if (!file) return;
    const validationProblem = validateSelectedFile(file);
    if (validationProblem) {
      setSelectedFile(null);
      setFileError(validationProblem);
      return;
    }
    setFileError(null);
    setSelectedFile(file);

    if (
      file.name.toLowerCase().endsWith(".csv") &&
      typeof file.text === "function"
    ) {
      file
        .text()
        .then((text) => {
          const lines = text
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);
          if (lines.length > 0) {
            setPreviewHeaders(lines[0].split(",").map((c) => c.trim()));
            setPreviewRows(
              lines.slice(1, 6).map((row) => row.split(",").map((c) => c.trim()))
            );
          }
        })
        .catch(() => {
          setPreviewHeaders([]);
          setPreviewRows([]);
        });
    }
  };

  const handleUploadSubmit = async () => {
    if (!selectedFile) {
      setFileError("Choose a .csv or .xlsx inventory file before importing.");
      return;
    }

    setIsUploading(true);
    setUploadError(null);

    try {
      const result = await uploadInventoryFile(selectedFile, activeStore.id, {
        mode: dataMode,
        simulateErrors,
      });
      setSummary(result);
      setLastImportSummary(result);
    } catch (error) {
      const message =
        error instanceof ApiClientError
          ? error.message
          : "Unexpected error during file upload.";
      setUploadError(message);
    } finally {
      setIsUploading(false);
    }
  };

  const handleDownloadSample = () => {
    const blob = new Blob([SAMPLE_INVENTORY_CSV], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "shelfline-sample-inventory.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleReset = () => {
    setSelectedFile(null);
    setPreviewHeaders([]);
    setPreviewRows([]);
    setFileError(null);
    setUploadError(null);
    setSummary(null);
    setErrorSearch("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Inventory upload
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Import store inventory batches to{" "}
            <code className="font-mono text-xs text-foreground">
              POST /api/v1/inventory/import
            </code>{" "}
            using <code className="font-mono text-xs">multipart/form-data</code>.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={handleDownloadSample}>
          <Download className="h-4 w-4" aria-hidden="true" />
          Download sample CSV
        </Button>
      </div>

      {previewState === "empty" ? (
        <RetailerEmptyState
          title="No inventory batch imported yet"
          description="Upload a .xlsx or .csv stock export for this store to validate SKUs, quantities, and expiry dates."
          actionLabel="Select spreadsheet"
          onAction={() => setPreviewState("default")}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Upload form */}
          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle>Upload spreadsheet</CardTitle>
              <CardDescription>
                Accepted formats: <span className="font-mono">.xlsx</span> and{" "}
                <span className="font-mono">.csv</span> up to 10 MB for store{" "}
                <span className="font-mono">{activeStore.code}</span>.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const dropped = e.dataTransfer.files?.[0] ?? null;
                  handleFilePicked(dropped);
                }}
                className={`rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
                  isDragging
                    ? "border-primary bg-accent/50"
                    : "border-border bg-muted/20"
                }`}
              >
                <UploadCloud
                  className="mx-auto h-8 w-8 text-muted-foreground"
                  aria-hidden="true"
                />
                <p className="mt-2 text-sm font-medium text-foreground">
                  Drag and drop your inventory export here
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  or browse from your computer
                </p>

                <div className="mt-4">
                  <Label htmlFor="inventory-file-input" className="sr-only">
                    Choose .xlsx or .csv inventory file
                  </Label>
                  <input
                    ref={fileInputRef}
                    id="inventory-file-input"
                    type="file"
                    accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    onChange={(e) =>
                      handleFilePicked(e.target.files?.[0] ?? null)
                    }
                    className="sr-only"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                    Choose .xlsx or .csv file
                  </Button>
                </div>

                {selectedFile && (
                  <div className="mt-4 inline-flex items-center gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-xs">
                    <FileSpreadsheet
                      className="h-4 w-4 text-primary"
                      aria-hidden="true"
                    />
                    <span className="font-medium text-foreground">
                      {selectedFile.name}
                    </span>
                    <span className="font-mono text-muted-foreground">
                      ({Math.max(1, Math.round(selectedFile.size / 1024))} KB)
                    </span>
                  </div>
                )}
              </div>

              {fileError && (
                <Alert variant="destructive">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  <AlertTitle>Invalid file</AlertTitle>
                  <AlertDescription>{fileError}</AlertDescription>
                </Alert>
              )}

              {previewHeaders.length > 0 && previewRows.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-foreground">
                    Row preview (first {previewRows.length} rows)
                  </p>
                  <div className="rounded-md border border-border overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          {previewHeaders.map((header, idx) => (
                            <TableHead key={`${header}-${idx}`} className="font-mono text-[11px]">
                              {header}
                            </TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {previewRows.map((row, rIdx) => (
                          <TableRow key={rIdx}>
                            {previewHeaders.map((_, cIdx) => (
                              <TableCell key={cIdx} className="font-mono text-xs py-2">
                                {row[cIdx] ?? ""}
                              </TableCell>
                            ))}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}

              {dataMode === "mock" && (
                <label className="flex items-center gap-2.5 rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={simulateErrors}
                    onChange={(e) => setSimulateErrors(e.target.checked)}
                    className="h-4 w-4 rounded border-input accent-primary"
                  />
                  <span>
                    Simulate row validation errors in mock response (demo)
                  </span>
                </label>
              )}

              {isUploading && (
                <div
                  role="status"
                  aria-label="Uploading inventory file"
                  className="space-y-2 rounded-md border border-border bg-muted/30 p-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground">
                      Sending multipart payload to /api/v1/inventory/import...
                    </span>
                    <span className="font-mono text-muted-foreground">
                      {selectedFile?.name}
                    </span>
                  </div>
                  <Progress value={68} aria-label="Upload progress" />
                </div>
              )}

              {uploadError && (
                <RetailerErrorState
                  title="Import request failed"
                  message={uploadError}
                  onRetry={handleUploadSubmit}
                  showMockFallback={dataMode === "live"}
                  onSwitchToMock={() => {
                    setDataMode("mock");
                    setUploadError(null);
                  }}
                />
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleReset}
                  disabled={!selectedFile && !summary && !fileError}
                >
                  Clear form
                </Button>
                <Button
                  type="button"
                  onClick={handleUploadSubmit}
                  disabled={isUploading}
                >
                  {isUploading ? "Uploading..." : "Upload and validate"}
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Expected format guide */}
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle>Expected spreadsheet columns</CardTitle>
              <CardDescription>
                Ensure column headers match the backend import schema.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="divide-y divide-border text-xs">
                {EXPECTED_COLUMNS.map((col) => (
                  <div
                    key={col.name}
                    className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                  >
                    <div>
                      <code className="font-mono font-semibold text-foreground">
                        {col.name}
                      </code>
                      <span className="block text-[11px] text-muted-foreground">
                        {col.req}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {col.example}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Import summary & validation errors */}
      {summary && previewState === "default" && (
        <section aria-label="Import summary" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {summary.errorCount === 0 ? (
                    <CheckCircle2
                      className="h-5 w-5 text-primary"
                      aria-hidden="true"
                    />
                  ) : (
                    <AlertTriangle
                      className="h-5 w-5 text-urgency-soon"
                      aria-hidden="true"
                    />
                  )}
                  <CardTitle>
                    {summary.errorCount === 0
                      ? "Import completed cleanly"
                      : "Import completed with validation errors"}
                  </CardTitle>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="font-mono">
                    {summary.importId}
                  </Badge>
                  <Badge
                    variant={
                      summary.source === "mock" ? "warning" : "success"
                    }
                  >
                    {summary.source === "mock" ? "Mock summary" : "Live API"}
                  </Badge>
                </div>
              </div>
              <CardDescription>
                File <span className="font-mono">{summary.fileName}</span>{" "}
                processed for store{" "}
                <span className="font-mono">{activeStore.code}</span>.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-md border border-border p-3">
                  <p className="text-xs text-muted-foreground">Total rows</p>
                  <p className="mt-1 font-mono text-2xl font-bold tabular-nums">
                    {summary.totalRows}
                  </p>
                </div>
                <div className="rounded-md border border-border bg-urgency-healthy-bg/40 p-3">
                  <p className="text-xs text-urgency-healthy font-medium">
                    Imported rows
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-urgency-healthy">
                    {summary.importedCount}
                  </p>
                </div>
                <div className="rounded-md border border-border p-3">
                  <p className="text-xs text-muted-foreground">Updated rows</p>
                  <p className="mt-1 font-mono text-2xl font-bold tabular-nums">
                    {summary.updatedCount}
                  </p>
                </div>
                <div
                  className={`rounded-md border p-3 ${
                    summary.errorCount > 0
                      ? "border-red-200 bg-urgency-critical-bg/40"
                      : "border-border"
                  }`}
                >
                  <p
                    className={`text-xs font-medium ${
                      summary.errorCount > 0
                        ? "text-urgency-critical"
                        : "text-muted-foreground"
                    }`}
                  >
                    Validation errors
                  </p>
                  <p
                    className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
                      summary.errorCount > 0 ? "text-urgency-critical" : ""
                    }`}
                  >
                    {summary.errorCount}
                  </p>
                  {summary.skippedDuplicates !== undefined &&
                    summary.skippedDuplicates > 0 && (
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {summary.skippedDuplicates} duplicate rows skipped
                      </p>
                    )}
                </div>
              </div>

              {summary.salesSummary && summary.salesSummary.totalRows > 0 && (
                <div className="rounded-md border border-border bg-muted/30 p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">
                    Sales history sheet imported
                  </span>
                  <div className="flex flex-wrap gap-4 font-mono text-muted-foreground">
                    <span>Total: {summary.salesSummary.totalRows}</span>
                    <span>Imported: {summary.salesSummary.importedCount}</span>
                    <span>Updated: {summary.salesSummary.updatedCount}</span>
                    <span>Rejected: {summary.salesSummary.errorCount}</span>
                  </div>
                </div>
              )}

              {summary.errors.length > 0 && (
                <div className="space-y-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <h2 className="text-sm font-semibold text-foreground">
                      Row validation errors ({summary.errors.length})
                    </h2>
                    <div className="relative w-full sm:w-64">
                      <Search
                        className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <Input
                        aria-label="Filter validation errors"
                        placeholder="Filter by field or row..."
                        value={errorSearch}
                        onChange={(e) => setErrorSearch(e.target.value)}
                        className="pl-8 h-8 text-xs"
                      />
                    </div>
                  </div>

                  <div className="rounded-md border border-border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-16">Row</TableHead>
                          <TableHead>Field</TableHead>
                          <TableHead>Raw value</TableHead>
                          <TableHead>Validation issue</TableHead>
                          <TableHead className="hidden md:table-cell">
                            How to fix
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredErrors.map((err, idx) => (
                          <TableRow key={`${err.row}-${err.field}-${idx}`}>
                            <TableCell className="font-mono tabular-nums font-medium">
                              {err.row}
                            </TableCell>
                            <TableCell>
                              <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                                {err.field}
                              </code>
                              {err.sheet && (
                                <span className="ml-1.5 text-[11px] text-muted-foreground">
                                  ({err.sheet})
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="font-mono text-xs text-urgency-critical">
                              {err.value || "(empty)"}
                            </TableCell>
                            <TableCell className="text-xs text-foreground">
                              {err.errorCode && (
                                <code className="mr-1.5 rounded bg-muted px-1 py-0.5 font-mono text-[11px]">
                                  {err.errorCode}
                                </code>
                              )}
                              {err.message}
                            </TableCell>
                            <TableCell className="hidden md:table-cell text-xs text-muted-foreground">
                              {err.suggestion ?? "Correct the value and re-upload."}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <Button variant="outline" onClick={handleReset}>
                  Upload another file
                </Button>
                <Button asChild>
                  <Link href="/retailer/inventory">View inventory overview</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </section>
      )}
    </div>
  );
}
