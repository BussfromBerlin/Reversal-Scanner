import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Reversal Scanner · RSI + Nison candlesticks",
  description: "Daily RSI(14) + Japanese candlestick reversal scanner for ETFs.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
