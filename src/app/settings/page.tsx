import { KeyRound } from "lucide-react";
import { DemoNotice } from "@/components/phantom/demo-notice";
import { PhantomCallout } from "@/components/phantom/phantom-callout";
import { SettingsForm } from "@/components/settings/settings-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { PROVIDER_LABEL } from "@/lib/domain/types";
import { getSettings } from "@/lib/services/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings & AI" };

function KeyRow({ label, configured, env }: { label: string; configured: boolean; env: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-slate-400">
        {label} <code className="ml-1 rounded bg-white/5 px-1 text-[11px] text-slate-300">{env}</code>
      </span>
      <Badge tone={configured ? "emerald" : "slate"} dot>
        {configured ? "Configured" : "Not set"}
      </Badge>
    </div>
  );
}

export default async function SettingsPage() {
  const { settings, provider } = await getSettings();
  const live = provider.isRealAI && provider.apiKeyConfigured;
  return (
    <>
      <PageHeader
        eyebrow="Settings & AI configuration"
        title="Settings"
        description="Choose the AI provider and tune how strict inspections and verifications are."
      />
      {!provider.isRealAI && <DemoNotice what="inspection and verification results" className="mb-6" />}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="AI configuration" />
          <CardBody>
            <SettingsForm settings={settings} />
          </CardBody>
        </Card>
        <div className="space-y-6">
          <PhantomCallout
            compact
            message={{
              mood: live ? "happy" : provider.isRealAI ? "concerned" : "idle",
              title: live
                ? `Running on ${PROVIDER_LABEL[provider.active]} (${provider.model}).`
                : provider.isRealAI
                  ? `${PROVIDER_LABEL[provider.active]} selected, but its key is missing.`
                  : "Running in Demo mode.",
              body: provider.reason,
              steps: [],
            }}
          />
          <Card>
            <CardHeader title="Provider status" icon={<KeyRound className="size-4" aria-hidden />} />
            <CardBody className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Active</span>
                <Badge tone={live ? "emerald" : "amber"} dot>
                  {PROVIDER_LABEL[provider.active]}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Model</span>
                <span className="font-mono text-xs text-white">{provider.model}</span>
              </div>
              <div className="space-y-2 border-t border-line pt-3">
                <KeyRow label="Gemini" configured={provider.keys.gemini} env="GEMINI_API_KEY" />
                <KeyRow label="OpenAI-compatible" configured={provider.keys.openai} env="OPENAI_API_KEY" />
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-400">Endpoint</span>
                  <span className="truncate font-mono text-xs text-slate-200">{provider.openaiHost}</span>
                </div>
              </div>
              <p className="border-t border-line pt-3 text-xs text-slate-400">
                Keys live only in server environment variables (
                <code className="rounded bg-white/5 px-1 text-slate-200">.env.local</code>). They are never shown here,
                stored in the database, or sent to the browser. Restart the server after changing them.
              </p>
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
