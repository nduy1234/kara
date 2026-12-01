import { KeyRound } from "lucide-react";
import { PhantomCallout } from "@/components/phantom/phantom-callout";
import { SettingsForm } from "@/components/settings/settings-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { getSettings } from "@/lib/services/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings & AI" };

export default async function SettingsPage() {
  const { settings, provider } = await getSettings();
  const live = provider.active === "gemini" && provider.apiKeyConfigured;
  return (
    <>
      <PageHeader eyebrow="Settings & AI configuration" title="Settings" description="Choose the AI engine and tune how strict inspections and verifications are." />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="AI configuration" />
          <CardBody><SettingsForm settings={settings} /></CardBody>
        </Card>
        <div className="space-y-6">
          <PhantomCallout
            compact
            message={{
              mood: live ? "happy" : "idle",
              title: live ? `Running on Gemini (${provider.model}).` : provider.active === "gemini" ? "Gemini selected, but no key." : "Running in Demo mode.",
              body: provider.reason,
              steps: [],
            }}
          />
          <Card>
            <CardHeader title="Provider status" icon={<KeyRound className="size-4" aria-hidden />} />
            <CardBody className="space-y-3 text-sm">
              <div className="flex items-center justify-between"><span className="text-slate-400">Active engine</span><Badge tone={live ? "emerald" : "amber"} dot>{provider.active === "gemini" ? "Gemini" : "Demo AI"}</Badge></div>
              <div className="flex items-center justify-between"><span className="text-slate-400">Model</span><span className="font-mono text-xs text-white">{provider.model}</span></div>
              <div className="flex items-center justify-between"><span className="text-slate-400">API key</span><span className="text-white">{provider.apiKeyConfigured ? "Configured on server" : "Not configured"}</span></div>
              <p className="border-t border-line pt-3 text-xs text-slate-400">
                Set <code className="rounded bg-white/5 px-1 text-slate-200">GEMINI_API_KEY</code> in <code className="rounded bg-white/5 px-1 text-slate-200">.env.local</code> and restart. Keys are never shown or sent to the browser.
              </p>
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
