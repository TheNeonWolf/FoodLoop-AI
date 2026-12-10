"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HeartHandshake, LayoutGrid, PackageCheck, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/donations", label: "Marketplace", icon: LayoutGrid },
  { href: "/charity/requests", label: "My requests", icon: PackageCheck },
  { href: "/charity/profile", label: "Profile & preferences", icon: UserRound },
];

export function CharityShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-950">
      <header className="sticky top-0 z-40 border-b bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link href="/charity" className="flex items-center gap-2 font-semibold">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-700 text-white"><HeartHandshake className="h-5 w-5" /></span>
            FoodLoop <span className="text-emerald-700">Charity</span>
          </Link>
          <nav className="hidden items-center gap-1 md:flex" aria-label="Charity navigation">
            {NAV.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} className={cn("flex items-center gap-2 rounded-lg px-3 py-2 text-sm", pathname.startsWith(href) ? "bg-emerald-50 font-semibold text-emerald-800" : "text-slate-600 hover:bg-slate-100")}>
                <Icon className="h-4 w-4" />{label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <nav className="mx-auto flex max-w-6xl gap-2 overflow-x-auto px-4 pt-3 md:hidden" aria-label="Mobile charity navigation">
        {NAV.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className={cn("flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm", pathname.startsWith(href) ? "bg-emerald-50 font-semibold text-emerald-800" : "border bg-white text-slate-600")}>
            <Icon className="h-4 w-4" />{label}
          </Link>
        ))}
      </nav>
      <main id="charity-main" className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
