import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Providers } from "@/components/providers";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "SmartSpace Lead Engine", template: "%s · SmartSpace Lead Engine" },
  description: "Lead discovery, enrichment and qualification for SmartSpace Facility Management.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-CA" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}>
      <body className="min-h-full font-sans text-[14px]">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
