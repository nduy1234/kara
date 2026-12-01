import { randomUUID } from "node:crypto";
import type { AuditEvent, Database, Defect, Settings } from "@/lib/domain/types";

export const DEFAULT_SETTINGS: Settings = {
  providerMode: "auto",
  model: process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
  confidenceThreshold: 0.6,
  inspectionFocus:
    "Interior finishing and MEP rough-in for a multifamily residential building. Pay attention to fire-rated assemblies and life-safety items.",
  maxUploadMb: 100,
};

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const dateOffset = (n: number) =>
  new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** Sample data so the dashboard is meaningful before the first upload. */
export function createSeedDatabase(): Database {
  const projectA = randomUUID();
  const projectB = randomUUID();
  const drywall = randomUUID();
  const electric = randomUUID();
  const firestop = randomUUID();
  const inspection = randomUUID();

  const base = {
    inspectionId: inspection,
    projectId: projectA,
    contractorId: null as string | null,
    dueDate: null as string | null,
    createdAt: daysAgo(6),
    updatedAt: daysAgo(6),
  };

  const defects: Defect[] = [
    {
      ...base,
      id: randomUUID(),
      title: "Unsealed penetration in fire-rated corridor wall",
      description:
        "Conduit passes through the 1-hour corridor wall above the ceiling line without visible firestop sealant.",
      category: "fire_safety",
      severity: "critical",
      location: "Level 3, corridor outside Unit 304",
      timestampSec: 42,
      confidence: 0.91,
      recommendation: "Install a listed firestop system matching the wall rating and label it.",
      status: "assigned",
      contractorId: firestop,
      dueDate: dateOffset(2),
    },
    {
      ...base,
      id: randomUUID(),
      title: "Missing cover plate on duplex receptacle",
      description: "Energized receptacle in the kitchen backsplash has no cover plate.",
      category: "electrical",
      severity: "major",
      location: "Unit 304, kitchen",
      timestampSec: 87,
      confidence: 0.88,
      recommendation: "Install a cover plate matching the specified finish.",
      status: "ready_for_verification",
      contractorId: electric,
      dueDate: dateOffset(-1),
    },
    {
      ...base,
      id: randomUUID(),
      title: "Hairline crack at drywall tape joint",
      description: "Vertical hairline crack along the tape joint next to the bedroom door frame.",
      category: "finishes",
      severity: "minor",
      location: "Unit 304, primary bedroom",
      timestampSec: 131,
      confidence: 0.74,
      recommendation: "Re-tape, mud, sand, and repaint the joint.",
      status: "in_progress",
      contractorId: drywall,
      dueDate: dateOffset(4),
    },
    {
      ...base,
      id: randomUUID(),
      title: "Paint overspray on window frame",
      description: "Wall paint overspray on the aluminum window frame and glazing gasket.",
      category: "finishes",
      severity: "minor",
      location: "Unit 304, living room",
      timestampSec: 158,
      confidence: 0.69,
      recommendation: "Clean overspray with a manufacturer-approved solvent.",
      status: "verified",
      contractorId: drywall,
      dueDate: dateOffset(-3),
      updatedAt: daysAgo(2),
    },
    {
      ...base,
      id: randomUUID(),
      title: "Water staining on ceiling below bathroom",
      description: "Brown staining on the ceiling directly below the Unit 404 bathroom.",
      category: "plumbing",
      severity: "major",
      location: "Unit 304, hallway ceiling",
      timestampSec: 203,
      confidence: 0.83,
      recommendation: "Locate and repair the leak above, then replace the damaged board.",
      status: "open",
    },
  ];

  const audit: AuditEvent[] = [
    {
      id: randomUUID(),
      at: daysAgo(6),
      actor: "System",
      action: "seed.created",
      entityType: "inspection",
      entityId: inspection,
      message: "Sample inspection and 5 defects loaded for demonstration.",
    },
  ];

  return {
    version: 1,
    projects: [
      { id: projectA, name: "Harbor View Residences", address: "1200 Harbor Blvd, Oakland, CA", createdAt: daysAgo(30) },
      { id: projectB, name: "Mission Bay Medical Office", address: "455 Channel St, San Francisco, CA", createdAt: daysAgo(20) },
    ],
    contractors: [
      { id: drywall, name: "Maria Lopez", company: "Bayline Drywall & Paint", trade: "Drywall / Paint", email: "maria@bayline.example", createdAt: daysAgo(30) },
      { id: electric, name: "James Chen", company: "Voltline Electric", trade: "Electrical", email: "james@voltline.example", createdAt: daysAgo(30) },
      { id: firestop, name: "Priya Patel", company: "SealRight Firestop", trade: "Firestopping", email: "priya@sealright.example", createdAt: daysAgo(30) },
    ],
    inspections: [
      {
        id: inspection,
        projectId: projectA,
        title: "Level 3 pre-drywall-close walkthrough (sample)",
        location: "Level 3, Units 301–306",
        inspector: "Lead Inspector",
        video: null,
        status: "completed",
        provider: "demo",
        model: "demo-v1",
        summary: "Sample data. Upload a walkthrough video to run a real analysis.",
        error: null,
        createdAt: daysAgo(6),
        analyzedAt: daysAgo(6),
        isSample: true,
      },
    ],
    defects,
    verifications: [],
    audit,
    settings: DEFAULT_SETTINGS,
  };
}
