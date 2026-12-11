import { CalendarDays, Clock, PackageOpen } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { DonationListing } from "@/components/charity/types";

export function daysUntil(isoDate: string, now = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!m) return null;
  const expiry = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((expiry - today) / 86_400_000);
}

export function relativeExpiry(days: number | null): string {
  if (days === null) return "expiry unknown";
  if (days < 0) return "expired";
  if (days === 0) return "expires today";
  if (days === 1) return "expires tomorrow";
  return `expires in ${days} days`;
}

export function sortByExpiry(items: DonationListing[]): DonationListing[] {
  return [...items].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate) || a.id - b.id);
}

export function StatusBadge({ status }: { status: DonationListing["status"] }) {
  if (status === "available") return <Badge variant="success">Available</Badge>;
  if (status === "partially_claimed") return <Badge variant="warning">Partially claimed</Badge>;
  return <Badge variant="outline">{status.replace("_", " ")}</Badge>;
}

export function ExpiryLine({ date }: { date: string }) {
  const days = daysUntil(date);
  const warn = days !== null && days <= 2;
  return (
    <span className={`flex items-center gap-2 ${warn ? "font-medium text-urgency-soon" : ""}`}>
      <CalendarDays className="h-4 w-4 shrink-0" aria-hidden />
      <span>Expires {date} <span className="text-muted-foreground">({relativeExpiry(days)})</span></span>
    </span>
  );
}

export function QuantityMeter({ item }: { item: DonationListing }) {
  const pct = item.quantityListed > 0 ? Math.round((item.quantityRemaining / item.quantityListed) * 100) : 0;
  return (
    <div>
      <p className="flex items-center gap-2 text-sm font-medium"><PackageOpen className="h-4 w-4 shrink-0" aria-hidden />{item.quantityRemaining} of {item.quantityListed} left</p>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-label="Quantity remaining" aria-valuemin={0} aria-valuemax={item.quantityListed} aria-valuenow={item.quantityRemaining}>
        <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function PickupLine({ value }: { value: string }) {
  return <span className="flex items-center gap-2"><Clock className="h-4 w-4 shrink-0" aria-hidden />Pickup: {value}</span>;
}
