"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Eye, HandHeart, Play, ShieldAlert, Tag } from "lucide-react";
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
import {
  ApiClientError,
  createDonationListing,
  fetchForecastsAndSurplus,
  runForecasts,
} from "./api/client";
import { getMockPurchasingRecommendations } from "./api/mock-data";
import type {
  ForecastPoint,
  RecommendationAction,
  RiskLevel,
  SurplusRecommendation,
} from "./api/types";
import { ForecastChart } from "./forecast-chart";
import { useRetailer } from "./retailer-context";
import {
  RetailerEmptyState,
  RetailerErrorState,
  RetailerLoadingState,
} from "./state-views";

const HORIZONS = [3, 7, 14] as const;

function actionLabel(action: RecommendationAction): string {
  switch (action) {
    case "donate":
      return "Donate";
    case "markdown":
      return "Markdown";
    case "monitor":
      return "Monitor";
  }
}

function actionBadgeVariant(action: RecommendationAction) {
  switch (action) {
    case "donate":
      return "success" as const;
    case "markdown":
      return "warning" as const;
    case "monitor":
      return "info" as const;
  }
}

function riskBadgeVariant(risk: RiskLevel) {
  switch (risk) {
    case "high":
      return "destructive" as const;
    case "medium":
      return "warning" as const;
    case "low":
      return "secondary" as const;
  }
}

