"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, CalendarDays, MapPin, PackageOpen, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fetchDonation, fetchMatches, mockMode, submitDonationRequest } from "@/components/charity/api/client";
import type { DonationListing, MatchCandidate } from "@/components/charity/types";

export function DonationDetailView({ donationId }: { donationId: number }) {
  const [donation, setDonation] = useState<DonationListing | null>(null);
  const [matches, setMatches] = useState<MatchCandidate[]>([]);
  const [isMock, setIsMock] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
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
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > donation.quantityRemaining) { setError(`Enter a quantity between 1 and ${donation.quantityRemaining}.`); return; }
    setSubmitting(true); setError(""); setSuccess("");
    try { await submitDonationRequest(donationId, quantity, notes.trim()); setSuccess("Request submitted. It is now pending retailer review."); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not submit request."); }
    finally { setSubmitting(false); }
  }

  if (loading) return <div className="h-80 animate-pulse rounded-xl border bg-slate-100" />;
  if (error && !donation) return <StateBox message={error} />;
  if (!donation) return <StateBox message="Donation not found." />;

  return <div className="space-y-5"><Link href="/donations" className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-950"><ArrowLeft className="h-4 w-4"/>Back to marketplace</Link><div className="grid gap-5 lg:grid-cols-[1fr_340px]"><Card><CardHeader><div className="flex items-start justify-between gap-3"><div><Badge>{donation.category}</Badge><CardTitle className="mt-2 text-xl">{donation.productName}</CardTitle></div><Badge variant="outline">{donation.quantityRemaining} remaining</Badge></div></CardHeader><CardContent className="space-y-5"><div className="grid gap-3 text-sm sm:grid-cols-2"><Info icon={<PackageOpen/>} label="Store" value={`${donation.storeName} · ${donation.storeLocation}`} /><Info icon={<CalendarDays/>} label="Expiry" value={donation.expiryDate} /><Info icon={<MapPin/>} label="Pickup window" value={donation.pickupWindow} /><Info icon={<Sparkles/>} label="Food suitability" value={`${donation.category} · suitability category shown by the store`}/></div><div className="rounded-lg border bg-slate-50 p-4"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">Matching reasons</p>{isMock && <p className="mt-1 text-xs text-amber-800">Advisory mock match — not a measured suitability or model result.</p>}<ul className="mt-2 space-y-2">{matches.length ? matches.filter((match) => match.charityId === "CHARITY-001").flatMap((match) => match.matchReasons).map((reason, index) => <li key={index} className="text-sm text-slate-700">• {reason}</li>) : <li className="text-sm text-slate-500">No match reasons were returned.</li>}</ul></div></CardContent></Card><Card><CardHeader><CardTitle>Request donation</CardTitle></CardHeader><CardContent className="space-y-4"><label className="block text-sm font-medium">Requested quantity<input type="number" min={1} max={donation.quantityRemaining} value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} className="mt-1 h-9 w-full rounded-md border border-input px-3"/></label><label className="block text-sm font-medium">Pickup or handling notes<textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={4} placeholder="Example: Refrigerated van available at 10:00" className="mt-1 w-full rounded-md border border-input px-3 py-2 text-sm"/></label>{error && <p role="alert" className="text-sm text-red-700">{error}</p>} {success && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{success}</p>}<Button className="w-full" disabled={submitting} onClick={submit}>{submitting ? "Submitting…" : "Submit request"}</Button>{mockMode() && <p className="text-xs text-slate-500">Mock mode: submission returns a clearly simulated request and does not reserve stock.</p>}</CardContent></Card></div></div>;
}

function Info({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) { return <div className="rounded-lg border p-3"><span className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-500">{icon}{label}</span><p className="mt-1 font-medium">{value}</p></div>; }
function StateBox({ message }: { message: string }) { return <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5"><p className="flex items-center gap-2 font-medium text-red-900"><AlertCircle className="h-5 w-5"/>Could not open donation</p><p className="mt-1 text-sm text-red-800">{message}</p></div>; }
