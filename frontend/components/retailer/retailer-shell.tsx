"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Boxes,
  Compass,
  FlaskConical,
  HandHeart,
  Menu,
  Store,
  TrendingDown,
  Upload,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { MOCK_DATA_BANNER_TEXT } from "./api/mock-data";
import type { DataMode, PreviewState } from "./api/types";
import { useRetailer } from "./retailer-context";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/retailer", label: "Demo entry", icon: Compass },
  { href: "/retailer/upload", label: "Inventory upload", icon: Upload },
  { href: "/retailer/inventory", label: "Inventory overview", icon: Boxes },
  {
    href: "/retailer/forecasts",
    label: "Forecasts & surplus",
    icon: TrendingDown,
  },
  {
    href: "/retailer/donations",
    label: "Donations & requests",
    icon: HandHeart,
  },
];

export function RetailerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const {
    activeStore,
    dataMode,
    setDataMode,
    previewState,
    setPreviewState,
  } = useRetailer();

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  const navContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-6">
        <div className="flex items-center justify-between px-2">
          <Link
            href="/retailer"
            className="flex items-center gap-2.5 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground font-semibold text-sm">
              SL
            </span>
            <div>
              <span className="block text-sm font-semibold leading-none">
                ShelfLine
              </span>
              <span className="block text-xs text-muted-foreground mt-0.5">
                Retailer console
              </span>
            </div>
          </Link>
        </div>

        <nav aria-label="Retailer navigation" className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/retailer"
                ? pathname === "/retailer"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-2 text-xs">
        <div className="flex items-center gap-2 font-medium text-foreground">
          <Store className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          <span className="truncate">{activeStore.name}</span>
        </div>
        <p className="text-muted-foreground">
          Store <span className="font-mono">{activeStore.code}</span> ·{" "}
          {activeStore.managerName}
        </p>
        <p className="text-[11px] text-muted-foreground leading-relaxed border-t border-border pt-2">
          Design prototype wired for future{" "}
          <code className="font-mono text-foreground">/api/v1</code> backend.
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      <a
        href="#retailer-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
      >
        Skip to main content
      </a>

      {/* Desktop fixed sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64 lg:border-r lg:border-border lg:bg-card">
        {navContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-foreground/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-72 border-r border-border bg-card shadow-xl">
            <div className="flex justify-end p-2">
              <Button
                variant="ghost"
                size="icon"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="h-[calc(100%-3rem)]">{navContent}</div>
          </aside>
        </div>
      )}

      {/* Main workspace column */}
      <div className="lg:pl-64 flex min-h-screen flex-col">
        <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur-sm">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-2.5">
              <Button
                variant="outline"
                size="icon"
                className="lg:hidden"
                aria-label="Open navigation menu"
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen(true)}
              >
                <Menu className="h-4 w-4" />
              </Button>
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="font-mono text-xs">
                  {activeStore.code}
                </Badge>
                <span className="text-sm font-medium text-foreground truncate max-w-[200px] sm:max-w-none">
                  {activeStore.name}
                </span>
              </div>
            </div>

            {/* Prototype controls: Data source & UI State inspector */}
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="retailer-data-mode">
                Data source mode
              </label>
              <select
                id="retailer-data-mode"
                aria-label="Data source mode"
                value={dataMode}
                onChange={(e) => setDataMode(e.target.value as DataMode)}
                className="h-8 rounded-md border border-input bg-card px-2.5 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="mock">Source: Mock data</option>
                <option value="live">Source: Live /api/v1</option>
              </select>

              <label className="sr-only" htmlFor="retailer-preview-state">
                Preview UI state
              </label>
              <select
                id="retailer-preview-state"
                aria-label="Preview UI state"
                value={previewState}
                onChange={(e) =>
                  setPreviewState(e.target.value as PreviewState)
                }
                className="h-8 rounded-md border border-input bg-card px-2.5 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="default">State: Default</option>
                <option value="loading">State: Loading</option>
                <option value="empty">State: Empty</option>
                <option value="error">State: Error</option>
              </select>
            </div>
          </div>

          {dataMode === "mock" && (
            <div
              role="note"
              className="border-t border-amber-200 bg-urgency-soon-bg/70 px-4 py-1.5 sm:px-6"
            >
              <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 text-xs text-urgency-soon">
                <span className="flex items-center gap-2 font-medium">
                  <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{MOCK_DATA_BANNER_TEXT}</span>
                </span>
                <span className="hidden sm:inline font-mono text-[11px]">
                  NEXT_PUBLIC_API_BASE_URL
                </span>
              </div>
            </div>
          )}
        </header>

        <main
          id="retailer-main-content"
          className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
