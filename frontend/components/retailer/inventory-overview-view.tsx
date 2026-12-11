"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { HandHeart, Search, Upload } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ApiClientError,
  createDonationListing,
  fetchInventory,
} from "./api/client";
import type { InventoryItem, InventoryUrgency } from "./api/types";
import { useRetailer } from "./retailer-context";
import { ShelfLifeStrip } from "./shelf-life-strip";
import {
  RetailerEmptyState,
  RetailerErrorState,
  RetailerLoadingState,
} from "./state-views";

type SortKey = "expiry_asc" | "qty_desc" | "name_asc";

function urgencyBadgeVariant(urgency: InventoryUrgency) {
  switch (urgency) {
    case "critical":
      return "destructive" as const;
    case "expiring_soon":
      return "warning" as const;
    case "healthy":
      return "success" as const;
    case "long_shelf":
      return "info" as const;
  }
}

function urgencyLabel(urgency: InventoryUrgency): string {
  switch (urgency) {
    case "critical":
      return "Critical (<24h)";
    case "expiring_soon":
      return "Expiring soon";
    case "healthy":
      return "Healthy";
    case "long_shelf":
      return "Long shelf";
  }
}

export function InventoryOverviewView() {
  const {
    activeStore,
    dataMode,
    setDataMode,
    previewState,
    setPreviewState,
    addCreatedListing,
  } = useRetailer();

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [selectedUrgency, setSelectedUrgency] = useState<
    InventoryUrgency | "all"
  >("all");
  const [sortBy, setSortBy] = useState<SortKey>("expiry_asc");

  const [donateItem, setDonateItem] = useState<InventoryItem | null>(null);
  const [donateQty, setDonateQty] = useState("10");
  const [pickupStart, setPickupStart] = useState("16:00");
  const [pickupEnd, setPickupEnd] = useState("18:30");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [submittingDonation, setSubmittingDonation] = useState(false);
  const [donationError, setDonationError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchInventory(activeStore.id, dataMode);
      setItems(data);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load inventory."
      );
    } finally {
      setLoading(false);
    }
  }, [activeStore.id, dataMode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(items.map((item) => item.category)));
    return unique.sort();
  }, [items]);

  const filteredItems = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = items.filter((item) => {
      if (selectedUrgency !== "all" && item.urgency !== selectedUrgency) {
        return false;
      }
      if (category !== "all" && item.category !== category) {
        return false;
      }
      if (term) {
        const matches =
          item.sku.toLowerCase().includes(term) ||
          item.name.toLowerCase().includes(term) ||
          item.batchCode.toLowerCase().includes(term);
        if (!matches) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "expiry_asc") return a.hoursToExpiry - b.hoursToExpiry;
      if (sortBy === "qty_desc") return b.quantity - a.quantity;
      return a.name.localeCompare(b.name);
    });
  }, [items, search, category, selectedUrgency, sortBy]);

  const totalUnits = items.reduce((acc, item) => acc + item.quantity, 0);
  const atRiskItems = items.filter(
    (item) => item.urgency === "critical" || item.urgency === "expiring_soon"
  );
  const atRiskValue = atRiskItems.reduce(
    (acc, item) => acc + item.quantity * item.unitCost,
    0
  );
  const chilledCount = items.filter(
    (item) => item.storageType === "chilled" || item.storageType === "frozen"
  ).length;

  const handleOpenDonate = (item: InventoryItem) => {
    setDonateItem(item);
    setDonationError(null);
    setDonateQty(String(Math.max(1, Math.min(item.quantity, Math.ceil(item.quantity / 2)))));
  };

  const handleConfirmDonate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!donateItem) return;
    const qty = Math.max(1, Number(donateQty) || 1);
    setDonationError(null);
    setSubmittingDonation(true);
    try {
      const created = await createDonationListing(
        {
          storeId: activeStore.id,
          sku: donateItem.sku,
          productName: donateItem.name,
          batchId: donateItem.batchCode,
          quantity: qty,
          unit: donateItem.unit,
          expiryDate: donateItem.expiryDate,
          pickupWindowStart: pickupStart,
          pickupWindowEnd: pickupEnd,
          storageRequirement: donateItem.storageType,
          notes: `Earmarked from inventory batch ${donateItem.batchCode}.`,
        },
        dataMode
      );
      addCreatedListing(activeStore.id, created);
      setItems((prev) =>
        prev.map((row) =>
          row.id === donateItem.id
            ? { ...row, status: "earmarked_donation" }
            : row
        )
      );
      setStatusMessage(
        `Created donation listing for ${qty} ${donateItem.unit} of ${donateItem.name}.`
      );
      setDonateItem(null);
    } catch (err) {
      setDonationError(
        err instanceof ApiClientError
          ? err.message
          : "Could not create donation listing."
      );
    } finally {
      setSubmittingDonation(false);
    }
  };

  if (previewState === "loading" || loading) {
    return <RetailerLoadingState label="Loading inventory overview" rows={6} />;
  }

  if (previewState === "error" || error) {
    return (
      <RetailerErrorState
        title="Could not load store inventory"
        message={
          error ??
          "GET /api/v1/inventory failed while fetching perishable lots."
        }
        onRetry={() => {
          setPreviewState("default");
          loadData();
        }}
        showMockFallback={dataMode === "live"}
        onSwitchToMock={() => {
          setDataMode("mock");
          setPreviewState("default");
        }}
      />
    );
  }

  if (previewState === "empty" || items.length === 0) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Inventory overview
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Perishable stock ledger and shelf-life urgency bands for{" "}
              <span className="font-mono">{activeStore.code}</span>.
            </p>
          </div>
          <Button asChild>
            <Link href="/retailer/upload">
              <Upload className="h-4 w-4" aria-hidden="true" />
              Import inventory file
            </Link>
          </Button>
        </div>

        <RetailerEmptyState
          title="No perishable lots tracked yet"
          description={`Store ${activeStore.name} has no imported batches. Upload a .xlsx or .csv inventory ledger to begin monitoring expiry risk.`}
          actionLabel={
            previewState === "empty" ? "Restore inventory view" : undefined
          }
          onAction={
            previewState === "empty"
              ? () => setPreviewState("default")
              : undefined
          }
          secondaryAction={
            <Button asChild variant={previewState === "empty" ? "outline" : "default"}>
              <Link href="/retailer/upload">Upload inventory spreadsheet</Link>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Inventory overview
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track perishable lots, expiry windows, and cold-chain items for{" "}
            <span className="font-medium text-foreground">
              {activeStore.name}
            </span>
            .
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/retailer/upload">
              <Upload className="h-4 w-4" aria-hidden="true" />
              Import CSV / XLSX
            </Link>
          </Button>
          <Button asChild>
            <Link href="/retailer/forecasts">View surplus forecasts</Link>
          </Button>
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-urgency-healthy-bg/70 px-4 py-2.5 text-sm text-urgency-healthy"
        >
          <span>{statusMessage}</span>
          <Link
            href="/retailer/donations"
            className="font-semibold underline underline-offset-4"
          >
            Open donations
          </Link>
        </div>
      )}

      {/* KPI summary strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Active lots / SKUs</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums">
              {items.length}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {totalUnits} total units on hand
            </p>
          </CardContent>
        </Card>
        <Card className="border-amber-200 bg-urgency-soon-bg/25">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-urgency-soon">
              Lots expiring &lt;72h
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-urgency-soon">
              {atRiskItems.length}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Prioritize markdown or donation
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Value at expiry risk</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums">
              ${atRiskValue.toFixed(0)}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Wholesale cost within 72h
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Cold-chain batches</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums">
              {chilledCount}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Chilled &amp; frozen storage
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Interactive Shelf-life strip */}
      <ShelfLifeStrip
        items={items}
        selectedUrgency={selectedUrgency}
        onSelectUrgency={setSelectedUrgency}
      />

      {/* Search & filter controls */}
      <Card>
        <CardContent className="p-4 space-y-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search
                className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                aria-label="Search inventory by SKU, product name, or batch"
                placeholder="Search SKU, product name, or batch code..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="inventory-category-filter" className="sr-only">
                Filter by category
              </label>
              <select
                id="inventory-category-filter"
                aria-label="Filter by category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="h-9 rounded-md border border-input bg-card px-3 text-sm text-foreground"
              >
                <option value="all">All categories</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <label htmlFor="inventory-sort" className="sr-only">
                Sort inventory
              </label>
              <select
                id="inventory-sort"
                aria-label="Sort inventory"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                className="h-9 rounded-md border border-input bg-card px-3 text-sm text-foreground"
              >
                <option value="expiry_asc">Sort: Expiry soonest</option>
                <option value="qty_desc">Sort: Quantity high–low</option>
                <option value="name_asc">Sort: Name A–Z</option>
              </select>
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <div className="rounded-md border border-dashed p-8 text-center">
              <p className="text-sm font-medium text-foreground">
                No batches match the current filters
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Clear the search query or urgency filter to see all{" "}
                {items.length} inventory lots.
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => {
                  setSearch("");
                  setCategory("all");
                  setSelectedUrgency("all");
                }}
              >
                Reset filters
              </Button>
            </div>
          ) : (
            <>
              {/* Desktop ledger table */}
              <div className="hidden md:block rounded-md border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>SKU</TableHead>
                      <TableHead>Product</TableHead>
                      <TableHead>Batch</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead className="text-right">Unit price</TableHead>
                      <TableHead className="text-right">On hand</TableHead>
                      <TableHead>Shelf life</TableHead>
                      <TableHead>Storage</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredItems.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="font-mono text-xs font-medium">
                          {item.sku}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium text-foreground">
                            {item.name}
                          </div>
                          {item.status === "earmarked_donation" && (
                            <span className="text-[11px] font-medium text-primary">
                              Earmarked for donation
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {item.batchCode}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {item.category}
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums text-xs">
                          ${item.unitCost.toFixed(2)}
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums font-semibold">
                          {item.quantity}{" "}
                          <span className="font-sans text-xs font-normal text-muted-foreground">
                            {item.unit}
                          </span>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col gap-1">
                            <Badge variant={urgencyBadgeVariant(item.urgency)}>
                              {urgencyLabel(item.urgency)}
                            </Badge>
                            <span className="font-mono text-[11px] text-muted-foreground">
                              {item.hoursToExpiry}h · {item.expiryDate}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="text-xs capitalize text-muted-foreground">
                          {item.storageType}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleOpenDonate(item)}
                          >
                            <HandHeart className="h-3.5 w-3.5" aria-hidden="true" />
                            Create donation
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile card list */}
              <div className="space-y-3 md:hidden">
                {filteredItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-lg border border-border p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono text-xs text-muted-foreground">
                          {item.sku} · {item.batchCode}
                        </span>
                        <p className="font-semibold text-sm text-foreground">
                          {item.name}
                        </p>
                      </div>
                      <Badge variant={urgencyBadgeVariant(item.urgency)}>
                        {urgencyLabel(item.urgency)}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>
                        On hand:{" "}
                        <strong className="font-mono text-foreground">
                          {item.quantity} {item.unit}
                        </strong>{" "}
                        · ${item.unitCost.toFixed(2)}
                      </span>
                      <span className="font-mono">
                        {item.hoursToExpiry}h left ({item.expiryDate})
                      </span>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full"
                      onClick={() => handleOpenDonate(item)}
                    >
                      <HandHeart className="h-3.5 w-3.5" aria-hidden="true" />
                      Create donation
                    </Button>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Quick create donation dialog */}
      <Dialog
        open={Boolean(donateItem)}
        onOpenChange={(open) => {
          if (!open) setDonateItem(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create donation listing</DialogTitle>
            <DialogDescription>
              Publish surplus stock from{" "}
              <span className="font-mono">{donateItem?.sku}</span> (
              {donateItem?.name}) for local charity pickup.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmDonate} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="quick-donate-qty">
                Quantity ({donateItem?.unit})
              </Label>
              <Input
                id="quick-donate-qty"
                type="number"
                min={1}
                max={donateItem?.quantity ?? 999}
                value={donateQty}
                onChange={(e) => setDonateQty(e.target.value)}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="quick-pickup-start">Pickup start</Label>
                <Input
                  id="quick-pickup-start"
                  type="time"
                  value={pickupStart}
                  onChange={(e) => setPickupStart(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="quick-pickup-end">Pickup end</Label>
                <Input
                  id="quick-pickup-end"
                  type="time"
                  value={pickupEnd}
                  onChange={(e) => setPickupEnd(e.target.value)}
                  required
                />
              </div>
            </div>
            {donationError ? (
              <p role="alert" className="text-sm text-destructive">
                {donationError}
              </p>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDonateItem(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submittingDonation}>
                {submittingDonation ? "Publishing..." : "Publish donation"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
