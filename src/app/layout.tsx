import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { AppShell } from "@/components/layout/app-shell";
import { ToastProvider } from "@/components/ui/toast";
import { getNavCounts } from "@/lib/services/dashboard";
import { getSettings } from "@/lib/services/settings";
import "./globals.css";
import { PROVIDER_LABEL } from "@/lib/domain/types";
import { env } from "@/lib/env";

// Self-hosted latin subsets (SIL Open Font License, see src/app/fonts/OFL-*.txt), so builds need no
// network access to Google Fonts.
const inter = localFont({ src: "./fonts/inter-latin.woff2", variable: "--font-inter", weight: "100 900" });
const display = localFont({ src: "./fonts/space-grotesk-latin.woff2", variable: "--font-display", weight: "500 700" });
const mono = localFont({ src: "./fonts/jetbrains-mono-latin.woff2", variable: "--font-mono", weight: "400 500" });

export const metadata: Metadata = {
  title: { default: "PhantomInspect", template: "%s · PhantomInspect" },
  description: "From Construction Video to Verified Repairs. AI construction inspection and repair verification.",
};

export const viewport: Viewport = { themeColor: "#05080f", colorScheme: "dark" };

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [{ provider }, counts] = await Promise.all([getSettings(), getNavCounts()]);
  const live = provider.isRealAI && provider.apiKeyConfigured;
  const providerLabel = provider.isRealAI
    ? `${PROVIDER_LABEL[provider.active]} · ${provider.model}${provider.apiKeyConfigured ? "" : " · key missing"}`
    : "Demo mode · simulated results";
  return (
    <html lang="en" className={`${inter.variable} ${display.variable} ${mono.variable}`}>
      <body className="font-sans">
        <ToastProvider>
          <AppShell providerLabel={providerLabel} providerLive={live} counts={counts} hostedDemo={env.hostedDemo}>
            {children}
          </AppShell>
        </ToastProvider>
      </body>
    </html>
  );
}
