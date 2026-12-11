"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Clock, Plus, ShieldAlert, Truck, X } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ApiClientError,
  createDonationListing,
  fetchDonationsAndRequests,
  updateDonationListingStatus,
  updateDonationRequestStatus,
} from "./api/client";
import type {
  DonationListing,
  DonationRequest,
  StorageType,
} from "./api/types";
import { useRetailer } from "./retailer-context";
import {
  RetailerEmptyState,
  RetailerErrorState,
  RetailerLoadingState,
} from "./state-views";

export function DonationsManagementView() {
  const {
    activeStore,
    dataMode,
    setDataMode,
    previewState,
    setPreviewState,
    createdListingsByStore,
    addCreatedListing,
    listingStatusOverrides,
    setListingStatusOverride,
    requestOverrides,
    setRequestOverride,
  } = useRetailer();

  const [baseListings, setBaseListings] = useState<DonationListing[]>([]);
  const [baseRequests, setBaseRequests] = useState<DonationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [liveNotice, setLiveNotice] = useState<string | null>(null);

  // Create listing modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [formSku, setFormSku] = useState("");
  const [formProductName, setFormProductName] = useState("");
  const [formQuantity, setFormQuantity] = useState("20");
  const [formUnit, setFormUnit] = useState("packs");
  const [formExpiryDate, setFormExpiryDate] = useState(() => new Date().toLocaleDateString("en-CA"));
  const [formPickupStart, setFormPickupStart] = useState("16:00");
  const [formPickupEnd, setFormPickupEnd] = useState("18:30");
  const [formStorage, setFormStorage] = useState<StorageType>("chilled");
  const [formNotes, setFormNotes] = useState("");
  const [submittingCreate, setSubmittingCreate] = useState(false);

  // Decline modal state
  const [decliningRequest, setDecliningRequest] =
    useState<DonationRequest | null>(null);
  const [declineReason, setDeclineReason] = useState(
    "Stock already cleared via store markdown."
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchDonationsAndRequests(activeStore.id, dataMode);
      setBaseListings(data.listings);
      setBaseRequests(data.requests);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load donation listings and requests."
      );
    } finally {
      setLoading(false);
    }
  }, [activeStore.id, dataMode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const listings = useMemo(() => {
    const extra = createdListingsByStore[activeStore.id] ?? [];
    const combined = [...extra, ...baseListings];
    return combined.map((listing) => ({
      ...listing,
      status: listingStatusOverrides[listing.id] ?? listing.status,
    }));
  }, [
    createdListingsByStore,
    activeStore.id,
    baseListings,
    listingStatusOverrides,
  ]);

  const requests = useMemo(
    () =>
      baseRequests.map((req) => {
        const override = requestOverrides[req.id];
        return override
          ? {
              ...req,
              status: override.status,
              declineReason: override.declineReason ?? req.declineReason,
            }
          : req;
      }),
    [baseRequests, requestOverrides]
  );

  const pendingRequests = requests.filter((r) => r.status === "pending");
  const scheduledPickups = requests.filter((r) => r.status === "approved");
  const activeListings = listings.filter(
    (l) => l.status === "active" || l.status === "scheduled"
  );
  const historyRequests = requests.filter(
    (r) => r.status === "picked_up" || r.status === "declined"
  );
  const historyListings = listings.filter(
    (l) => l.status === "completed" || l.status === "cancelled"
  );

  const handleApproveRequest = async (req: DonationRequest) => {
    try {
      await updateDonationRequestStatus(req.id, "approved", undefined, dataMode);
      setRequestOverride(req.id, "approved");
      setListingStatusOverride(req.donationId, "scheduled");
      setLiveNotice(
        `Approved pickup request from ${req.charityName} for ${req.productName}.`
      );
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to approve pickup request."
      );
    }
  };

  const handleConfirmDecline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decliningRequest) return;
    try {
      await updateDonationRequestStatus(
        decliningRequest.id,
        "declined",
        declineReason,
        dataMode
      );
      setRequestOverride(decliningRequest.id, "declined", declineReason);
      setLiveNotice(
        `Declined pickup request from ${decliningRequest.charityName}.`
      );
      setDecliningRequest(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to decline pickup request."
      );
      setDecliningRequest(null);
    }
  };

  const handleMarkPickedUp = async (req: DonationRequest) => {
    try {
      await updateDonationRequestStatus(
        req.id,
        "picked_up",
        undefined,
        dataMode
      );
      setRequestOverride(req.id, "picked_up");
      setListingStatusOverride(req.donationId, "completed");
      setLiveNotice(
        `Marked ${req.productName} as picked up by ${req.charityName}.`
      );
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to mark pickup complete."
      );
    }
  };

  const handleCancelListing = async (listing: DonationListing) => {
    try {
      await updateDonationListingStatus(listing.id, "cancelled", dataMode);
      setListingStatusOverride(listing.id, "cancelled");
      setLiveNotice(`Cancelled donation listing for ${listing.productName}.`);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to cancel donation listing."
      );
    }
  };

  const handleCreateListingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setSubmittingCreate(true);
    try {
      const created = await createDonationListing(
        {
          storeId: activeStore.id,
          sku: formSku.trim() || "SKU-NEW",
          productName: formProductName.trim(),
          quantity: Math.max(1, Number(formQuantity) || 1),
          unit: formUnit.trim() || "units",
          expiryDate: formExpiryDate,
          pickupWindowStart: formPickupStart,
          pickupWindowEnd: formPickupEnd,
          storageRequirement: formStorage,
          notes: formNotes.trim() || undefined,
        },
        dataMode
      );
      addCreatedListing(activeStore.id, created);
      setLiveNotice(
        `Published donation listing for ${created.quantity} ${created.unit} of ${created.productName}.`
      );
      setCreateOpen(false);
      setFormSku("");
      setFormProductName("");
      setFormNotes("");
    } catch (err) {
      setCreateError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to create donation listing."
      );
    } finally {
      setSubmittingCreate(false);
    }
  };

  if (previewState === "loading" || loading) {
    return (
      <RetailerLoadingState
        label="Loading donation listings and charity requests"
        rows={4}
      />
    );
  }

  if (previewState === "error" || error) {
    return (
      <RetailerErrorState
        title="Could not load donations"
        message={
          error ??
          "GET /api/v1/donations or /api/v1/donation-requests failed."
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

  const isEmptyDataset =
    previewState === "empty" ||
    (listings.length === 0 && requests.length === 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Donations &amp; charity requests
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Publish surplus offers and coordinate pickup windows with verified
            local charity partners.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New donation listing
        </Button>
      </div>

      {liveNotice && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-emerald-200 bg-urgency-healthy-bg/70 px-4 py-2.5 text-sm text-urgency-healthy"
        >
          {liveNotice}
        </div>
      )}

      <Alert variant="warning">
        <ShieldAlert className="h-4 w-4" aria-hidden="true" />
        <AlertTitle>Human food-safety check required</AlertTitle>
        <AlertDescription>
          Staff must verify packaging integrity, storage temperature, and food
          safety before publishing a donation or releasing stock for pickup.
        </AlertDescription>
      </Alert>

      {isEmptyDataset ? (
        <RetailerEmptyState
          title="No active donations or charity requests"
          description="Publish your first surplus lot so nearby charities can request a refrigerated or ambient pickup."
          actionLabel={
            previewState === "empty"
              ? "Restore donations view"
              : "New donation listing"
          }
          onAction={() => {
            if (previewState === "empty") {
              setPreviewState("default");
            } else {
              setCreateOpen(true);
            }
          }}
        />
      ) : (
        <Tabs defaultValue="incoming">
          <TabsList>
            <TabsTrigger value="incoming">
              Incoming requests ({pendingRequests.length})
            </TabsTrigger>
            <TabsTrigger value="scheduled">
              Scheduled pickups ({scheduledPickups.length})
            </TabsTrigger>
            <TabsTrigger value="listings">
              Active listings ({activeListings.length})
            </TabsTrigger>
            <TabsTrigger value="history">
              History ({historyRequests.length + historyListings.length})
            </TabsTrigger>
          </TabsList>

          {/* Tab 1: Incoming Requests */}
          <TabsContent value="incoming" className="space-y-3">
            {pendingRequests.length === 0 ? (
              <RetailerEmptyState
                title="No pending charity requests"
                description="All incoming pickup requests have been reviewed. New requests will appear here as charities claim active listings."
              />
            ) : (
              pendingRequests.map((req) => (
                <Card key={req.id}>
                  <CardContent className="p-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="warning">Pending review</Badge>
                        <span className="text-xs text-muted-foreground">
                          {req.charityContact}
                        </span>
                      </div>
                      <h2 className="text-base font-semibold text-foreground">
                        {req.charityName}
                      </h2>
                      <p className="text-sm text-foreground">
                        Requested{" "}
                        <strong className="font-mono tabular-nums">
                          {req.requestedQty} {req.unit}
                        </strong>{" "}
                        of {req.productName}
                      </p>
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        Proposed window: {req.proposedPickupWindow}
                      </p>
                      {req.notes && (
                        <p className="text-xs text-muted-foreground">
                          Note: {req.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2 shrink-0">
                      <Button
                        size="sm"
                        onClick={() => handleApproveRequest(req)}
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Approve pickup
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setDecliningRequest(req)}
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        Decline
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>

          {/* Tab 2: Scheduled Pickups */}
          <TabsContent value="scheduled" className="space-y-3">
            {scheduledPickups.length === 0 ? (
              <RetailerEmptyState
                title="No scheduled pickups"
                description="Approve an incoming charity request to schedule a dock handoff."
              />
            ) : (
              scheduledPickups.map((req) => (
                <Card key={req.id}>
                  <CardContent className="p-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Badge variant="info">Scheduled</Badge>
                        <span className="text-xs text-muted-foreground">
                          {req.charityContact}
                        </span>
                      </div>
                      <h2 className="text-base font-semibold text-foreground">
                        {req.charityName} — {req.productName}
                      </h2>
                      <p className="text-xs text-muted-foreground">
                        Quantity:{" "}
                        <strong className="font-mono text-foreground">
                          {req.requestedQty} {req.unit}
                        </strong>{" "}
                        · Window: {req.proposedPickupWindow}
                      </p>
                      {req.notes && (
                        <p className="text-xs text-muted-foreground">
                          {req.notes}
                        </p>
                      )}
                    </div>
                    <Button
                      size="sm"
                      onClick={() => handleMarkPickedUp(req)}
                    >
                      <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                      Mark picked up
                    </Button>
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>

          {/* Tab 3: Active Listings */}
          <TabsContent value="listings" className="space-y-3">
            {activeListings.length === 0 ? (
              <RetailerEmptyState
                title="No active surplus listings"
                description="Create a donation listing from inventory or recommendations to notify local partner charities."
                actionLabel="New donation listing"
                onAction={() => setCreateOpen(true)}
              />
            ) : (
              activeListings.map((listing) => (
                <Card key={listing.id}>
                  <CardContent className="p-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={
                            listing.status === "scheduled" ? "info" : "success"
                          }
                        >
                          {listing.status === "scheduled"
                            ? "Pickup scheduled"
                            : "Open offer"}
                        </Badge>
                        <span className="font-mono text-xs text-muted-foreground">
                          {listing.sku}
                        </span>
                        <Badge variant="outline" className="capitalize">
                          {listing.storageRequirement}
                        </Badge>
                      </div>
                      <h2 className="text-base font-semibold text-foreground">
                        {listing.productName} —{" "}
                        <span className="font-mono tabular-nums">
                          {listing.quantity} {listing.unit}
                        </span>
                      </h2>
                      <p className="text-xs text-muted-foreground">
                        Pickup window: {listing.pickupWindowStart}
                        {listing.pickupWindowEnd
                          ? ` – ${listing.pickupWindowEnd}`
                          : ""}{" "}
                        · Use by{" "}
                        <span className="font-mono">{listing.expiryDate}</span>
                      </p>
                      {listing.quantityRemaining !== undefined && (
                        <p className="text-xs text-muted-foreground font-mono">
                          Remaining: {listing.quantityRemaining} · Reserved:{" "}
                          {listing.quantityReserved ?? 0} · Collected:{" "}
                          {listing.quantityCollected ?? 0}
                        </p>
                      )}
                      {listing.notes && (
                        <p className="text-xs text-muted-foreground">
                          {listing.notes}
                        </p>
                      )}
                    </div>

                    {dataMode === "mock" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleCancelListing(listing)}
                      >
                        Cancel listing
                      </Button>
                    )}
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>

          {/* Tab 4: History */}
          <TabsContent value="history" className="space-y-3">
            {historyRequests.length === 0 && historyListings.length === 0 ? (
              <RetailerEmptyState
                title="No completed or declined donations yet"
                description="Completed pickups and cancelled offers for this store will be logged here."
              />
            ) : (
              <>
                {historyRequests.map((req) => (
                  <Card key={req.id}>
                    <CardContent className="p-4 space-y-1">
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={
                            req.status === "picked_up"
                              ? "success"
                              : "destructive"
                          }
                        >
                          {req.status === "picked_up"
                            ? "Picked up"
                            : "Declined"}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {req.proposedPickupWindow}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-foreground">
                        {req.charityName} — {req.requestedQty} {req.unit}{" "}
                        {req.productName}
                      </p>
                      {req.declineReason && (
                        <p className="text-xs text-muted-foreground">
                          Reason: {req.declineReason}
                        </p>
                      )}
                    </CardContent>
                  </Card>
                ))}
                {historyListings
                  .filter((l) => l.status === "cancelled")
                  .map((listing) => (
                    <Card key={listing.id}>
                      <CardContent className="p-4 space-y-1">
                        <Badge variant="secondary">Cancelled listing</Badge>
                        <p className="text-sm font-semibold text-foreground">
                          {listing.productName} ({listing.quantity}{" "}
                          {listing.unit})
                        </p>
                      </CardContent>
                    </Card>
                  ))}
              </>
            )}
          </TabsContent>
        </Tabs>
      )}

      {/* New donation listing dialog */}
      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (open) setCreateError(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New donation listing</DialogTitle>
            <DialogDescription>
              Publish surplus food from store{" "}
              <span className="font-mono">{activeStore.code}</span> to{" "}
              <code className="font-mono text-xs">POST /api/v1/donations</code>.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateListingSubmit} className="space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="don-sku">SKU</Label>
                <Input
                  id="don-sku"
                  placeholder="DRY-1089"
                  value={formSku}
                  onChange={(e) => setFormSku(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="don-storage">Storage requirement</Label>
                <select
                  id="don-storage"
                  value={formStorage}
                  onChange={(e) =>
                    setFormStorage(e.target.value as StorageType)
                  }
                  className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm"
                >
                  <option value="chilled">Chilled</option>
                  <option value="frozen">Frozen</option>
                  <option value="ambient">Ambient</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="don-product">Product name</Label>
              <Input
                id="don-product"
                placeholder="Whole Pasture Milk 1L"
                value={formProductName}
                onChange={(e) => setFormProductName(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="don-qty">Quantity</Label>
                <Input
                  id="don-qty"
                  type="number"
                  min={1}
                  value={formQuantity}
                  onChange={(e) => setFormQuantity(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="don-unit">Unit</Label>
                <Input
                  id="don-unit"
                  value={formUnit}
                  onChange={(e) => setFormUnit(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="don-expiry">Expiry date</Label>
                <Input
                  id="don-expiry"
                  type="date"
                  value={formExpiryDate}
                  onChange={(e) => setFormExpiryDate(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="don-start">Pickup start</Label>
                <Input
                  id="don-start"
                  type="time"
                  value={formPickupStart}
                  onChange={(e) => setFormPickupStart(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="don-end">Pickup end</Label>
                <Input
                  id="don-end"
                  type="time"
                  value={formPickupEnd}
                  onChange={(e) => setFormPickupEnd(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="don-notes">Dock instructions (optional)</Label>
              <Input
                id="don-notes"
                placeholder="Receiving dock B, call extension 204"
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
              />
            </div>

            {createError ? (
              <p role="alert" className="text-sm text-destructive">
                {createError}
              </p>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submittingCreate}>
                {submittingCreate ? "Publishing..." : "Publish donation"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Decline request dialog */}
      <Dialog
        open={Boolean(decliningRequest)}
        onOpenChange={(open) => {
          if (!open) setDecliningRequest(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Decline pickup request</DialogTitle>
            <DialogDescription>
              Provide a brief reason for {decliningRequest?.charityName}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmDecline} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="decline-reason">Reason</Label>
              <Input
                id="decline-reason"
                value={declineReason}
                onChange={(e) => setDeclineReason(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDecliningRequest(null)}
              >
                Keep pending
              </Button>
              <Button type="submit" variant="destructive">
                Confirm decline
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
