"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Clock, MapPin, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { fetchDonation, fetchMatches, mockMode, submitDonationRequest } from "@/components/charity/api/client";
import { focusRing, PageHeader } from "@/components/charity/page-header";
import type { DonationListing, MatchCandidate } from "@/components/charity/types";
import { cn } from "@/lib/utils";
import { MetaRow, QuantityExpiryRow, SlipLine, StatusBadge } from "./donation-utils";

const backLink = cn("mb-6 inline-flex items-center gap-2 rounded-md text-sm text-muted-foreground transition-colors hover:text-foreground", focusRing);
const fieldClass = cn("mt-1 w-full rounded-md border border-input bg-card px-3 text-sm", focusRing);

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

  if (loading) return <div role="status" aria-label="Loading donation" className="h-80 animate-pulse rounded-xl border border-border bg-muted" />;
  if (error && !donation) return <StateBox message={error} />;
  if (!donation) return <StateBox message="Donation not found." />;

  const reasons = matches.filter((match) => match.charityId === "CHARITY-001").flatMap((match) => match.matchReasons);

  return (
    <div>
      <Link href="/charity" className={backLink}><ArrowLeft className="h-4 w-4" aria-hidden />Marketplace</Link>
      <PageHeader title={donation.productName} subtitle="Request a quantity for your charity" />
      <div className="grid gap-4 lg:grid-cols-[1fr_340px] lg:items-start">
        <Card className="space-y-6 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2">
            <SlipLine>Listing #{donation.id} · {donation.productId} · {donation.storeName}</SlipLine>
            <StatusBadge status={donation.status} />
          </div>
          <QuantityExpiryRow item={donation} />
          <div className="space-y-2">
            <MetaRow icon={<Clock />}>Pickup window: <span className="tabular-nums">{donation.pickupWindow}</span></MetaRow>
            <MetaRow icon={<MapPin />}>{donation.storeName} · {donation.storeLocation}</MetaRow>
            <MetaRow icon={<Tag />}>{donation.category}</MetaRow>
          </div>
          <div className="border-t border-border pt-5">
            <h2 className="text-sm font-medium">Matching reasons</h2>
            {isMock && <p className="mt-1 text-xs text-urgency-soon">Advisory mock match — not a measured suitability or model result.</p>}
            <ul className="mt-2 space-y-1">{reasons.length ? reasons.map((reason, index) => <li key={index} className="text-sm text-muted-foreground">{reason}</li>) : <li className="text-sm text-muted-foreground">No match reasons were returned.</li>}</ul>
          </div>
        </Card>
        <Card className="rounded-xl p-5 lg:sticky lg:top-24">
          <h2 className="text-base font-medium">Your request</h2>
          <form className="mt-4 space-y-4" noValidate onSubmit={(event) => { event.preventDefault(); void submit(); }}>
            <label className="block text-sm font-medium">Requested quantity
              <input type="number" min={1} max={donation.quantityRemaining} value={Number.isNaN(quantity) ? "" : quantity} onChange={(event) => { setQuantity(Number(event.target.value)); setQuantityError(""); }} aria-invalid={!!quantityError} aria-describedby={quantityError ? "quantity-error" : undefined} className={cn(fieldClass, "h-9 tabular-nums")} />
            </label>
            {quantityError && <p id="quantity-error" className="text-sm text-urgency-critical">{quantityError}</p>}
            <label className="block text-sm font-medium">Pickup or handling notes (optional)
              <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={4} placeholder="Example: Refrigerated van available at 10:00" className={cn(fieldClass, "py-2")} />
            </label>
            {error && <p role="alert" className="rounded-md border border-urgency-critical/30 bg-urgency-critical-bg p-3 text-sm text-urgency-critical">{error}</p>}
            {success && <p role="status" className="rounded-md border border-urgency-healthy/30 bg-urgency-healthy-bg p-3 text-sm text-urgency-healthy">{success}</p>}
            <Button type="submit" className="w-full" disabled={submitting}>{submitting ? "Submitting…" : "Request donation"}</Button>
            {mockMode() && <p className="text-xs text-muted-foreground">Mock mode: submission returns a clearly simulated request and does not reserve stock.</p>}
          </form>
        </Card>
      </div>
    </div>
  );
}

function StateBox({ message }: { message: string }) {
  return (
    <div>
      <Link href="/charity" className={backLink}><ArrowLeft className="h-4 w-4" aria-hidden />Marketplace</Link>
      <div role="alert" className="rounded-xl border border-urgency-critical/30 bg-urgency-critical-bg p-5">
        <p className="flex items-center gap-2 font-medium text-urgency-critical"><AlertCircle className="h-4 w-4" aria-hidden />Could not open listing</p>
        <p className="mt-1 text-sm">{message}</p>
      </div>
    </div>
  );
}
