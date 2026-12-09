import React from "react";
import { RetailerProvider } from "@/components/retailer/retailer-context";
import { RetailerShell } from "@/components/retailer/retailer-shell";

export default function RetailerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <RetailerProvider>
      <RetailerShell>{children}</RetailerShell>
    </RetailerProvider>
  );
}
