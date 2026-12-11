"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, PackageCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SlipLine } from "@/components/donations/donation-utils";
import { cn } from "@/lib/utils";
import { fetchRequests, mockMode, updateRequestStatus } from "./api/client";
import { focusRing, Notice, PageHeader } from "./page-header";
import type { DonationRequest, RequestStatus } from "./types";

const STATUS: Record<RequestStatus, { badge: string; variant: "success" | "secondary" | "outline" | "destructive"; note: string }> = {
  pending: { badge: "Pending review", variant: "secondary", note: "Pending retailer review" },
  approved: { badge: "Approved", variant: "success", note: "Approved — coordinate pickup with retailer" },
  collected: { badge: "Collected", variant: "success", note: "Collection confirmed" },
  cancelled: { badge: "Cancelled", variant: "outline", note: "Cancelled" },
  rejected: { badge: "Rejected", variant: "destructive", note: "Rejected" },
};

export function CharityRequestsView() {
  const [requests, setRequests] = useState<DonationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  async function load() {
    setLoading(true); setError("");
    try { setRequests(await fetchRequests()); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load requests."); }
    finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  async function cancelRequest(request: DonationRequest) {
    setUpdatingId(request.id); setError("");
    try {
      await updateRequestStatus(request.id, "cancelled");
      setRequests((items) => items.map((item) => item.id === request.id ? { ...item, status: "cancelled" } : item));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not cancel request.");
    } finally { setUpdatingId(null); }
  }

  return (
    <div>
      <PageHeader title="My requests" subtitle="Track pickups and cancel pending requests" />
      <div className="space-y-4">
        {mockMode() && <Notice>Mock/demo request data is active.</Notice>}
        {error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-urgency-critical/30 bg-urgency-critical-bg p-4 text-sm text-urgency-critical">
            <span className="flex items-center gap-2"><AlertCircle className="h-4 w-4 shrink-0" aria-hidden />{error}</span>
            <Button variant="outline" size="sm" onClick={() => void load()}>Try again</Button>
          </div>
        )}
        {loading ? <RequestsSkeleton /> : requests.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center"><PackageCheck className="mx-auto h-4 w-4 text-muted-foreground" aria-hidden /><h2 className="mt-3 text-base font-medium">No requests yet</h2><p className="mt-1 text-sm text-muted-foreground">Request a listing from the marketplace to track it here</p></div>
        ) : (
          <div className="grid gap-4">{requests.map((request) => <RequestCard key={request.id} request={request} updating={updatingId === request.id} onCancel={() => void cancelRequest(request)} />)}</div>
        )}
      </div>
    </div>
  );
}

function RequestsSkeleton() {
  return <div role="status" aria-label="Loading requests" className="grid gap-4">{[0, 1].map((item) => <Card key={item} className="animate-pulse space-y-4 rounded-xl p-5"><div className="h-5 w-1/3 rounded-md bg-muted" /><div className="h-4 w-1/2 rounded-md bg-muted" /><div className="h-8 rounded-md bg-muted" /></Card>)}</div>;
}

function RequestCard({ request, updating, onCancel }: { request: DonationRequest; updating: boolean; onCancel: () => void }) {
  const status = STATUS[request.status] ?? { badge: request.status, variant: "outline" as const, note: request.status };
  return (
    <Card className="space-y-4 rounded-xl p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-1">
          <SlipLine>Request #{request.id} · <Link href={`/charity/donations/${request.donationId}`} className={cn("rounded-sm underline-offset-2 hover:underline", focusRing)}>Donation #{request.donationId}</Link></SlipLine>
          <p className="text-base font-medium"><span className="tabular-nums">{request.requestedQuantity}</span> units requested</p>
        </div>
        <Badge variant={status.variant} className="whitespace-nowrap">{status.badge}</Badge>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{status.note}</p>
        {request.status === "pending" && <Button variant="outline" size="sm" className="ml-auto" disabled={updating} onClick={onCancel}>{updating ? "Cancelling…" : "Cancel request"}</Button>}
      </div>
      {request.status === "approved" && <p className="text-xs text-muted-foreground">Retailer confirms collection in the current request workflow.</p>}
      {request.notes && <p className="border-t border-border pt-4 text-sm text-muted-foreground">Notes: {request.notes}</p>}
    </Card>
  );
}
