"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Bell,
  Boxes,
  FlaskConical,
  HandHeart,
  HeartHandshake,
  HelpCircle,
  LayoutDashboard,
  Menu,
  Search,
  Settings,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getMockRequests, MOCK_DATA_BANNER_TEXT } from "./api/mock-data";
import { useRetailer } from "./retailer-context";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/retailer", label: "Dashboard", icon: LayoutDashboard },
  { href: "/retailer/inventory", label: "Inventory Table", icon: Boxes },
  { href: "/retailer/upload", label: "Import Workbook", icon: Upload },
  { href: "/retailer/donations", label: "Donation Requests", icon: HandHeart },
  { href: "/retailer/forecasts", label: "Impact", icon: BarChart3 },
];

const THIN_SCROLLBAR =
  "[&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-200 hover:[&::-webkit-scrollbar-thumb]:bg-slate-300";

export function RetailerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const {
    activeStore,
    operatorRole,
    globalSearch,
    setGlobalSearch,
    dataMode,
    requestOverrides,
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

  const pendingRequestCount =
    dataMode === "mock"
      ? getMockRequests(activeStore.id).filter(
          (req) => (requestOverrides[req.id]?.status ?? req.status) === "pending"
        ).length
      : 0;

  const isDashboard = pathname === "/retailer";

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F6F8] text-slate-900 lg:h-screen lg:w-screen lg:overflow-hidden">
      <a
        href="#retailer-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-[#D9410C] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      {/* Top Bar: fixed h-14 on desktop */}
      <header className="shrink-0 border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex h-auto max-w-[1560px] flex-wrap items-center justify-between gap-3 px-4 py-2 lg:h-14 lg:flex-nowrap lg:py-0">
          {/* Left: FoodLoop AI Logo + Mobile Menu */}
          <div className="flex items-center gap-2.5 shrink-0">
            <Button
              variant="outline"
              size="icon"
              className="lg:hidden rounded-xl border-slate-200"
              aria-label="Open navigation menu"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen(true)}
            >
              <Menu className="h-4 w-4" />
            </Button>
            <Link
              href="/retailer"
              className="flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9410C]"
            >
              {/* Same mark as the charity header; orange here, green there */}
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#D9410C] text-white">
                <HeartHandshake className="h-4 w-4" aria-hidden />
              </span>
              <div className="leading-tight">
                <span className="block text-sm font-semibold tracking-tight text-slate-900">
                  FoodLoop <span className="text-[#D9410C]">AI</span>
                </span>
                <span className="block text-[11px] text-slate-500">
                  {operatorRole === "caterer"
                    ? "Caterer Surplus Console"
                    : "Retailer Surplus Console"}
                </span>
              </div>
            </Link>
          </div>

          {/* Center: Longer Global Search Pill */}
          <div className="order-3 flex w-full items-center md:order-2 md:flex-1 md:max-w-2xl md:px-4">
            <div className="relative w-full">
              <Search
                className="pointer-events-none absolute left-3.5 top-2.5 h-3.5 w-3.5 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search batch ID, product, or category"
                placeholder="Search batch or product"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                className="h-8 w-full rounded-full border border-slate-200 bg-[#F5F6F8] pl-9 pr-4 text-xs text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[#D9410C] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* Right: Upload button directly left of Notification Bell */}
          <div className="order-2 flex items-center gap-2.5 md:order-3 shrink-0">
            <Link
              href="/retailer/upload"
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#D9410C] px-3.5 text-xs font-semibold text-white transition-[background-color,transform] hover:bg-[#B83609] active:scale-[0.98]"
            >
              <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Upload .xlsx/.csv</span>
            </Link>

            <Link
              href="/retailer/donations"
              aria-label={`Incoming charity donation requests (${pendingRequestCount} pending)`}
              className="relative flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:border-[#D9410C]/40 hover:text-[#D9410C]"
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {pendingRequestCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#FF5A1F] opacity-75" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#D9410C]" />
                </span>
              )}
            </Link>
          </div>
        </div>

        {dataMode === "mock" && (
          <div
            role="note"
            className="border-t border-amber-200/80 bg-amber-50/90 px-4 py-1"
          >
            <div className="mx-auto flex max-w-[1560px] items-center justify-between gap-2 text-[11px] text-amber-900">
              <span className="flex items-center gap-1.5 font-medium">
                <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{MOCK_DATA_BANNER_TEXT}</span>
              </span>
              <span className="hidden sm:inline font-mono text-[11px] text-amber-800">
                Mock Preview Port · {activeStore.code}
              </span>
            </div>
          </div>
        )}
      </header>

      {/* Mobile slide-over drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-64 border-r border-slate-200 bg-white p-4 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900">
                FoodLoop <span className="text-[#D9410C]">AI</span>
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <nav aria-label="Mobile retailer navigation" className="space-y-1">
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
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                      isActive
                        ? "bg-[#FF5A1F]/10 text-[#D9410C]"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Workspace Area: locked 100vh on desktop with internal scrolling */}
      <div className="mx-auto flex w-full max-w-[1560px] flex-1 min-h-0 gap-3.5 p-3.5 lg:overflow-hidden">
        {/* Vertically Centered Left 5-Icon Rail + Bottom Utility Pill */}
        <aside className="hidden lg:flex lg:h-full lg:w-14 lg:shrink-0 lg:flex-col lg:items-center lg:justify-between lg:gap-3 lg:py-2">
          {/* Top spacer balances the bottom 2-icon pill */}
          <div className="h-12 shrink-0" aria-hidden="true" />

          <nav
            aria-label="Retailer navigation"
            className="flex flex-1 max-h-[380px] min-h-0 flex-col items-center justify-between gap-2 rounded-full border border-slate-200/80 bg-white px-2 py-3 shadow-sm"
          >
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
                  title={item.label}
                  aria-label={item.label}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors",
                    isActive
                      ? "bg-[#D9410C] text-white"
                      : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </Link>
              );
            })}
          </nav>

          {/* Secondary 2-icon utility pill pinned to bottom */}
          <div
            aria-label="Workspace utilities"
            className="shrink-0 flex flex-col items-center gap-1.5 rounded-full border border-slate-200/80 bg-white p-2 shadow-sm"
          >
            <Link
              href="/retailer/upload"
              title="Import settings"
              aria-label="Import settings"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/retailer"
              title="FoodLoop AI help"
              aria-label="FoodLoop AI help"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </aside>

        <main
          id="retailer-main-content"
          className={cn(
            "min-w-0 flex-1 min-h-0",
            isDashboard
              ? "lg:overflow-hidden"
              : `lg:overflow-y-auto lg:pr-1 ${THIN_SCROLLBAR}`
          )}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
