import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { AppShell } from "@/components/layout/app-shell";
import { getSettings } from "@/lib/services/settings";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: { default: "PhantomInspect", template: "%s · PhantomInspect" },
  description: "From Construction Video to Verified Repairs. AI construction inspection and repair verification.",
};

export const viewport: Viewport = { themeColor: "#150b38" };

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { provider } = await getSettings();
  const providerLabel = provider.active === "gemini" ? `Gemini · ${provider.model}` : "Demo AI (no API key)";
  return (
    <html lang="en" className={inter.variable}>
      <body className="font-sans">
        <AppShell providerLabel={providerLabel}>{children}</AppShell>
      </body>
    </html>
  );
}
