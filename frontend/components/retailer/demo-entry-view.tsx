"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  CheckCircle2,
  Clock,
  Eye,
  HandHeart,
  MapPin,
  Play,
  ShieldCheck,
  Sparkles,
  Tag,
  Truck,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { cn } from "@/lib/utils";
import {
  ApiClientError,
  createDonationListing,
  fetchCharityMatches,
  fetchDonationsAndRequests,
  fetchForecastsAndSurplus,
  fetchInventory,
  runForecasts,
  updateDonationRequestStatus,
} from "./api/client";
import type {
  CharityMatchCandidate,
  DonationListing,
  DonationRequest,
  InventoryItem,
  RecommendationAction,
  RiskLevel,
  SurplusRecommendation,
} from "./api/types";
import { useRetailer } from "./retailer-context";
import {
  RetailerEmptyState,
  RetailerErrorState,
  RetailerLoadingState,
} from "./state-views";
import {
  SurplusRecoveryChart,
  type RecoveryMetricPoint,
} from "./surplus-recovery-chart";

interface EnrichedBatch {
  id: string;
  batchCode: string;
  sku: string;
  productName: string;
  category: string;
  stockQuantity: number;
  unit: string;
  unitPrice: number;
  expiryDate: string;
  hoursToExpiry: number;
  daysToExpiry: number;
  storageType: InventoryItem["storageType"];
  predictedDemand: number;
  estimatedSurplus: number;
  riskLevel: RiskLevel;
  recommendedAction: RecommendationAction;
  reason: string;
  forecastId?: number;
  recId?: string;
  recStatus: "pending" | "accepted" | "dismissed";
}

function AnimatedNumber({ value }: { value: number }) {
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    const start = display;
    const diff = value - start;
    if (diff === 0) return;
    const duration = 220;
    const startTime = performance.now();
    let frame = 0;

    const tick = (now: number) => {
      const elapsed = Math.min((now - startTime) / duration, 1);
      setDisplay(Math.round(start + diff * elapsed));
      if (elapsed < 1) {
        frame = requestAnimationFrame(tick);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return <span className="font-mono tabular-nums">{display}</span>;
}

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.04 },
  },
};

const cardVariants = {
  hidden: { opacity: 0, y: 8 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: "spring" as const, stiffness: 380, damping: 32 },
  },
};

const THIN_SCROLLBAR =
  "[&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-200 hover:[&::-webkit-scrollbar-thumb]:bg-slate-300";

