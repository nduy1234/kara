import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import { AppShell } from "@/components/layout/app-shell";
import { ToastProvider } from "@/components/ui/toast";
import { getNavCounts } from "@/lib/services/dashboard";
import { getSettings } from "@/lib/services/settings";
import "./globals.css";
import { PROVIDER_LABEL } from "@/lib/domain/types";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const display = Space_Grotesk({ subsets: ["latin"], variable: "--font-display", weight: ["500", "600", "700"] });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", weight: ["400", "500"] });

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
          <AppShell providerLabel={providerLabel} providerLive={live} counts={counts}>
            {children}
          </AppShell>
        </ToastProvider>
      </body>
    </html>
  );
}
