import { CircleCheck, CircleAlert } from "lucide-react";
import { SettingsForm } from "@/components/settings/settings-form";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { getSettings } from "@/lib/services/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings & AI" };

export default async function SettingsPage() {
  const { settings, provider } = await getSettings();
  return (
    <>
      <PageHeader eyebrow="Settings & AI Configuration" title="Settings" description="Choose the AI engine and tune how strict inspections and verifications are." />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="AI configuration" />
          <CardBody><SettingsForm settings={settings} /></CardBody>
        </Card>
        <Card className="h-fit">
          <CardHeader title="Provider status" />
          <CardBody className="space-y-3 text-sm">
            <div className="flex items-center gap-2">
              {provider.active === "gemini" && provider.apiKeyConfigured ? (
                <CircleCheck className="size-4 text-emerald-600" aria-hidden />
              ) : (
                <CircleAlert className="size-4 text-amber-600" aria-hidden />
              )}
              <span className="font-medium text-slate-900">
                Active: {provider.active === "gemini" ? `Gemini (${provider.model})` : "Demo AI"}
              </span>
            </div>
            <p className="text-slate-600">{provider.reason}</p>
            <p className="text-slate-600">
              API key: <span className="font-medium">{provider.apiKeyConfigured ? "configured on server" : "not configured"}</span>
            </p>
            <p className="text-xs text-slate-500">
              Set <code className="rounded bg-slate-100 px-1">GEMINI_API_KEY</code> in <code className="rounded bg-slate-100 px-1">.env.local</code> and restart the server. Keys are never shown or sent to the browser.
            </p>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
