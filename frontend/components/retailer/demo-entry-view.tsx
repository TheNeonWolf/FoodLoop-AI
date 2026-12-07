"use client";

import React from "react";
import Link from "next/link";
import {
  Boxes,
  CheckCircle2,
  HandHeart,
  Link2,
  Store,
  TrendingDown,
  Upload,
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
import { cn } from "@/lib/utils";
import {
  getMockInventory,
  getMockRecommendations,
  getMockRequests,
} from "./api/mock-data";
import { useRetailer } from "./retailer-context";
import {
  RetailerEmptyState,
  RetailerErrorState,
  RetailerLoadingState,
} from "./state-views";

const ENDPOINT_MAPPINGS = [
  {
    screen: "Inventory upload",
    method: "POST",
    path: "/api/v1/inventory/import",
    note: "multipart/form-data (.xlsx/.csv) + row validation errors",
  },
  {
    screen: "Inventory overview",
    method: "GET",
    path: "/api/v1/inventory",
    note: "Store lots, expiry hours, storage type, stock levels",
  },
  {
    screen: "Forecasts & surplus",
    method: "GET / POST",
    path: "/api/v1/forecasts & /api/v1/forecasts/run",
    note: "Predicted surplus & advisory action recommendations",
  },
  {
    screen: "Donations & requests",
    method: "GET / POST / PATCH",
    path: "/api/v1/donations, /api/v1/requests & /api/v1/requests/{id}/status",
    note: "Publish surplus offers and approve/reject charity pickups",
  },
];

export function DemoEntryView() {
  const {
    stores,
    activeStore,
    setActiveStoreId,
    dataMode,
    setDataMode,
    previewState,
    setPreviewState,
    requestOverrides,
    recommendationOverrides,
  } = useRetailer();

  if (previewState === "loading") {
    return <RetailerLoadingState label="Loading retailer workspace" rows={4} />;
  }

  if (previewState === "error") {
    return (
      <RetailerErrorState
        title="Unable to verify store session"
        message="Simulated error state for demo entry. Reset the preview state or switch back to mock data."
        onRetry={() => setPreviewState("default")}
        showMockFallback={dataMode === "live"}
        onSwitchToMock={() => {
          setDataMode("mock");
          setPreviewState("default");
        }}
      />
    );
  }

  if (previewState === "empty") {
    return (
      <RetailerEmptyState
        title="No demo stores configured"
        description="Reset the preview state or select a store preset to explore the retailer surplus and donation workflows."
        actionLabel="Load demo stores"
        onAction={() => setPreviewState("default")}
      />
    );
  }

  const inventory = getMockInventory(activeStore.id);
  const recommendations = getMockRecommendations(activeStore.id).filter(
    (rec) => (recommendationOverrides[rec.id] ?? rec.status) === "pending"
  );
  const requests = getMockRequests(activeStore.id).filter(
    (req) => (requestOverrides[req.id]?.status ?? req.status) === "pending"
  );
  const criticalCount = inventory.filter(
    (item) => item.urgency === "critical" || item.urgency === "expiring_soon"
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Retailer shift console
          </h1>
          <p className="mt-1 text-sm text-muted-foreground max-w-2xl">
            Choose a store profile to preview perishable inventory tracking,
            spreadsheet imports, surplus forecasts, and charity pickup approvals.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/retailer/upload">
              <Upload className="h-4 w-4" aria-hidden="true" />
              Upload inventory file
            </Link>
          </Button>
          <Button asChild>
            <Link href="/retailer/inventory">
              <Boxes className="h-4 w-4" aria-hidden="true" />
              Open inventory overview
            </Link>
          </Button>
        </div>
      </div>

      <Alert>
        <Link2 className="h-4 w-4" aria-hidden="true" />
        <AlertTitle>Backend integration status</AlertTitle>
        <AlertDescription>
          This standalone design prototype is wired for an existing{" "}
          <code className="font-mono text-xs">/api/v1</code> backend via{" "}
          <code className="font-mono text-xs">NEXT_PUBLIC_API_BASE_URL</code>.
          While running disconnected,{" "}
          <strong>clearly labelled mock data</strong> powers all views; use the
          top-bar source selector to test live requests once your backend is
          linked and reconciled against{" "}
          <code className="font-mono text-xs">docs/API_CONTRACT.md</code>.
        </AlertDescription>
      </Alert>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Store switcher */}
        <div className="lg:col-span-7 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Select a demo store profile</CardTitle>
              <CardDescription>
                Switching stores updates inventory lots, forecast series, and
                charity requests across every page.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3" role="radiogroup" aria-label="Demo store profiles">
              {stores.map((store) => {
                const isSelected = store.id === activeStore.id;
                return (
                  <button
                    key={store.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => setActiveStoreId(store.id)}
                    className={cn(
                      "w-full rounded-lg border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isSelected
                        ? "border-primary bg-accent/50"
                        : "border-border bg-card hover:bg-muted/50"
                    )}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <Store
                          className={cn(
                            "h-4 w-4 shrink-0",
                            isSelected ? "text-primary" : "text-muted-foreground"
                          )}
                          aria-hidden="true"
                        />
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-foreground">
                              {store.name}
                            </span>
                            <Badge variant="outline" className="font-mono text-[11px]">
                              {store.code}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {store.managerName} · {store.role} · {store.region}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {store.isBlankDemo && (
                          <Badge variant="secondary">Empty state demo</Badge>
                        )}
                        {isSelected && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                            Active
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Expected backend endpoint mapping</CardTitle>
              <CardDescription>
                Provisional client bindings ready to align with{" "}
                <code className="font-mono text-xs">docs/API_CONTRACT.md</code>.
              </CardDescription>
            </CardHeader>
            <CardContent className="divide-y divide-border">
              {ENDPOINT_MAPPINGS.map((row) => (
                <div
                  key={row.screen}
                  className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      {row.screen}
                    </p>
                    <p className="text-xs text-muted-foreground">{row.note}</p>
                  </div>
                  <code className="font-mono text-xs text-primary bg-accent/60 px-2 py-1 rounded self-start sm:self-center">
                    {row.method} {row.path}
                  </code>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        {/* Right: Shift readiness snapshot */}
        <div className="lg:col-span-5 space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle>Shift readiness snapshot</CardTitle>
                <Badge variant="outline" className="font-mono">
                  {activeStore.code}
                </Badge>
              </div>
              <CardDescription>
                {activeStore.isBlankDemo
                  ? "New store onboarding profile — zero stock uploaded yet."
                  : `Live prototype summary for ${activeStore.name}.`}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-md border border-border bg-muted/30 p-3">
                  <p className="text-xs text-muted-foreground">Tracked SKUs</p>
                  <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
                    {inventory.length}
                  </p>
                </div>
                <div className="rounded-md border border-border bg-urgency-soon-bg/40 p-3">
                  <p className="text-xs text-urgency-soon font-medium">
                    Expiring &lt;72h
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-urgency-soon">
                    {criticalCount}
                  </p>
                </div>
                <div className="rounded-md border border-border bg-muted/30 p-3">
                  <p className="text-xs text-muted-foreground">
                    Surplus actions
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
                    {recommendations.length}
                  </p>
                </div>
                <div className="rounded-md border border-border bg-muted/30 p-3">
                  <p className="text-xs text-muted-foreground">
                    Pending requests
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
                    {requests.length}
                  </p>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <p className="text-xs font-semibold text-muted-foreground">
                  Quick workflow jump
                </p>
                <div className="grid gap-2">
                  <Button asChild variant="outline" className="justify-start">
                    <Link href="/retailer/upload">
                      <Upload className="h-4 w-4 text-primary" aria-hidden="true" />
                      Import .xlsx or .csv stock ledger
                    </Link>
                  </Button>
                  <Button asChild variant="outline" className="justify-start">
                    <Link href="/retailer/forecasts">
                      <TrendingDown className="h-4 w-4 text-primary" aria-hidden="true" />
                      Review surplus forecasts
                    </Link>
                  </Button>
                  <Button asChild variant="outline" className="justify-start">
                    <Link href="/retailer/donations">
                      <HandHeart className="h-4 w-4 text-primary" aria-hidden="true" />
                      Manage charity pickup requests
                    </Link>
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
