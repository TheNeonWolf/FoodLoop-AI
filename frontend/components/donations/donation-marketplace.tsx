"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, Clock, MapPin, PackageOpen, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { fetchDonations } from "@/components/charity/api/client";
import { focusRing, PageHeader } from "@/components/charity/page-header";
import type { DonationListing } from "@/components/charity/types";
import { cn } from "@/lib/utils";
import { MetaRow, QuantityExpiryRow, SlipLine, sortByExpiry, StatusBadge } from "./donation-utils";

const CATEGORIES = ["All", "Dairy", "Produce", "Bakery", "Prepared Meals"];

export function DonationMarketplace() {
  const [items, setItems] = useState<DonationListing[]>([]);
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load(selected = category) {
    setLoading(true);
    setError("");
    try { setItems(await fetchDonations(selected || undefined)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load donations"); }
    finally { setLoading(false); }
  }

  useEffect(() => { void load(""); }, []);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const sorted = sortByExpiry(items);
    return needle ? sorted.filter((item) => `${item.productName} ${item.storeName}`.toLowerCase().includes(needle)) : sorted;
  }, [items, query]);
  const availableCount = items.filter((item) => item.quantityRemaining > 0).length;

  return (
    <div>
      <PageHeader
        title="Marketplace"
        subtitle="Surplus food from nearby retailers, soonest expiry first"
        aside={!loading && !error ? <p className="text-sm tabular-nums text-muted-foreground" aria-live="polite">{availableCount} available</p> : undefined}
      />
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            aria-label="Search listings"
            placeholder="Search product or store"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className={cn("h-9 w-full rounded-md border border-input bg-card pl-9 pr-3 text-sm placeholder:text-muted-foreground", focusRing)}
          />
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by category">
          {CATEGORIES.map((name) => {
            const value = name === "All" ? "" : name;
            const selected = category === value;
            return (
              <button
                key={name}
                type="button"
                aria-pressed={selected}
                onClick={() => { setCategory(value); void load(value); }}
                className={cn(
                  "h-8 whitespace-nowrap rounded-full border px-3 text-sm transition-colors",
                  focusRing,
                  selected ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-muted",
                )}
              >
                {name}
              </button>
            );
          })}
        </div>
      </div>
      {loading ? <MarketplaceSkeleton /> : error ? <StateBox message={error} retry={() => void load(category)} /> : visible.length === 0 ? <EmptyState /> : <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">{visible.map((item) => <DonationCard key={item.id} item={item} />)}</div>}
    </div>
  );
}

function DonationCard({ item }: { item: DonationListing }) {
  return (
    <Card className="flex h-full flex-col gap-4 rounded-xl p-5">
      <div className="space-y-1">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-base font-medium leading-6">{item.productName}</h2>
          <StatusBadge status={item.status} />
        </div>
        <SlipLine>Listing #{item.id} · {item.productId} · {item.storeName}</SlipLine>
      </div>
      <QuantityExpiryRow item={item} />
      <div className="space-y-2">
        <MetaRow icon={<Clock />}>Pickup: {item.pickupWindow}</MetaRow>
        <MetaRow icon={<MapPin />}>{item.storeName} · {item.storeLocation}</MetaRow>
      </div>
      <Button asChild className="mt-auto w-full"><Link href={`/charity/donations/${item.id}`} aria-label={`View listing ${item.productName}, listing ${item.id}`}>View listing</Link></Button>
    </Card>
  );
}

function MarketplaceSkeleton() {
  return (
    <div role="status" aria-label="Loading donations" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {[0, 1, 2].map((item) => (
        <Card key={item} className="flex h-full animate-pulse flex-col gap-4 rounded-xl p-5">
          <div className="h-6 w-2/3 rounded-md bg-muted" />
          <div className="h-4 w-full rounded-md bg-muted" />
          <div className="grid grid-cols-2 gap-4"><div className="h-14 rounded-md bg-muted" /><div className="h-14 rounded-md bg-muted" /></div>
          <div className="h-4 w-3/4 rounded-md bg-muted" />
          <div className="h-9 rounded-md bg-muted" />
        </Card>
      ))}
    </div>
  );
}

function EmptyState() {
  return <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center"><PackageOpen className="mx-auto h-4 w-4 text-muted-foreground" aria-hidden /><h2 className="mt-3 text-base font-medium">No listings right now</h2><p className="mt-1 text-sm text-muted-foreground">Check back later or change the category</p></div>;
}

function StateBox({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div role="alert" className="rounded-xl border border-urgency-critical/30 bg-urgency-critical-bg p-5">
      <div className="flex items-start gap-2">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-urgency-critical" aria-hidden />
        <div><p className="font-medium text-urgency-critical">Could not load listings</p><p className="mt-1 text-sm text-foreground">{message}</p><Button variant="outline" size="sm" className="mt-4" onClick={retry}>Try again</Button></div>
      </div>
    </div>
  );
}