export function ForecastsSurplusView() {
  const {
    activeStore,
    dataMode,
    setDataMode,
    previewState,
    setPreviewState,
    recommendationOverrides,
    setRecommendationOverride,
    addCreatedListing,
  } = useRetailer();

  const [horizonDays, setHorizonDays] = useState<number>(7);
  const [actionFilter, setActionFilter] = useState<
    RecommendationAction | "all"
  >("all");
  const [points, setPoints] = useState<ForecastPoint[]>([]);
  const [recommendations, setRecommendations] = useState<
    SurplusRecommendation[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [runningForecast, setRunningForecast] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchForecastsAndSurplus(
        activeStore.id,
        horizonDays,
        dataMode
      );
      setPoints(data.points);
      setRecommendations(data.recommendations);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load forecasts and surplus recommendations."
      );
    } finally {
      setLoading(false);
    }
  }, [activeStore.id, horizonDays, dataMode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const resolvedRecommendations = useMemo(
    () =>
      recommendations.map((rec) => ({
        ...rec,
        status: recommendationOverrides[rec.id] ?? rec.status,
      })),
    [recommendations, recommendationOverrides]
  );

  const visibleRecommendations = useMemo(() => {
    if (actionFilter === "all") return resolvedRecommendations;
    return resolvedRecommendations.filter(
      (rec) => rec.recommendedAction === actionFilter
    );
  }, [resolvedRecommendations, actionFilter]);

  const totalProjectedSurplus = points.reduce(
    (acc, point) => acc + point.projectedSurplus,
    0
  );
  const totalWastePreventableKg = resolvedRecommendations
    .filter((rec) => rec.status !== "dismissed")
    .reduce((acc, rec) => acc + rec.estimatedWasteKg, 0);

  const purchasingRecommendations = useMemo(
    () => getMockPurchasingRecommendations(activeStore.id),
    [activeStore.id]
  );

  const handleRunForecast = async () => {
    setRunningForecast(true);
    setError(null);
    try {
      const res = await runForecasts(activeStore.id, horizonDays, dataMode);
      await loadData();
      setStatusBanner(
        `Generated ${res.generatedCount} surplus predictions (${res.modelVersion}).`
      );
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to run forecast engine."
      );
    } finally {
      setRunningForecast(false);
    }
  };

  const handleAcceptRecommendation = async (rec: SurplusRecommendation) => {
    if (rec.recommendedAction === "donate") {
      try {
        const numericForecastId = Number(rec.id);
        const created = await createDonationListing(
          {
            storeId: activeStore.id,
            sku: rec.sku,
            productName: rec.productName,
            batchId: rec.batchCode,
            forecastId: Number.isFinite(numericForecastId)
              ? numericForecastId
              : undefined,
            quantity: rec.projectedSurplusQty,
            unit: rec.unit,
            expiryDate: rec.expiryDate || "2026-12-10",
            pickupWindowStart: "16:00",
            pickupWindowEnd: "18:30",
            storageRequirement:
              rec.category === "Bakery" ? "ambient" : "chilled",
            notes: `Generated from surplus recommendation (${rec.batchCode}).`,
          },
          dataMode
        );
        addCreatedListing(activeStore.id, created);
        setRecommendationOverride(rec.id, "accepted");
        setStatusBanner(
          `Created donation offer for ${rec.projectedSurplusQty} ${rec.unit} of ${rec.productName}.`
        );
      } catch (err) {
        setError(
          err instanceof ApiClientError
            ? err.message
            : "Could not publish donation offer."
        );
      }
      return;
    }

    setRecommendationOverride(rec.id, "accepted");
    setStatusBanner(
      `Applied ${actionLabel(rec.recommendedAction).toLowerCase()} recommendation for ${rec.productName}.`
    );
  };

  if (previewState === "loading" || loading) {
    return (
      <RetailerLoadingState
        label="Loading surplus forecasts and recommendations"
        rows={4}
      />
    );
  }

  if (previewState === "error" || error) {
    return (
      <RetailerErrorState
        title="Could not load forecasts"
        message={
          error ??
          "GET /api/v1/forecasts returned an unexpected error while calculating projected surplus."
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

  if (
    previewState === "empty" ||
    (points.length === 0 && recommendations.length === 0)
  ) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Forecasts &amp; surplus recommendations
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Projected sell-through and recommended surplus interventions for{" "}
            <span className="font-mono">{activeStore.code}</span>.
          </p>
        </div>
        <RetailerEmptyState
          title="No forecast data available yet"
          description="Forecasts generate once perishable inventory batches and recent sell-through history are imported."
          actionLabel={
            previewState === "empty" ? "Restore forecasts view" : undefined
          }
          onAction={
            previewState === "empty"
              ? () => setPreviewState("default")
              : undefined
          }
          secondaryAction={
            <Button
              asChild
              variant={previewState === "empty" ? "outline" : "default"}
            >
              <Link href="/retailer/upload">Import inventory data</Link>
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
            Forecasts &amp; surplus recommendations
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Compare on-hand stock against projected demand and act on excess
            batches before expiry.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={handleRunForecast}
            disabled={runningForecast}
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            {runningForecast ? "Running..." : "Run forecast"}
          </Button>
          <div
            className="inline-flex items-center rounded-md border border-border bg-card p-1"
            role="group"
            aria-label="Forecast horizon"
          >
            {HORIZONS.map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setHorizonDays(days)}
                aria-pressed={horizonDays === days}
                className={`rounded px-3 py-1 text-xs font-medium transition-colors ${
                  horizonDays === days
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {days} days
              </button>
            ))}
          </div>
        </div>
      </div>

      {statusBanner && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-urgency-healthy-bg/70 px-4 py-2.5 text-sm text-urgency-healthy"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            {statusBanner}
          </span>
          <Link
            href="/retailer/donations"
            className="font-semibold underline underline-offset-4"
          >
            Review donations
          </Link>
        </div>
      )}

      <Alert variant="warning">
        <ShieldAlert className="h-4 w-4" aria-hidden="true" />
        <AlertTitle>Food safety verification required</AlertTitle>
        <AlertDescription>
          Demand and surplus numbers are planning estimates only. Store staff
          must physically inspect product condition, storage temperature, and
          food safety before approving any donation listing.
        </AlertDescription>
      </Alert>

      {/* Summary metrics */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">
              {horizonDays}-day projected surplus
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-urgency-soon">
              {totalProjectedSurplus} units
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">
              Divertible food weight
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-primary">
              {totalWastePreventableKg.toFixed(1)} kg
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">
              Pending recommendations
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums">
              {
                resolvedRecommendations.filter((rec) => rec.status === "pending")
                  .length
              }
            </p>
          </CardContent>
        </Card>
      </div>

      {/* SVG Forecast chart */}
      <Card>
        <CardHeader>
          <CardTitle>Demand vs. on-hand stock ({horizonDays}-day window)</CardTitle>
          <CardDescription>
            Amber caps highlight stock projected to remain unsold above expected
            customer demand.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ForecastChart points={points} horizonDays={horizonDays} />
        </CardContent>
      </Card>

      {/* Recommendations list */}
      <section aria-label="Surplus action recommendations" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-foreground">
              Recommended surplus actions
            </h2>
            <p className="text-xs text-muted-foreground">
              Ranked by expiry urgency and forecast confidence.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter recommendations by action">
            {(["all", "donate", "markdown", "monitor"] as const).map(
              (filterKey) => (
                <Button
                  key={filterKey}
                  size="sm"
                  variant={actionFilter === filterKey ? "default" : "outline"}
                  onClick={() => setActionFilter(filterKey)}
                >
                  {filterKey === "all" ? "All" : actionLabel(filterKey)}
                </Button>
              )
            )}
          </div>
        </div>

        <div className="grid gap-3">
          {visibleRecommendations.map((rec) => (
            <Card key={rec.id}>
              <CardContent className="p-4 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-1.5 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={actionBadgeVariant(rec.recommendedAction)}>
                      {actionLabel(rec.recommendedAction)}
                    </Badge>
                    {rec.riskLevel && (
                      <Badge variant={riskBadgeVariant(rec.riskLevel)}>
                        {rec.riskLevel} risk
                      </Badge>
                    )}
                    <span className="font-mono text-xs text-muted-foreground">
                      {rec.sku} · {rec.batchCode}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {Math.round(rec.confidence * 100)}% confidence
                    </span>
                    {rec.status !== "pending" && (
                      <Badge
                        variant={
                          rec.status === "accepted" ? "success" : "secondary"
                        }
                      >
                        {rec.status === "accepted" ? "Accepted" : "Dismissed"}
                      </Badge>
                    )}
                  </div>
                  <h3 className="text-base font-semibold text-foreground">
                    {rec.productName} —{" "}
                    <span className="font-mono tabular-nums">
                      {rec.projectedSurplusQty} {rec.unit}
                    </span>{" "}
                    surplus
                  </h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {rec.rationale}
                  </p>
                  <div className="flex flex-wrap gap-4 pt-1 text-xs text-muted-foreground">
                    {rec.projectedDemandQty !== undefined && (
                      <span>
                        Predicted demand:{" "}
                        <strong className="font-mono text-foreground">
                          {rec.projectedDemandQty} {rec.unit}
                        </strong>
                      </span>
                    )}
                    <span>
                      Expires in{" "}
                      <strong className="font-mono text-foreground">
                        {rec.hoursToExpiry}h
                      </strong>
                    </span>
                    <span>
                      Est. waste saved:{" "}
                      <strong className="font-mono text-foreground">
                        {rec.estimatedWasteKg} kg
                      </strong>
                    </span>
                    <span>
                      Est. value:{" "}
                      <strong className="font-mono text-foreground">
                        ${rec.estimatedValue.toFixed(2)}
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {rec.status === "pending" ? (
                    <>
                      <Button
                        size="sm"
                        onClick={() => handleAcceptRecommendation(rec)}
                      >
                        {rec.recommendedAction === "donate" && (
                          <HandHeart className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {rec.recommendedAction === "markdown" && (
                          <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {rec.recommendedAction === "monitor" && (
                          <Eye
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        )}
                        {rec.recommendedAction === "donate"
                          ? "Create donation offer"
                          : `Apply ${actionLabel(rec.recommendedAction).toLowerCase()}`}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setRecommendationOverride(rec.id, "dismissed")}
                      >
                        Dismiss
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setRecommendationOverride(rec.id, "pending")}
                    >
                      Undo
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Purchasing & production recommendations panel (Team Proposal) */}
      {purchasingRecommendations.length > 0 && (
        <section
          aria-label="Purchasing and production recommendations"
          className="space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-foreground">
                Purchasing &amp; production recommendations
              </h2>
              <p className="text-xs text-muted-foreground">
                Advisory replenishment adjustments comparing current stock against
                forecasted demand (preview until added to API_CONTRACT.md).
              </p>
            </div>
            <Badge variant="warning">Preview data</Badge>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {purchasingRecommendations.map((item) => (
              <Card key={item.id}>
                <CardContent className="p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-muted-foreground">
                      {item.sku}
                    </span>
                    <Badge variant="outline">
                      Stock {item.currentStock} · Demand {item.projectedDemand}
                    </Badge>
                  </div>
                  <p className="text-sm font-semibold text-foreground">
                    {item.productName}
                  </p>
                  <p className="text-xs font-medium text-primary">
                    {item.suggestedAdjustment}
                  </p>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {item.rationale}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
