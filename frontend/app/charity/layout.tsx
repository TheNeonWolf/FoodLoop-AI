import React from "react";
import { CharityShell } from "@/components/charity/charity-shell";

export default function CharityLayout({ children }: { children: React.ReactNode }) {
  return <CharityShell>{children}</CharityShell>;
}
