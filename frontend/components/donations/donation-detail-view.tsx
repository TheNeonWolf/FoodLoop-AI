"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, CalendarDays, Clock, Sparkles, Store } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fetchDonation, fetchMatches, mockMode, submitDonationRequest } from "@/components/charity/api/client";
import type { DonationListing, MatchCandidate } from "@/components/charity/types";
import { daysUntil, QuantityMeter, relativeExpiry, StatusBadge } from "./donation-utils";

const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function DonationDetailView({ donationId }: { donationId: number }) {
  const [donation, setDonation] = useState<DonationListing | null>(null);
  const [matches, setMatches] = useState<MatchCandidate[]>([]);
  const [isMock, setIsMock] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [quantityError, setQuantityError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([fetchDonation(donationId), fetchMatches(donationId)])
      .then(([listing, matchResult]) => { if (!active) return; setDonation(listing); setMatches(matchResult.matches); setIsMock(matchResult.isMock); setQuantity(Math.min(1, listing.quantityRemaining)); })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Could not load donation."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [donationId]);

  async function submit() {
    if (!donation) return;
    setError(""); setSuccess("");
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > donation.quantityRemaining) { setQuantityError(`Enter a whole number between 1 and ${donation.quantityRemaining}.`); return; }
    setQuantityError(""); setSubmitting(true);
    try { await submitDonationRequest(donationId, quantity, notes.trim()); setSuccess("Request submitted. It is now pending retailer review."); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not submit request."); }
    finally { setSubmitting(false); }
  }

  if (loading) return <div role="status" aria-label="Loading donation" className="h-80 animate-pulse rounded-xl border bg-secondary" />;
  if (error && !donation) return <StateBox message={error} />;
  if (!donation) return <StateBox message="Donation not found." />;

  const days = daysUntil(donation.expiryDate);
  const reasons = matches.filter((match) => match.charityId === "CHARITY-001").flatMap((match) => match.matchReasons);

  return (
    <div className="space-y-5">
      <Link href="/donations" className={`inline-flex items-center gap-2 rounded-sm text-sm text-muted-foreground hover:text-foreground ${focus}`}><ArrowLeft className="h-4 w-4" aria-hidden />Back to marketplace</Link>
      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2"><Badge variant="secondary">{donation.category}</Badge><StatusBadge status={donation.status} /></div>
            <CardTitle className="mt-2 text-xl">{donation.productName}</CardTitle>
            <p className="font-mono text-xs text-muted-foreground">Listing #{donation.id} · {donation.productId}</p>
          </CardHeader>
          <CardContent className="space-y-5">
            <QuantityMeter item={donation} />
            <div className="grid gap-3 text-sm sm:grid-cols-2">
              <Info icon={<Store />} label="Store" value={`${donation.storeName} · ${donation.storeLocation}`} />
              <Info icon={<CalendarDays />} label="Expiry" value={donation.expiryDate} note={relativeExpiry(days)} warn={days !== null && days <= 2} />
              <Info icon={<Clock />} label="Pickup window" value={donation.pickupWindow} />
              <Info icon={<Sparkles />} label="Food suitability" value={donation.category} note="Suitability category shown by the store" />
            </div>
            <div className="rounded-lg border bg-secondary/50 p-4">
              <h2 className="text-xs font-medium text-muted-foreground">Matching reasons</h2>
              {isMock && <p className="mt-1 text-xs text-urgency-soon">Advisory mock match — not a measured suitability or model result.</p>}
              <ul className="mt-2 space-y-2">{reasons.length ? reasons.map((reason, index) => <li key={index} className="text-sm">• {reason}</li>) : <li className="text-sm text-muted-foreground">No match reasons were returned.</li>}</ul>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Request donation</CardTitle></CardHeader>
          <CardContent>
            <form className="space-y-4" noValidate onSubmit={(event) => { event.preventDefault(); void submit(); }}>
              <label className="block text-sm font-medium">Requested quantity
                <input type="number" min={1} max={donation.quantityRemaining} value={Number.isNaN(quantity) ? "" : quantity} onChange={(event) => { setQuantity(Number(event.target.value)); setQuantityError(""); }} aria-invalid={!!quantityError} aria-describedby={quantityError ? "quantity-error" : undefined} className={`mt-1 h-9 w-full rounded-md border border-input bg-card px-3 ${focus}`} />
              </label>
              {quantityError && <p id="quantity-error" className="-mt-2 text-sm text-urgency-critical">{quantityError}</p>}
              <label className="block text-sm font-medium">Pickup or handling notes
                <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={4} placeholder="Example: Refrigerated van available at 10:00" className={`mt-1 w-full rounded-md border border-input bg-card px-3 py-2 text-sm ${focus}`} />
              </label>
              {error && <p role="alert" className="rounded-lg border border-red-200 bg-urgency-critical-bg p-3 text-sm text-urgency-critical">{error}</p>}
              {success && <p role="status" className="rounded-lg border border-emerald-200 bg-urgency-healthy-bg p-3 text-sm text-urgency-healthy">{success}</p>}
              <Button type="submit" className="w-full" disabled={submitting}>{submitting ? "Submitting…" : "Submit request"}</Button>
              {mockMode() && <p className="text-xs text-muted-foreground">Mock mode: submission returns a clearly simulated request and does not reserve stock.</p>}
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Info({ icon, label, value, note, warn }: { icon: React.ReactNode; label: string; value: string; note?: string; warn?: boolean }) {
  return <div className="rounded-lg border p-3"><span className="flex items-center gap-2 text-xs font-medium text-muted-foreground [&>svg]:h-4 [&>svg]:w-4">{icon}{label}</span><p className="mt-1 font-medium">{value}</p>{note && <p className={`text-xs ${warn ? "font-medium text-urgency-soon" : "text-muted-foreground"}`}>{note}</p>}</div>;
}

function StateBox({ message }: { message: string }) {
  return <div role="alert" className="rounded-xl border border-red-200 bg-urgency-critical-bg p-5"><p className="flex items-center gap-2 font-medium text-urgency-critical"><AlertCircle className="h-5 w-5" aria-hidden />Could not open donation</p><p className="mt-1 text-sm">{message}</p><Link href="/donations" className="mt-3 inline-block text-sm underline">Back to marketplace</Link></div>;
}
