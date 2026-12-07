"use client";

import React, { createContext, useContext, useMemo, useState } from "react";
import { DEMO_STORES } from "./api/mock-data";
import type {
  DataMode,
  DonationListing,
  DonationRequest,
  InventoryImportSummary,
  PreviewState,
  RetailerStore,
  SurplusRecommendation,
} from "./api/types";

interface RetailerContextValue {
  stores: RetailerStore[];
  activeStore: RetailerStore;
  setActiveStoreId: (storeId: string) => void;
  dataMode: DataMode;
  setDataMode: (mode: DataMode) => void;
  previewState: PreviewState;
  setPreviewState: (state: PreviewState) => void;
  lastImportSummary: InventoryImportSummary | null;
  setLastImportSummary: (summary: InventoryImportSummary | null) => void;
  createdListingsByStore: Record<string, DonationListing[]>;
  addCreatedListing: (storeId: string, listing: DonationListing) => void;
  listingStatusOverrides: Record<string, DonationListing["status"]>;
  setListingStatusOverride: (
    listingId: string,
    status: DonationListing["status"]
  ) => void;
  requestOverrides: Record<
    string,
    { status: DonationRequest["status"]; declineReason?: string }
  >;
  setRequestOverride: (
    requestId: string,
    status: DonationRequest["status"],
    declineReason?: string
  ) => void;
  recommendationOverrides: Record<string, SurplusRecommendation["status"]>;
  setRecommendationOverride: (
    recId: string,
    status: SurplusRecommendation["status"]
  ) => void;
}

const RetailerContext = createContext<RetailerContextValue | null>(null);

function getDefaultDataMode(): DataMode {
  return process.env.NEXT_PUBLIC_DATA_MODE === "live" ? "live" : "mock";
}

export function RetailerProvider({
  children,
  initialMode,
  initialStoreId,
}: {
  children: React.ReactNode;
  initialMode?: DataMode;
  initialStoreId?: string;
}) {
  const [activeStoreId, setActiveStoreId] = useState<string>(
    initialStoreId ?? DEMO_STORES[0].id
  );
  const [dataMode, setDataMode] = useState<DataMode>(
    initialMode ?? getDefaultDataMode()
  );
  const [previewState, setPreviewState] = useState<PreviewState>("default");
  const [lastImportSummary, setLastImportSummary] =
    useState<InventoryImportSummary | null>(null);

  const [createdListingsByStore, setCreatedListingsByStore] = useState<
    Record<string, DonationListing[]>
  >({});
  const [listingStatusOverrides, setListingStatusOverrides] = useState<
    Record<string, DonationListing["status"]>
  >({});
  const [requestOverrides, setRequestOverrides] = useState<
    Record<
      string,
      { status: DonationRequest["status"]; declineReason?: string }
    >
  >({});
  const [recommendationOverrides, setRecommendationOverrides] = useState<
    Record<string, SurplusRecommendation["status"]>
  >({});

  const activeStore = useMemo(
    () =>
      DEMO_STORES.find((store) => store.id === activeStoreId) ?? DEMO_STORES[0],
    [activeStoreId]
  );

  const value = useMemo<RetailerContextValue>(
    () => ({
      stores: DEMO_STORES,
      activeStore,
      setActiveStoreId,
      dataMode,
      setDataMode,
      previewState,
      setPreviewState,
      lastImportSummary,
      setLastImportSummary,
      createdListingsByStore,
      addCreatedListing: (storeId, listing) => {
        setCreatedListingsByStore((prev) => ({
          ...prev,
          [storeId]: [listing, ...(prev[storeId] ?? [])],
        }));
      },
      listingStatusOverrides,
      setListingStatusOverride: (listingId, status) => {
        setListingStatusOverrides((prev) => ({ ...prev, [listingId]: status }));
      },
      requestOverrides,
      setRequestOverride: (requestId, status, declineReason) => {
        setRequestOverrides((prev) => ({
          ...prev,
          [requestId]: { status, declineReason },
        }));
      },
      recommendationOverrides,
      setRecommendationOverride: (recId, status) => {
        setRecommendationOverrides((prev) => ({ ...prev, [recId]: status }));
      },
    }),
    [
      activeStore,
      dataMode,
      previewState,
      lastImportSummary,
      createdListingsByStore,
      listingStatusOverrides,
      requestOverrides,
      recommendationOverrides,
    ]
  );

  return (
    <RetailerContext.Provider value={value}>
      {children}
    </RetailerContext.Provider>
  );
}

export function useRetailer(): RetailerContextValue {
  const ctx = useContext(RetailerContext);
  if (!ctx) {
    throw new Error("useRetailer must be used inside RetailerProvider");
  }
  return ctx;
}
