"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, PackageOpen, Store } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fetchDonations } from "@/components/charity/api/client";
import type { DonationListing } from "@/components/charity/types";
import { ExpiryLine, PickupLine, QuantityMeter, sortByExpiry, StatusBadge } from "./donation-utils";

export function DonationMarketplace() {
  const [items, setItems] = useState<DonationListing[]>([]);
  const [category, setCategory] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load(selected = category) {
    setLoading(true);
    setError("");
    try { setItems(await fetchDonations(selected || undefined)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load donations."); }
    finally { setLoading(false); }
  }

  useEffect(() => { void load(""); }, []);

  const sorted = useMemo(() => sortByExpiry(items), [items]);
  const availableCount = items.filter((item) => item.quantityRemaining > 0).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-xl">
          <h1 className="text-2xl font-semibold tracking-tight">Donation marketplace</h1>
          <p className="mt-1 text-sm text-muted-foreground">Surplus food from retailers, listed by soonest expiry. Open a listing to request a quantity for your charity.</p>
          {!loading && !error && <p className="mt-2 text-sm font-medium" aria-live="polite">{availableCount} available {availableCount === 1 ? "listing" : "listings"}</p>}
        </div>
        <select aria-label="Filter by category" value={category} onChange={(event) => { setCategory(event.target.value); void load(event.target.value); }} className="h-9 rounded-md border border-input bg-card px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <option value="">All categories</option><option>Dairy</option><option>Produce</option><option>Bakery</option><option>Prepared Meals</option>
        </select>
      </div>
      {loading ? <MarketplaceSkeleton /> : error ? <StateBox message={error} retry={() => void load(category)} /> : sorted.length === 0 ? <EmptyState /> : <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{sorted.map((item) => <DonationCard key={item.id} item={item} />)}</div>}
    </div>
  );
}

function DonationCard({ item }: { item: DonationListing }) {
  return (
    <Card className="flex flex-col overflow-hidden">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2"><Badge variant="secondary">{item.category}</Badge><StatusBadge status={item.status} /></div>
        <CardTitle className="mt-2 text-lg">{item.productName}</CardTitle>
        <p className="font-mono text-xs text-muted-foreground">Listing #{item.id} · {item.productId}</p>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        <QuantityMeter item={item} />
        <div className="grid gap-2 text-sm text-muted-foreground">
          <span className="flex items-center gap-2"><Store className="h-4 w-4 shrink-0" aria-hidden />{item.storeName} · {item.storeLocation}</span>
          <ExpiryLine date={item.expiryDate} />
          <PickupLine value={item.pickupWindow} />
        </div>
        <Button asChild className="mt-auto w-full"><Link href={`/donations/${item.id}`} aria-label={`View and request ${item.productName}, listing ${item.id}`}>View &amp; request</Link></Button>
      </CardContent>
    </Card>
  );
}

function MarketplaceSkeleton() { return <div role="status" aria-label="Loading donations" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((item) => <div key={item} className="h-64 animate-pulse rounded-xl border bg-secondary" />)}</div>; }
function EmptyState() { return <div className="rounded-xl border border-dashed bg-card p-10 text-center"><PackageOpen className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden /><h2 className="mt-3 font-semibold">No donations available</h2><p className="mt-1 text-sm text-muted-foreground">Try another category or check back later.</p></div>; }
function StateBox({ message, retry }: { message: string; retry: () => void }) { return <div role="alert" className="rounded-xl border border-red-200 bg-urgency-critical-bg p-5"><div className="flex items-start gap-3"><AlertCircle className="h-5 w-5 text-urgency-critical" aria-hidden /><div><p className="font-medium text-urgency-critical">Could not load donations</p><p className="mt-1 text-sm text-foreground">{message}</p><Button variant="outline" size="sm" className="mt-3" onClick={retry}>Try again</Button></div></div></div>; }
