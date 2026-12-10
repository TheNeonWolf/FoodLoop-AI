"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, CalendarDays, MapPin, PackageOpen } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fetchDonations } from "@/components/charity/api/client";
import type { DonationListing } from "@/components/charity/types";

export function DonationMarketplace() {
  const [items, setItems] = useState<DonationListing[]>([]);
  const [category, setCategory] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load(selected = category) {
    setLoading(true);
    setError("");
    try {
      setItems(await fetchDonations(selected || undefined));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load donations.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load("");
  }, []);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-emerald-700">Available listings</p>
          <h1 className="text-2xl font-semibold">Donation marketplace</h1>
        </div>
        <select
          aria-label="Filter by category"
          value={category}
          onChange={(event) => {
            setCategory(event.target.value);
            void load(event.target.value);
          }}
          className="h-9 rounded-md border border-input bg-white px-3 text-sm"
        >
          <option value="">All categories</option>
          <option>Dairy</option>
          <option>Produce</option>
          <option>Bakery</option>
          <option>Prepared Meals</option>
        </select>
      </div>

      {loading ? (
        <MarketplaceSkeleton />
      ) : error ? (
        <StateBox message={error} retry={() => void load(category)} />
      ) : items.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((item) => (
            <DonationCard key={item.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}

function DonationCard({ item }: { item: DonationListing }) {
  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <Badge variant="secondary">{item.category}</Badge>
            <CardTitle className="mt-2">{item.productName}</CardTitle>
          </div>
          <Badge variant="outline">{item.quantityRemaining} units</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-2 text-sm text-slate-600">
          <span className="flex items-center gap-2">
            <PackageOpen className="h-4 w-4 text-emerald-700" />
            {item.storeName} · {item.storeLocation}
          </span>
          <span className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-emerald-700" />
            Expires {item.expiryDate}
          </span>
          <span className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-emerald-700" />
            Pickup: {item.pickupWindow}
          </span>
        </div>
        <Button asChild className="w-full">
          <Link href={`/donations/${item.id}`}>View &amp; request</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

function MarketplaceSkeleton() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {[0, 1].map((item) => (
        <div key={item} className="h-64 animate-pulse rounded-xl border bg-slate-100" />
      ))}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="rounded-xl border border-dashed bg-white p-10 text-center">
      <PackageOpen className="mx-auto h-8 w-8 text-slate-400" />
      <h2 className="mt-3 font-semibold">No donations available</h2>
      <p className="mt-1 text-sm text-slate-500">Try another category or check back later.</p>
    </div>
  );
}

function StateBox({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5">
      <div className="flex items-start gap-3">
        <AlertCircle className="h-5 w-5 text-red-700" />
        <div>
          <p className="font-medium text-red-900">Could not load donations</p>
          <p className="mt-1 text-sm text-red-800">{message}</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={retry}>
            Try again
          </Button>
        </div>
      </div>
    </div>
  );
}