export function DemoEntryView() {
  const {
    activeStore,
    globalSearch,
    dataMode,
    setDataMode,
    previewState,
    setPreviewState,
    recommendationOverrides,
    setRecommendationOverride,
    createdListingsByStore,
    addCreatedListing,
    requestOverrides,
    setRequestOverride,
  } = useRetailer();

  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [recommendations, setRecommendations] = useState<
    SurplusRecommendation[]
  >([]);
  const [listings, setListings] = useState<DonationListing[]>([]);
  const [requests, setRequests] = useState<DonationRequest[]>([]);
  const [matches, setMatches] = useState<CharityMatchCandidate[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [runningForecast, setRunningForecast] = useState(false);

  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [feedFilter, setFeedFilter] = useState<"all" | "high_risk" | "donate">(
    "all"
  );
  const [centerTab, setCenterTab] = useState<"batch" | "requests">("batch");
  const [foodSafetyChecked, setFoodSafetyChecked] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Approve donation modal state
  const [approveModalOpen, setApproveModalOpen] = useState(false);
  const [donationError, setDonationError] = useState<string | null>(null);
  const [donateQty, setDonateQty] = useState("15");
  const [pickupStart, setPickupStart] = useState("09:00");
  const [pickupEnd, setPickupEnd] = useState("17:00");
  const [submittingDonation, setSubmittingDonation] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [invData, forecastData, donData] = await Promise.all([
        fetchInventory(activeStore.id, dataMode),
        fetchForecastsAndSurplus(activeStore.id, 7, dataMode),
        fetchDonationsAndRequests(activeStore.id, dataMode),
      ]);
      setInventory(invData);
      setRecommendations(forecastData.recommendations);
      setListings(donData.listings);
      setRequests(donData.requests);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load store surplus workspace."
      );
    } finally {
      setLoading(false);
    }
  }, [activeStore.id, dataMode]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Combine inventory + forecasts into unified inspectable batches
  const enrichedBatches = useMemo<EnrichedBatch[]>(() => {
    const recByBatch = new Map<string, SurplusRecommendation>();
    for (const rec of recommendations) {
      recByBatch.set(`${rec.sku}::${rec.batchCode}`, rec);
    }

    return inventory.map((item) => {
      const rec = recByBatch.get(`${item.sku}::${item.batchCode}`);
      const daysToExpiry = Math.max(0, Math.round(item.hoursToExpiry / 24));
      const estimatedSurplus = rec
        ? rec.projectedSurplusQty
        : item.urgency === "critical"
          ? Math.round(item.quantity * 0.45)
          : item.urgency === "expiring_soon"
            ? Math.round(item.quantity * 0.3)
            : 0;
      const predictedDemand =
        rec?.projectedDemandQty ?? Math.max(0, item.quantity - estimatedSurplus);
      const riskLevel: RiskLevel =
        rec?.riskLevel ??
        (item.urgency === "critical"
          ? "high"
          : item.urgency === "expiring_soon"
            ? "medium"
            : "low");
      const recommendedAction: RecommendationAction =
        rec?.recommendedAction ??
        (riskLevel === "high"
          ? "donate"
          : riskLevel === "medium"
            ? "markdown"
            : "monitor");
      const recId = rec?.id;
      const recStatus = recId
        ? (recommendationOverrides[recId] ?? rec?.status ?? "pending")
        : "pending";

      return {
        id: item.id,
        batchCode: item.batchCode,
        sku: item.sku,
        productName: item.name,
        category: item.category,
        stockQuantity: item.quantity,
        unit: item.unit,
        unitPrice: item.unitCost,
        expiryDate: item.expiryDate,
        hoursToExpiry: item.hoursToExpiry,
        daysToExpiry,
        storageType: item.storageType,
        predictedDemand,
        estimatedSurplus,
        riskLevel,
        recommendedAction,
        reason:
          rec?.rationale ??
          "Baseline sell-through estimate compared against batch expiry horizon.",
        forecastId:
          recId && Number.isFinite(Number(recId)) ? Number(recId) : undefined,
        recId,
        recStatus,
      };
    });
  }, [inventory, recommendations, recommendationOverrides]);

  const filteredBatches = useMemo(() => {
    const term = globalSearch.trim().toLowerCase();
    return enrichedBatches.filter((batch) => {
      if (feedFilter === "high_risk" && batch.riskLevel !== "high") {
        return false;
      }
      if (feedFilter === "donate" && batch.recommendedAction !== "donate") {
        return false;
      }
      if (term) {
        const hit =
          batch.batchCode.toLowerCase().includes(term) ||
          batch.sku.toLowerCase().includes(term) ||
          batch.productName.toLowerCase().includes(term) ||
          batch.category.toLowerCase().includes(term);
        if (!hit) return false;
      }
      return true;
    });
  }, [enrichedBatches, feedFilter, globalSearch]);

  const selectedBatch = useMemo(() => {
    if (filteredBatches.length === 0) return enrichedBatches[0] ?? null;
    return (
      filteredBatches.find((b) => b.id === selectedBatchId) ??
      filteredBatches[0]
    );
  }, [filteredBatches, enrichedBatches, selectedBatchId]);

  useEffect(() => {
    setFoodSafetyChecked(false);
    if (selectedBatch) {
      setDonateQty(
        String(
          Math.max(
            1,
            selectedBatch.estimatedSurplus ||
              Math.ceil(selectedBatch.stockQuantity / 2)
          )
        )
      );
    }
  }, [selectedBatch]);

  const allListings = useMemo(() => {
    const extra = createdListingsByStore[activeStore.id] ?? [];
    return [...extra, ...listings];
  }, [createdListingsByStore, activeStore.id, listings]);

  const resolvedRequests = useMemo(
    () =>
      requests.map((req) => {
        const override = requestOverrides[req.id];
        return override
          ? {
              ...req,
              status: override.status,
              declineReason: override.declineReason ?? req.declineReason,
            }
          : req;
      }),
    [requests, requestOverrides]
  );

  // Fetch charity matches for active batch / donation
  useEffect(() => {
    if (!selectedBatch) {
      setMatches([]);
      return;
    }
    const matchingDonation = allListings.find(
      (l) => l.sku === selectedBatch.sku
    );
    const numericDonationId =
      matchingDonation && Number.isFinite(Number(matchingDonation.id))
        ? Number(matchingDonation.id)
        : undefined;

    fetchCharityMatches(numericDonationId, activeStore.id, dataMode)
      .then((res) => setMatches(res.matches))
      .catch(() => setMatches([]));
  }, [selectedBatch, allListings, activeStore.id, dataMode]);

  const recoveryChartData = useMemo<RecoveryMetricPoint[]>(() => {
    if (!selectedBatch) return [];
    const total = Math.max(selectedBatch.stockQuantity, 1);
    const soldPct = Math.min(
      100,
      Math.round((selectedBatch.predictedDemand / total) * 100)
    );
    const surplusPct = Math.min(
      100,
      Math.round((selectedBatch.estimatedSurplus / total) * 100)
    );
    const donatedUnits = allListings
      .filter((l) => l.sku === selectedBatch.sku)
      .reduce((acc, l) => acc + l.quantity, 0);
    const donatedPct = Math.min(100, Math.round((donatedUnits / total) * 100));
    const forecastedPct = Math.min(100, Math.max(soldPct, 55));

    return [
      { stage: "Sold", percentage: soldPct },
      { stage: "Forecast", percentage: forecastedPct },
      { stage: "Surplus", percentage: surplusPct, highlight: true },
      { stage: "Donated", percentage: donatedPct, highlight: donatedPct > 0 },
    ];
  }, [selectedBatch, allListings]);

  const handleRunForecast = async () => {
    setRunningForecast(true);
    try {
      const res = await runForecasts(activeStore.id, 7, dataMode);
      await loadAll();
      setStatusBanner(
        `Forecast refreshed: ${res.generatedCount} predictions (${res.modelVersion}).`
      );
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Failed to run forecasts."
      );
    } finally {
      setRunningForecast(false);
    }
  };

  const handleConfirmDonation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBatch) return;
    const qty = Math.max(1, Number(donateQty) || 1);
    setDonationError(null);
    setSubmittingDonation(true);
    try {
      const created = await createDonationListing(
        {
          storeId: activeStore.id,
          sku: selectedBatch.sku,
          productName: selectedBatch.productName,
          batchId: selectedBatch.batchCode,
          forecastId: selectedBatch.forecastId,
          quantity: qty,
          unit: selectedBatch.unit,
          expiryDate: selectedBatch.expiryDate,
          pickupWindowStart: pickupStart,
          pickupWindowEnd: pickupEnd,
          storageRequirement: selectedBatch.storageType,
          notes: `Verified and approved from AI Surplus Hub (${selectedBatch.batchCode}).`,
        },
        dataMode
      );
      addCreatedListing(activeStore.id, created);
      if (selectedBatch.recId) {
        setRecommendationOverride(selectedBatch.recId, "accepted");
      }
      setStatusBanner(
        `Approved donation listing: ${qty} ${selectedBatch.unit} of ${selectedBatch.productName} (${pickupStart}–${pickupEnd}).`
      );
      setApproveModalOpen(false);
    } catch (err) {
      setDonationError(
        err instanceof ApiClientError
          ? err.message
          : "Could not publish donation listing."
      );
    } finally {
      setSubmittingDonation(false);
    }
  };

  const handleSecondaryAction = (action: "markdown" | "monitor") => {
    if (!selectedBatch) return;
    if (selectedBatch.recId) {
      setRecommendationOverride(selectedBatch.recId, "accepted");
    }
    setStatusBanner(
      action === "markdown"
        ? `Markdown flagged for ${selectedBatch.productName} (${selectedBatch.batchCode}).`
        : `Batch ${selectedBatch.batchCode} set to Monitor.`
    );
  };

  const handleRequestAction = async (
    req: DonationRequest,
    nextStatus: DonationRequest["status"]
  ) => {
    try {
      await updateDonationRequestStatus(req.id, nextStatus, undefined, dataMode);
      setRequestOverride(req.id, nextStatus);
      setStatusBanner(
        `Updated request from ${req.charityName} to ${nextStatus}.`
      );
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to update request status."
      );
    }
  };

  if (previewState === "loading" || loading) {
    return (
      <RetailerLoadingState label="Loading AI Surplus Hub workspace" rows={5} />
    );
  }

  if (previewState === "error" || error) {
    return (
      <RetailerErrorState
        title="Could not load AI Surplus Hub"
        message={
          error ??
          "Failed to load store inventory and surplus forecasts from /api/v1."
        }
        onRetry={() => {
          setPreviewState("default");
          loadAll();
        }}
        showMockFallback={dataMode === "live"}
        onSwitchToMock={() => {
          setDataMode("mock");
          setPreviewState("default");
        }}
      />
    );
  }

  if (previewState === "empty" || enrichedBatches.length === 0) {
    return (
      <RetailerEmptyState
        title="No batches imported for this store"
        description={`Upload an .xlsx or .csv inventory workbook for ${activeStore.name} to populate surplus telemetry, Recharts recovery analytics, and charity matching.`}
        actionLabel={
          previewState === "empty" ? "Restore dashboard" : undefined
        }
        onAction={
          previewState === "empty"
            ? () => setPreviewState("default")
            : undefined
        }
        secondaryAction={
          <Button
            asChild
            className="rounded-xl bg-[#FF5A1F] text-white hover:bg-[#E54D16]"
          >
            <Link href="/retailer/upload">Upload .xlsx/.csv workbook</Link>
          </Button>
        }
      />
    );
  }

  const demandPct = selectedBatch
    ? Math.min(
        100,
        Math.round(
          (selectedBatch.predictedDemand /
            Math.max(selectedBatch.stockQuantity, 1)) *
            100
        )
      )
    : 0;
  const surplusPct = selectedBatch
    ? Math.min(
        100,
        Math.round(
          (selectedBatch.estimatedSurplus /
            Math.max(selectedBatch.stockQuantity, 1)) *
            100
        )
      )
    : 0;

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="flex h-full min-h-0 flex-col gap-3"
    >
      {statusBanner && (
        <div
          role="status"
          aria-live="polite"
          className="shrink-0 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            {statusBanner}
          </span>
          <Link
            href="/retailer/donations"
            className="font-semibold underline underline-offset-4"
          >
            Open Donation Requests
          </Link>
        </div>
      )}

      {/* 3-Column SaaS Inspection Grid (3 + 6 + 3 = 12 cols) */}
      <div className="grid flex-1 min-h-0 grid-cols-1 gap-3.5 lg:grid-cols-12 lg:overflow-hidden">
        {/* LEFT COLUMN (3 cols): AI Surplus Hub + 2x2 Telemetry + Batch & Action Card */}
        <motion.section
          variants={cardVariants}
          aria-label="AI Surplus Hub Inspector"
          className="lg:col-span-3 min-h-0 flex flex-col gap-2.5 overflow-hidden"
        >
          <div className="shrink-0 flex items-center justify-between">
            <h1 className="text-lg font-bold tracking-tight text-slate-900">
              <span className="text-[#FF5A1F]">AI</span> Surplus Hub
            </h1>
            <button
              type="button"
              onClick={handleRunForecast}
              disabled={runningForecast}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:border-[#D9410C] hover:text-[#D9410C] active:scale-[0.98] disabled:opacity-50"
            >
              <Play className="h-3 w-3" aria-hidden="true" />
              {runningForecast ? "Running..." : "Run Forecast"}
            </button>
          </div>

          {selectedBatch && (
            <AnimatePresence mode="wait">
              <motion.div
                key={selectedBatch.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18 }}
                className="flex flex-1 min-h-0 flex-col gap-2.5 overflow-hidden"
              >
                {/* 2x2 Telemetry Cards (compact, shrink-0) */}
                <div className="grid shrink-0 grid-cols-2 gap-2.5">
                  <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
                    <p className="text-[11px] font-medium text-slate-500">
                      Days to Expiry
                    </p>
                    <p className="mt-0.5 text-xl font-bold text-slate-900">
                      <AnimatedNumber value={selectedBatch.daysToExpiry} />
                      <span className="ml-1 text-xs font-normal text-slate-500">
                        d
                      </span>
                    </p>
                    <p className="font-mono text-[10px] text-slate-400">
                      {selectedBatch.hoursToExpiry}h left
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
                    <p className="text-[11px] font-medium text-slate-500">
                      Estimated Surplus
                    </p>
                    <p className="mt-0.5 text-xl font-bold text-[#FF5A1F]">
                      <AnimatedNumber value={selectedBatch.estimatedSurplus} />
                      <span className="ml-1 text-xs font-normal text-slate-500">
                        {selectedBatch.unit}
                      </span>
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Predicted unsold
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
                    <p className="text-[11px] font-medium text-slate-500">
                      Storage Condition
                    </p>
                    <p className="mt-0.5 text-sm font-bold capitalize text-slate-900">
                      {selectedBatch.storageType}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {selectedBatch.category}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
                    <p className="text-[11px] font-medium text-slate-500">
                      Risk Level
                    </p>
                    <div className="mt-1">
                      <Badge
                        variant={
                          selectedBatch.riskLevel === "high"
                            ? "destructive"
                            : selectedBatch.riskLevel === "medium"
                              ? "warning"
                              : "secondary"
                        }
                        className="capitalize whitespace-nowrap"
                      >
                        {selectedBatch.riskLevel} Risk
                      </Badge>
                    </div>
                  </div>
                </div>

                {/* Batch & Action Card: scrollable middle body + pinned footer */}
                <div className="flex flex-1 min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm">
                  {/* Card Header (shrink-0) */}
                  <div className="shrink-0 flex items-start justify-between gap-2 pb-2.5">
                    <div className="min-w-0">
                      <span className="block truncate whitespace-nowrap font-mono text-[11px] font-semibold text-[#D9410C]">
                        {selectedBatch.batchCode} · {selectedBatch.sku}
                      </span>
                      <h2 className="mt-0.5 text-sm font-bold leading-snug text-slate-900">
                        {selectedBatch.productName}
                      </h2>
                    </div>
                    <span className="shrink-0 whitespace-nowrap font-mono text-sm font-semibold text-slate-700">
                      ${selectedBatch.unitPrice.toFixed(2)}
                    </span>
                  </div>

                  {/* Scrollable Middle Body */}
                  <div
                    className={cn(
                      "flex-1 min-h-0 overflow-y-auto pr-1 space-y-2.5 pb-2.5",
                      THIN_SCROLLBAR
                    )}
                  >
                    <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#F5F6F8] p-2.5 text-xs">
                      <div className="flex flex-col justify-between">
                        <span className="whitespace-nowrap text-[11px] text-slate-500">
                          Stock Qty
                        </span>
                        <strong className="mt-0.5 whitespace-nowrap font-mono text-sm text-slate-900">
                          <AnimatedNumber value={selectedBatch.stockQuantity} />{" "}
                          {selectedBatch.unit}
                        </strong>
                      </div>
                      <div className="flex flex-col justify-between">
                        <span className="whitespace-nowrap text-[11px] text-slate-500">
                          Predicted Demand
                        </span>
                        <strong className="mt-0.5 whitespace-nowrap font-mono text-sm text-slate-900">
                          <AnimatedNumber
                            value={selectedBatch.predictedDemand}
                          />{" "}
                          {selectedBatch.unit}
                        </strong>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 text-xs text-slate-600 leading-relaxed">
                      <span className="mb-1 flex items-center gap-1 font-semibold text-slate-800">
                        <Sparkles
                          className="h-3.5 w-3.5 text-[#FF5A1F]"
                          aria-hidden="true"
                        />
                        AI Reason
                      </span>
                      {selectedBatch.reason}
                    </div>
                  </div>

                  {/* Fixed Action Footer (never cut off) */}
                  <div className="shrink-0 space-y-2 border-t border-slate-100 bg-white pt-2.5">
                    <label className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 text-[11px] leading-snug text-amber-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={foodSafetyChecked}
                        onChange={(e) => setFoodSafetyChecked(e.target.checked)}
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded border-amber-400 accent-[#D9410C]"
                      />
                      <span>
                        <strong>Human food-safety check:</strong> Verified
                        condition, packaging, and storage temperature.
                      </span>
                    </label>

                    <Button
                      type="button"
                      disabled={!foodSafetyChecked}
                      onClick={() => {
                        setDonationError(null);
                        setApproveModalOpen(true);
                      }}
                      className="h-9 w-full rounded-xl bg-[#D9410C] font-semibold text-white hover:bg-[#B83609] active:scale-[0.98] transition-[background-color,transform] disabled:bg-slate-200 disabled:text-slate-600 disabled:opacity-100"
                    >
                      <HandHeart className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Approve Donation</span>
                    </Button>

                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleSecondaryAction("markdown")}
                        className="h-8 rounded-xl border-slate-200 px-2 text-xs font-medium text-slate-700 whitespace-nowrap active:scale-[0.98]"
                      >
                        <Tag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Markdown</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleSecondaryAction("monitor")}
                        className="h-8 rounded-xl border-slate-200 px-2 text-xs font-medium text-slate-700 whitespace-nowrap active:scale-[0.98]"
                      >
                        <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Monitor</span>
                      </Button>
                    </div>
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          )}
        </motion.section>

        {/* CENTER COLUMN (6 cols): Top Hero Card + Bottom 2-Card Split */}
        <motion.section
          variants={cardVariants}
          aria-label="Batch Visualizer and Analytics"
          className="lg:col-span-6 min-h-0 flex flex-col gap-3.5 overflow-hidden"
        >
          {/* Top Hero Card (compact, shrink-0) */}
          <div className="shrink-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Batch &amp; Surplus Overview
                </h2>
                <p className="text-xs text-slate-500">
                  {selectedBatch
                    ? `${selectedBatch.productName} (${selectedBatch.batchCode})`
                    : "Select a batch to inspect"}
                </p>
              </div>

              {selectedBatch && (
                <Badge
                  variant="outline"
                  className="shrink-0 whitespace-nowrap rounded-full capitalize"
                >
                  {selectedBatch.storageType} Tier
                </Badge>
              )}
            </div>

            {/* Centered View Toggle */}
            <div className="flex justify-center">
              <div
                className="inline-flex rounded-full border border-slate-200/80 bg-[#F5F6F8] p-1"
                role="tablist"
                aria-label="Center overview mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={centerTab === "batch"}
                  onClick={() => setCenterTab("batch")}
                  className={cn(
                    "whitespace-nowrap rounded-full px-4 py-1 text-xs font-semibold transition-colors",
                    centerTab === "batch"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  )}
                >
                  Batch View
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={centerTab === "requests"}
                  onClick={() => setCenterTab("requests")}
                  className={cn(
                    "whitespace-nowrap rounded-full px-4 py-1 text-xs font-semibold transition-colors",
                    centerTab === "requests"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-800"
                  )}
                >
                  Charity Requests ({resolvedRequests.length})
                </button>
              </div>
            </div>

            {centerTab === "batch" && selectedBatch ? (
              <AnimatePresence mode="wait">
                <motion.div
                  key={`hero-${selectedBatch.id}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                  className="space-y-3"
                >
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-xl bg-[#F5F6F8] p-2.5">
                      <span className="text-[11px] font-medium text-slate-500">
                        Total Stock
                      </span>
                      <p className="mt-0.5 font-mono text-lg font-bold text-slate-900">
                        <AnimatedNumber value={selectedBatch.stockQuantity} />
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#F5F6F8] p-2.5">
                      <span className="text-[11px] font-medium text-slate-500">
                        Predicted Demand
                      </span>
                      <p className="mt-0.5 font-mono text-lg font-bold text-slate-900">
                        <AnimatedNumber value={selectedBatch.predictedDemand} />
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#FF5A1F]/10 p-2.5">
                      <span className="text-[11px] font-semibold text-[#D9410C]">
                        Surplus Units
                      </span>
                      <p className="mt-0.5 font-mono text-lg font-bold text-[#D9410C]">
                        <AnimatedNumber value={selectedBatch.estimatedSurplus} />
                      </p>
                    </div>
                  </div>

                  {/* Animated Stock vs Demand vs Surplus Bars */}
                  <div className="space-y-2">
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-slate-600">
                          Projected Demand Coverage
                        </span>
                        <span className="font-mono font-semibold text-slate-800">
                          {demandPct}%
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${demandPct}%` }}
                          transition={{
                            type: "spring",
                            stiffness: 300,
                            damping: 30,
                          }}
                          className="h-full rounded-full bg-slate-700"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-[#D9410C]">
                          Estimated Surplus Share
                        </span>
                        <span className="font-mono font-semibold text-[#D9410C]">
                          {surplusPct}%
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${surplusPct}%` }}
                          transition={{
                            type: "spring",
                            stiffness: 300,
                            damping: 30,
                          }}
                          className="h-full rounded-full bg-[#FF5A1F]"
                        />
                      </div>
                    </div>
                  </div>
                </motion.div>
              </AnimatePresence>
            ) : (
              <div
                className={cn(
                  "max-h-40 space-y-2 overflow-y-auto pr-1",
                  THIN_SCROLLBAR
                )}
              >
                {resolvedRequests.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    No charity requests submitted for {activeStore.name} yet.
                  </p>
                ) : (
                  resolvedRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200/80 bg-[#F5F6F8] p-2.5"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-900">
                            {req.charityName}
                          </span>
                          <Badge
                            variant={
                              req.status === "pending"
                                ? "warning"
                                : req.status === "approved"
                                  ? "info"
                                  : req.status === "picked_up"
                                    ? "success"
                                    : "destructive"
                            }
                            className="text-[10px]"
                          >
                            {req.status}
                          </Badge>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-600">
                          {req.requestedQty} {req.unit} · {req.productName} ·{" "}
                          {req.proposedPickupWindow}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {req.status === "pending" && (
                          <>
                            <Button
                              size="sm"
                              onClick={() =>
                                handleRequestAction(req, "approved")
                              }
                              className="h-7 rounded-lg bg-[#D9410C] px-2.5 text-xs text-white hover:bg-[#B83609]"
                            >
                              <Check className="h-3 w-3" aria-hidden="true" />
                              Accept
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                handleRequestAction(req, "declined")
                              }
                              className="h-7 rounded-lg px-2.5 text-xs"
                            >
                              <X className="h-3 w-3" aria-hidden="true" />
                              Decline
                            </Button>
                          </>
                        )}
                        {req.status === "approved" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              handleRequestAction(req, "picked_up")
                            }
                            className="h-7 rounded-lg px-2.5 text-xs"
                          >
                            <Truck className="h-3 w-3" aria-hidden="true" />
                            Mark Collected
                          </Button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Bottom 2-Card Row: flex-1 min-h-0 so chart and charity list fill remaining viewport */}
          <div className="grid flex-1 min-h-0 grid-cols-1 gap-3.5 overflow-hidden md:grid-cols-2">
            {/* Bottom-Left: Recharts Surplus & Recovery Overview */}
            <div className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <div className="shrink-0 mb-2">
                <h3 className="text-sm font-bold text-slate-900">
                  Surplus &amp; Recovery Overview
                </h3>
                <p className="text-xs text-slate-500">
                  Sold, Forecast, Surplus &amp; Donated share
                </p>
              </div>
              <div className="flex-1 min-h-0 w-full">
                <SurplusRecoveryChart data={recoveryChartData} />
              </div>
            </div>

            {/* Bottom-Right: Charity Matching & Pickup Window */}
            <div className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <div className="shrink-0 mb-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900">
                    Charity Matching &amp; Pickup Window
                  </h3>
                  <p className="text-xs text-slate-500">
                    Top eligible partners for this batch
                  </p>
                </div>
                <Badge
                  variant="outline"
                  className="shrink-0 whitespace-nowrap rounded-full text-[10px]"
                >
                  {dataMode === "mock" ? "Mock Match" : "Live Match"}
                </Badge>
              </div>

              <div
                className={cn(
                  "flex-1 min-h-0 overflow-y-auto pr-1 space-y-2.5",
                  THIN_SCROLLBAR
                )}
              >
                {matches.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">
                    Approve a donation listing to fetch live charity matches.
                  </p>
                ) : (
                  matches.map((match) => (
                    <div
                      key={match.charityId}
                      className="rounded-xl border border-slate-200/70 bg-[#F5F6F8] p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          {match.charityName}
                        </span>
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-[#FF5A1F]/10 px-2 py-0.5 font-mono text-[11px] font-bold text-[#D9410C]">
                          {Math.round(match.matchScore * 100)}% fit
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3" aria-hidden="true" />
                          {match.distanceLabel ?? match.location}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                          {match.capacityFit ?? "Capacity verified"}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          09:00–17:00
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </motion.section>

        {/* RIGHT COLUMN (3 cols): Recent Batches Feed with internal scrolling */}
        <motion.section
          variants={cardVariants}
          aria-label="Recent Batches Feed"
          className="lg:col-span-3 min-h-0 flex flex-col gap-2.5 overflow-hidden"
        >
          <div className="shrink-0 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Recent Batches ({filteredBatches.length})
            </h2>
            <Link
              href="/retailer/inventory"
              className="text-xs font-semibold text-[#D9410C] hover:underline"
            >
              Full table
            </Link>
          </div>

          <div
            className="shrink-0 flex gap-1.5 rounded-xl border border-slate-200/80 bg-white p-1"
            role="group"
            aria-label="Filter recent batches"
          >
            {(
              [
                { key: "all", label: "All" },
                { key: "high_risk", label: "High Risk" },
                { key: "donate", label: "Donate" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFeedFilter(tab.key)}
                aria-pressed={feedFilter === tab.key}
                className={cn(
                  "flex-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors",
                  feedFilter === tab.key
                    ? "bg-[#D9410C] text-white"
                    : "text-slate-600 hover:bg-slate-100"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div
            className={cn(
              "flex-1 min-h-0 overflow-y-auto pr-1 space-y-2.5",
              THIN_SCROLLBAR
            )}
          >
            {filteredBatches.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
                No batches match the active filter or search query.
              </div>
            ) : (
              filteredBatches.map((batch) => {
                const isSelected = selectedBatch?.id === batch.id;
                const isUrgent = batch.hoursToExpiry < 24;
                return (
                  <button
                    key={batch.id}
                    type="button"
                    onClick={() => setSelectedBatchId(batch.id)}
                    className="relative w-full rounded-2xl border border-slate-200/80 bg-white p-3.5 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9410C]"
                  >
                    {isSelected && (
                      <motion.div
                        layoutId="activeBatch"
                        transition={{
                          type: "spring",
                          stiffness: 380,
                          damping: 32,
                        }}
                        className="pointer-events-none absolute inset-0 rounded-2xl border-2 border-[#FF5A1F]"
                      />
                    )}
                    <div className="relative space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-slate-500">
                          {batch.batchCode}
                        </span>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold",
                            isUrgent
                              ? "bg-red-50 text-red-700"
                              : batch.riskLevel === "medium"
                                ? "bg-amber-50 text-amber-700"
                                : "bg-emerald-50 text-emerald-700"
                          )}
                        >
                          {isUrgent && (
                            <span className="relative flex h-2 w-2">
                              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75" />
                              <span className="relative inline-flex h-2 w-2 rounded-full bg-red-600" />
                            </span>
                          )}
                          {batch.hoursToExpiry}h
                        </span>
                      </div>

                      <p className="text-sm font-bold text-slate-900">
                        {batch.productName}
                      </p>

                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span>{batch.category}</span>
                        <span className="font-mono font-semibold text-slate-800">
                          {batch.stockQuantity} {batch.unit}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </motion.section>
      </div>

      {/* Approve Donation Modal */}
      <Dialog open={approveModalOpen} onOpenChange={setApproveModalOpen}>
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle>Approve Donation Listing</DialogTitle>
            <DialogDescription>
              Set the donation quantity and pickup window for{" "}
              <span className="font-mono font-semibold">
                {selectedBatch?.batchCode}
              </span>{" "}
              ({selectedBatch?.productName}).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmDonation} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="hub-donate-qty">
                Donation Quantity ({selectedBatch?.unit})
              </Label>
              <Input
                id="hub-donate-qty"
                type="number"
                min={1}
                max={selectedBatch?.stockQuantity ?? 999}
                value={donateQty}
                onChange={(e) => setDonateQty(e.target.value)}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="hub-pickup-start">Pickup Start</Label>
                <Input
                  id="hub-pickup-start"
                  type="time"
                  value={pickupStart}
                  onChange={(e) => setPickupStart(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hub-pickup-end">Pickup End</Label>
                <Input
                  id="hub-pickup-end"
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
                onClick={() => setApproveModalOpen(false)}
                className="rounded-xl"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submittingDonation}
                className="rounded-xl bg-[#FF5A1F] text-white hover:bg-[#E54D16]"
              >
                {submittingDonation ? "Publishing..." : "Publish Donation"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
