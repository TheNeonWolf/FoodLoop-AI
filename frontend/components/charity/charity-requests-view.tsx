"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Clock3, PackageCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fetchRequests, mockMode, updateRequestStatus } from "./api/client";
import type { DonationRequest } from "./types";

export function CharityRequestsView() {
  const [requests, setRequests] = useState<DonationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  async function load() {
    setLoading(true);
    setError("");
    try { setRequests(await fetchRequests()); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load requests."); }
    finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  async function cancelRequest(request: DonationRequest) {
    setUpdatingId(request.id);
    setError("");
    try {
      await updateRequestStatus(request.id, "cancelled");
      setRequests((items) => items.map((item) => item.id === request.id ? { ...item, status: "cancelled" } : item));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not cancel request.");
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div><p className="text-sm font-medium text-emerald-700">Donation activity</p><h1 className="text-2xl font-semibold">Request status &amp; collection</h1></div>
      {mockMode() && <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Mock/demo request data is active.</div>}
      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"><AlertCircle className="mr-2 inline h-4 w-4" />{error}</div>}
      {loading ? <div className="h-48 animate-pulse rounded-xl border bg-slate-100" /> : requests.length === 0 ? <div className="rounded-xl border border-dashed bg-white p-10 text-center"><PackageCheck className="mx-auto h-8 w-8 text-slate-400" /><h2 className="mt-3 font-semibold">No donation requests yet</h2></div> : <div className="space-y-3">{requests.map((request) => <RequestCard key={request.id} request={request} updating={updatingId === request.id} onCancel={() => void cancelRequest(request)} />)}</div>}
    </div>
  );
}

function RequestCard({ request, updating, onCancel }: { request: DonationRequest; updating: boolean; onCancel: () => void }) {
  const label = request.status === "approved" ? "Approved — coordinate pickup with retailer" : request.status === "pending" ? "Pending retailer review" : request.status === "collected" ? "Collection confirmed" : request.status === "cancelled" ? "Cancelled" : request.status === "rejected" ? "Rejected" : request.status;
  return (
    <Card>
      <CardHeader className="pb-3"><div className="flex items-start justify-between gap-3"><div><CardTitle>Request #{request.id}</CardTitle><p className="mt-1 text-sm text-slate-500">Donation #{request.donationId} · {request.requestedQuantity} units</p></div><Badge variant={request.status === "approved" ? "default" : "secondary"}>{request.status}</Badge></div></CardHeader>
      <CardContent>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-sm text-slate-700">{request.status === "approved" || request.status === "collected" ? <CheckCircle2 className="h-4 w-4 text-emerald-700" /> : <Clock3 className="h-4 w-4 text-slate-500" />}{label}</p>
          {request.status === "pending" && <Button variant="outline" size="sm" disabled={updating} onClick={onCancel}>{updating ? "Cancelling…" : "Cancel request"}</Button>}
          {request.status === "approved" && <p className="text-xs text-slate-500">Retailer confirms collection in the current request workflow.</p>}
        </div>
        {request.notes && <p className="mt-3 border-t pt-3 text-sm text-slate-600">Notes: {request.notes}</p>}
      </CardContent>
    </Card>
  );
}
