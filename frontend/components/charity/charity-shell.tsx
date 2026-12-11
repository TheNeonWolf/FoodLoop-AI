"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HeartHandshake } from "lucide-react";
import { cn } from "@/lib/utils";
import { focusRing } from "./page-header";

const NAV = [
  { href: "/charity", label: "Marketplace" },
  { href: "/charity/requests", label: "My requests" },
  { href: "/charity/profile", label: "Profile" },
];

function isActive(href: string, pathname: string) {
  if (href === "/charity") return pathname === "/charity" || pathname.startsWith("/charity/donations");
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function CharityShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  const link = (href: string, label: string, mobile: boolean) => {
    const active = isActive(href, pathname);
    return (
      <Link
        key={href}
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "rounded-md px-3 py-2 text-sm transition-colors",
          focusRing,
          mobile && "shrink-0 whitespace-nowrap",
          active ? "bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
        )}
      >
        {label}
      </Link>
    );
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b border-border bg-card">
        <div className="mx-auto flex max-w-[1560px] items-center justify-between px-4 py-3 sm:px-6">
          <Link href="/charity" className={cn("flex items-center gap-2 rounded-md font-medium", focusRing)}>
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground"><HeartHandshake className="h-4 w-4" aria-hidden /></span>
            FoodLoop <span className="text-muted-foreground">Charity</span>
          </Link>
          <nav className="hidden items-center gap-1 md:flex" aria-label="Charity navigation">
            {NAV.map(({ href, label }) => link(href, label, false))}
          </nav>
        </div>
      </header>
      <nav className="mx-auto flex max-w-[1560px] gap-2 overflow-x-auto px-4 pt-4 sm:px-6 md:hidden" aria-label="Mobile charity navigation">
        {NAV.map(({ href, label }) => link(href, label, true))}
      </nav>
      <main id="charity-main" className="mx-auto max-w-[1560px] px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
