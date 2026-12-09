import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ShelfLine — Retailer Surplus & Inventory Console",
  description:
    "Retailer operations prototype for perishable inventory imports, shelf-life tracking, surplus forecasting, and charity donation coordination.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-background text-foreground">{children}</body>
    </html>
  );
}
