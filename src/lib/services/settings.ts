import "server-only";
import { providerStatus, type ProviderStatus } from "@/lib/ai/provider";
import type { Settings } from "@/lib/domain/types";
import { mutateDb, readDb } from "@/lib/store/json-store";
import { recordAudit } from "./audit";

export async function getSettings(): Promise<{ settings: Settings; provider: ProviderStatus }> {
  const { settings } = await readDb();
  return { settings, provider: providerStatus(settings) };
}

export async function updateSettings(next: Settings): Promise<{ settings: Settings; provider: ProviderStatus }> {
  const settings = await mutateDb((db) => {
    const changed = (Object.keys(next) as Array<keyof Settings>).filter((k) => db.settings[k] !== next[k]);
    db.settings = { ...next };
    if (changed.length) {
      recordAudit(db, {
        action: "settings.updated",
        entityType: "settings",
        entityId: "settings",
        message: `Updated AI settings: ${changed.join(", ")}.`,
      });
    }
    return db.settings;
  });
  return { settings, provider: providerStatus(settings) };
}
