"use client";

import React from "react";
import { cn } from "@/lib/utils";
import type { InventoryItem, InventoryUrgency } from "./api/types";

interface SegmentConfig {
  key: InventoryUrgency;
  label: string;
  windowText: string;
  barClass: string;
  dotClass: string;
  activeRingClass: string;
}

const SEGMENTS: SegmentConfig[] = [
  {
    key: "critical",
    label: "Critical",
    windowText: "< 24h",
    barClass: "bg-red-600 hover:bg-red-700",
    dotClass: "bg-red-600",
    activeRingClass: "ring-2 ring-red-600 ring-offset-1 bg-urgency-critical-bg",
  },
  {
    key: "expiring_soon",
    label: "Expiring soon",
    windowText: "24–72h",
    barClass: "bg-amber-500 hover:bg-amber-600",
    dotClass: "bg-amber-500",
    activeRingClass: "ring-2 ring-amber-600 ring-offset-1 bg-urgency-soon-bg",
  },
  {
    key: "healthy",
    label: "Healthy",
    windowText: "3–7d",
    barClass: "bg-emerald-600 hover:bg-emerald-700",
    dotClass: "bg-emerald-600",
    activeRingClass: "ring-2 ring-emerald-700 ring-offset-1 bg-urgency-healthy-bg",
  },
  {
    key: "long_shelf",
    label: "Long shelf",
    windowText: "> 7d",
    barClass: "bg-blue-600 hover:bg-blue-700",
    dotClass: "bg-blue-600",
    activeRingClass: "ring-2 ring-blue-600 ring-offset-1 bg-urgency-long-bg",
  },
];

export function ShelfLifeStrip({
  items,
  selectedUrgency,
  onSelectUrgency,
}: {
  items: InventoryItem[];
  selectedUrgency: InventoryUrgency | "all";
  onSelectUrgency: (urgency: InventoryUrgency | "all") => void;
}) {
  const total = items.length;
  const counts: Record<InventoryUrgency, number> = {
    critical: 0,
    expiring_soon: 0,
    healthy: 0,
    long_shelf: 0,
  };

  for (const item of items) {
    counts[item.urgency] += 1;
  }

  return (
    <div className="rounded-lg border border-border bg-card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            Shelf-life urgency distribution
          </h2>
          <p className="text-xs text-muted-foreground">
            Select a band to filter batches by remaining hours to expiry.
          </p>
        </div>
        {selectedUrgency !== "all" && (
          <button
            type="button"
            onClick={() => onSelectUrgency("all")}
            className="text-xs font-medium text-primary underline-offset-4 hover:underline"
          >
            Show all {total} lots
          </button>
        )}
      </div>

      {/* Stacked proportion bar */}
      <div
        className="flex h-3 w-full overflow-hidden rounded-full bg-muted"
        role="group"
        aria-label="Shelf-life urgency proportion bar"
      >
        {SEGMENTS.map((segment) => {
          const count = counts[segment.key];
          if (count === 0 || total === 0) return null;
          const pct = (count / total) * 100;
          const isSelected = selectedUrgency === segment.key;
          return (
            <button
              key={segment.key}
              type="button"
              style={{ width: `${pct}%` }}
              onClick={() =>
                onSelectUrgency(isSelected ? "all" : segment.key)
              }
              aria-pressed={isSelected}
              aria-label={`Filter ${segment.label} (${segment.windowText}): ${count} lots`}
              className={cn(
                "h-full transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                segment.barClass,
                selectedUrgency !== "all" && !isSelected && "opacity-35"
              )}
            />
          );
        })}
      </div>

      {/* Filter pills */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onSelectUrgency("all")}
          aria-pressed={selectedUrgency === "all"}
          className={cn(
            "inline-flex items-center gap-2 rounded-md border border-border px-2.5 py-1 text-xs font-medium transition-colors",
            selectedUrgency === "all"
              ? "bg-foreground text-background border-foreground"
              : "bg-card text-foreground hover:bg-muted"
          )}
        >
          <span>All lots</span>
          <span className="font-mono tabular-nums">{total}</span>
        </button>

        {SEGMENTS.map((segment) => {
          const count = counts[segment.key];
          const isSelected = selectedUrgency === segment.key;
          return (
            <button
              key={segment.key}
              type="button"
              onClick={() =>
                onSelectUrgency(isSelected ? "all" : segment.key)
              }
              aria-pressed={isSelected}
              className={cn(
                "inline-flex items-center gap-2 rounded-md border border-border px-2.5 py-1 text-xs font-medium transition-colors",
                isSelected
                  ? segment.activeRingClass
                  : "bg-card text-foreground hover:bg-muted/70"
              )}
            >
              <span
                className={cn("h-2 w-2 rounded-full", segment.dotClass)}
                aria-hidden="true"
              />
              <span>
                {segment.label} ({segment.windowText})
              </span>
              <span className="font-mono tabular-nums font-semibold">
                {count}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
