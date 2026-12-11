import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import type { DonationListing } from "@/components/charity/types";
import { cn } from "@/lib/utils";

export function daysUntil(isoDate: string, now = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!m) return null;
  const expiry = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((expiry - today) / 86_400_000);
}

export function relativeExpiry(days: number | null): string {
  if (days === null) return "Unknown";
  if (days < 0) return "Expired";
  if (days === 0) return "Today";
  return days === 1 ? "1 day" : `${days} days`;
}

export function sortByExpiry(items: DonationListing[]): DonationListing[] {
  return [...items].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate) || a.id - b.id);
}

export function StatusBadge({ status }: { status: DonationListing["status"] }) {
  if (status === "available") return <Badge variant="success" className="whitespace-nowrap">Available</Badge>;
  if (status === "partially_claimed") return <Badge variant="warning" className="whitespace-nowrap">Partially claimed</Badge>;
  const text = status.replace("_", " ");
  return <Badge variant="outline" className="whitespace-nowrap">{text.charAt(0).toUpperCase() + text.slice(1)}</Badge>;
}

/** The signature mono "pickup slip" line. */
export function SlipLine({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("font-mono text-xs text-muted-foreground", className)}>{children}</p>;
}

export function MetaRow({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return <div className="flex items-start gap-2 text-sm text-muted-foreground"><span className="mt-0.5 shrink-0 [&>svg]:h-4 [&>svg]:w-4" aria-hidden>{icon}</span><span className="min-w-0">{children}</span></div>;
}

/** The one emphasized element: days left, with the date beneath. */
export function ExpiryCountdown({ date }: { date: string }) {
  const days = daysUntil(date);
  const tone = days !== null && days <= 0 ? "bg-urgency-critical-bg text-urgency-critical" : days !== null && days <= 2 ? "text-urgency-soon" : "text-foreground";
  return (
    <div data-testid="expiry-countdown" className={cn("rounded-md px-2 py-1 text-right", tone)}>
      <p className="text-xs font-normal text-muted-foreground">Expires</p>
      <p className="text-lg font-medium leading-6 tabular-nums">{relativeExpiry(days)}</p>
      <p className="text-xs tabular-nums opacity-80">{date}</p>
    </div>
  );
}

export function QuantityMeter({ item }: { item: DonationListing }) {
  const pct = item.quantityListed > 0 ? Math.round((item.quantityRemaining / item.quantityListed) * 100) : 0;
  return (
    <div>
      <p className="text-xs text-muted-foreground">Quantity</p>
      <p className="mt-1 text-sm font-medium tabular-nums">{item.quantityRemaining} of {item.quantityListed} left</p>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Quantity remaining" aria-valuemin={0} aria-valuemax={item.quantityListed} aria-valuenow={item.quantityRemaining}>
        <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function QuantityExpiryRow({ item }: { item: DonationListing }) {
  return <div className="grid grid-cols-2 items-start gap-4"><QuantityMeter item={item} /><ExpiryCountdown date={item.expiryDate} /></div>;
}
