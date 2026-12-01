import { randomUUID } from "node:crypto";
import { suggestDueDate } from "@/lib/domain/coordinator";
import type {
  Database,
  Defect,
  DefectCategory,
  DefectStatus,
  JournalMedia,
  Priority,
  Severity,
  Verification,
} from "@/lib/domain/types";
import { appendEvent, rechain } from "./journal-chain";
import { DEFAULT_SETTINGS } from "./defaults";
import { AFTER_ILLUSTRATION, SAMPLE_ILLUSTRATION } from "./migrate";

export { DEFAULT_SETTINGS };

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const dateOffset = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const today = () => new Date().toISOString().slice(0, 10);

/** Sample data so every screen is meaningful before the first upload. Images are labeled illustrations. */
export function createSeedDatabase(): Database {
  const projectA = randomUUID();
  const projectB = randomUUID();
  const drywall = randomUUID();
  const electric = randomUUID();
  const firestop = randomUUID();
  const general = randomUUID();
  const plumbing = randomUUID();
  const inspection = randomUUID();

  const make = (d: {
    title: string;
    description: string;
    category: DefectCategory;
    severity: Severity;
    priority: Priority;
    location: string;
    timestampSec: number;
    confidence: number;
    recommendation: string;
    status: DefectStatus;
    suggestedTrade: string;
    suggestedContractorId: string | null;
    contractorId?: string | null;
    dueDate?: string | null;
    approved?: boolean;
    updatedDaysAgo?: number;
  }): Defect => ({
    id: randomUUID(),
    inspectionId: inspection,
    projectId: projectA,
    title: d.title,
    description: d.description,
    category: d.category,
    severity: d.severity,
    priority: d.priority,
    location: d.location,
    timestampSec: d.timestampSec,
    confidence: d.confidence,
    recommendation: d.recommendation,
    status: d.status,
    suggestedTrade: d.suggestedTrade,
    suggestedContractorId: d.suggestedContractorId,
    suggestedDueDate: suggestDueDate(d.priority, today()),
    contractorId: d.contractorId ?? null,
    dueDate: d.dueDate ?? null,
    approvedAt: d.approved ? daysAgo(5) : null,
    notes: [],
    evidenceImage: SAMPLE_ILLUSTRATION[d.category],
    detectedAt: daysAgo(6),
    createdAt: daysAgo(6),
    updatedAt: daysAgo(d.updatedDaysAgo ?? 6),
  });

  const defects: Defect[] = [
    make({
      title: "Unsealed penetration in fire-rated corridor wall",
      description:
        "Conduit passes through the 1-hour corridor wall above the ceiling line without visible firestop sealant.",
      category: "installation_issue",
      severity: "critical",
      priority: 1,
      location: "Level 3, corridor outside Unit 304",
      timestampSec: 42,
      confidence: 0.91,
      recommendation: "Install a listed firestop system matching the wall rating and label it.",
      status: "assigned",
      suggestedTrade: "Firestopping",
      suggestedContractorId: firestop,
      contractorId: firestop,
      dueDate: dateOffset(-2),
      approved: true,
      updatedDaysAgo: 5,
    }),
    make({
      title: "Exposed wiring at receptacle with no cover plate",
      description:
        "Energized receptacle in the kitchen backsplash has no cover plate, leaving terminals and conductors exposed.",
      category: "exposed_wiring",
      severity: "major",
      priority: 1,
      location: "Unit 304, kitchen",
      timestampSec: 87,
      confidence: 0.88,
      recommendation: "Install a cover plate matching the specified device finish.",
      status: "repair_submitted",
      suggestedTrade: "Electrical",
      suggestedContractorId: electric,
      contractorId: electric,
      dueDate: dateOffset(1),
      approved: true,
      updatedDaysAgo: 1,
    }),
    make({
      title: "Hairline crack at drywall tape joint",
      description: "Vertical hairline crack along the tape joint next to the bedroom door frame.",
      category: "wall_crack",
      severity: "minor",
      priority: 3,
      location: "Unit 304, primary bedroom",
      timestampSec: 131,
      confidence: 0.74,
      recommendation: "Re-tape, mud, sand, and repaint the joint.",
      status: "repair_submitted",
      suggestedTrade: "Drywall / Plaster",
      suggestedContractorId: drywall,
      contractorId: drywall,
      dueDate: dateOffset(4),
      approved: true,
      updatedDaysAgo: 2,
    }),
    make({
      title: "Paint overspray on window frame",
      description: "Wall paint overspray on the aluminum window frame and glazing gasket.",
      category: "incomplete_finishing",
      severity: "minor",
      priority: 3,
      location: "Unit 304, living room",
      timestampSec: 158,
      confidence: 0.69,
      recommendation: "Clean overspray with a manufacturer-approved solvent.",
      status: "visually_verified",
      suggestedTrade: "Paint / Finishes",
      suggestedContractorId: drywall,
      contractorId: drywall,
      dueDate: dateOffset(-3),
      approved: true,
      updatedDaysAgo: 2,
    }),
    make({
      title: "Water staining on ceiling below bathroom",
      description: "Brown staining on the ceiling directly below the Unit 404 bathroom.",
      category: "water_damage",
      severity: "major",
      priority: 2,
      location: "Unit 304, hallway ceiling",
      timestampSec: 203,
      confidence: 0.83,
      recommendation: "Locate and repair the leak above, then replace the damaged board.",
      status: "awaiting_review",
      suggestedTrade: "Plumbing",
      suggestedContractorId: plumbing,
    }),
    make({
      title: "Missing guardrail at stair landing",
      description: "Open edge at the stair landing has no guardrail or temporary barrier installed.",
      category: "missing_materials",
      severity: "critical",
      priority: 1,
      location: "Level 3, east stair landing",
      timestampSec: 236,
      confidence: 0.86,
      recommendation: "Install the specified guardrail. Until then, barricade the opening.",
      status: "awaiting_review",
      suggestedTrade: "General contractor",
      suggestedContractorId: general,
    }),
    make({
      title: "Gouged door frame at unit entry",
      description: "Door frame has a deep gouge and chipped paint at the strike side.",
      category: "damaged_surface",
      severity: "minor",
      priority: 4,
      location: "Unit 304, entry door",
      timestampSec: 12,
      confidence: 0.54,
      recommendation: "Fill, sand, prime, and repaint the frame, or replace the damaged casing.",
      status: "requires_human_review",
      suggestedTrade: "Finish carpentry / Paint",
      suggestedContractorId: drywall,
    }),
  ];

  // One seeded, clearly labeled demo verification so the comparison view has content on first run.
  const overspray = defects.find((d) => d.category === "incomplete_finishing")!;
  const verifications: Verification[] = [
    {
      id: randomUUID(),
      defectId: overspray.id,
      video: null,
      sourceType: "sample",
      frames: [{ fileName: AFTER_ILLUSTRATION.incomplete_finishing, timestampSec: 0 }],
      before: { fileName: SAMPLE_ILLUSTRATION.incomplete_finishing, timestampSec: overspray.timestampSec },
      verdict: "verified",
      confidence: 0.9,
      reasoning:
        "Demo mode (simulated, not AI analysis): sample result showing the overspray cleaned from the window frame.",
      sameLocation: "yes",
      evidenceQuality: "good",
      bestAfterIndex: 0,
      observations: [
        { afterFrameIndex: 0, finding: "Sample observation: the frame and gasket appear clean.", kind: "resolved" },
      ],
      remainingDamage: [],
      limitations: ["Demo mode did not look at the images. This is seeded sample evidence."],
      outcome: "visually_verified",
      outcomeReasons: ["The original defect no longer appears visible (90% confidence)."],
      requiresHumanApproval: false,
      safetyCritical: false,
      provider: "demo",
      model: "demo-v2",
      decisions: [],
      createdAt: daysAgo(2),
    },
  ];

  const db: Database = {
    version: 5,
    projects: [
      {
        id: projectA,
        name: "Harbor View Residences",
        address: "1200 Harbor Blvd, Oakland, CA",
        createdAt: daysAgo(30),
      },
      {
        id: projectB,
        name: "Mission Bay Medical Office",
        address: "455 Channel St, San Francisco, CA",
        createdAt: daysAgo(20),
      },
    ],
    contractors: [
      {
        id: drywall,
        name: "Maria Lopez",
        company: "Bayline Drywall & Paint",
        trade: "Drywall / Paint",
        email: "maria@bayline.example",
        createdAt: daysAgo(30),
      },
      {
        id: electric,
        name: "James Chen",
        company: "Voltline Electric",
        trade: "Electrical",
        email: "james@voltline.example",
        createdAt: daysAgo(30),
      },
      {
        id: firestop,
        name: "Priya Patel",
        company: "SealRight Firestop",
        trade: "Firestopping",
        email: "priya@sealright.example",
        createdAt: daysAgo(30),
      },
      {
        id: general,
        name: "Dan Okafor",
        company: "Okafor General Contracting",
        trade: "General / Carpentry",
        email: "dan@okafor-gc.example",
        createdAt: daysAgo(30),
      },
      {
        id: plumbing,
        name: "Lena Novak",
        company: "Clearflow Plumbing",
        trade: "Plumbing",
        email: "lena@clearflow.example",
        createdAt: daysAgo(30),
      },
    ],
    inspections: [
      {
        id: inspection,
        projectId: projectA,
        title: "Level 3 pre-drywall-close walkthrough (sample)",
        location: "Level 3, Units 301–306",
        inspector: "Lead Inspector",
        video: null,
        frames: [],
        status: "completed",
        provider: "demo",
        model: "demo-v2",
        summary:
          "Sample data with illustrated evidence. It was not produced by AI analysis. Upload a walkthrough video to run an inspection.",
        error: null,
        createdAt: daysAgo(6),
        analyzedAt: daysAgo(6),
        isSample: true,
        analyses: [
          {
            at: daysAgo(6),
            provider: "demo",
            model: "demo-v2",
            summary: "Sample data with illustrated evidence. Not produced by AI analysis.",
            findings: defects.length,
            frames: 0,
          },
        ],
        closedAt: null,
      },
    ],
    defects,
    verifications,
    audit: [],
    settings: DEFAULT_SETTINGS,
  };
  seedJournal(db, inspection);
  return db;
}

/**
 * A chained, clearly labeled sample history so the journal and reports have content on first
 * run. Every event's actor is "Sample data".
 */
function seedJournal(db: Database, inspectionId: string) {
  const actor = "Sample data";
  const at = (days: number) => daysAgo(days);
  const ev = (
    days: number,
    action: string,
    entityType: "inspection" | "defect" | "verification",
    entityId: string,
    message: string,
    media: JournalMedia[] = [],
  ) => appendEvent(db, { at: at(days), actor, action, entityType, entityId, message: `Sample: ${message}`, media });
  const contractor = (id: string | null) => db.contractors.find((c) => c.id === id);

  ev(
    6.2,
    "inspection.uploaded",
    "inspection",
    inspectionId,
    "Level 3 walkthrough recorded. Sample data has no video; evidence images are illustrations.",
  );
  ev(
    6.1,
    "inspection.analyzed",
    "inspection",
    inspectionId,
    `${db.defects.length} sample findings loaded. Not produced by AI analysis.`,
  );
  for (const d of db.defects) {
    ev(
      6,
      "defect.detected",
      "defect",
      d.id,
      `"${d.title}" (${d.severity}, ${Math.round(d.confidence * 100)}% confidence) at ${Math.round(d.timestampSec)}s.`,
    );
    ev(
      6,
      "evidence.recorded",
      "defect",
      d.id,
      `Original evidence for "${d.title}" (sample illustration).`,
      d.evidenceImage ? [{ fileName: d.evidenceImage, label: "Original evidence (sample)" }] : [],
    );
    ev(
      6,
      "task.created",
      "defect",
      d.id,
      `Recommended repair: ${d.recommendation} Suggested ${d.suggestedTrade}${contractor(d.suggestedContractorId) ? ` · ${contractor(d.suggestedContractorId)!.company}` : ""}.`,
    );
  }
  for (const d of db.defects.filter((x) => x.contractorId)) {
    const c = contractor(d.contractorId)!;
    ev(
      5,
      "task.approved",
      "defect",
      d.id,
      `Approved "${d.title}" and assigned to ${c.name} (${c.company}), due ${d.dueDate}.`,
    );
  }
  const overspray = db.defects.find((d) => d.status === "visually_verified");
  const v = db.verifications[0];
  if (overspray && v) {
    ev(3.5, "defect.updated", "defect", overspray.id, `"${overspray.title}": status Assigned → In progress.`);
    ev(2.3, "defect.updated", "defect", overspray.id, `"${overspray.title}": status In progress → Repair submitted.`);
    ev(
      2.1,
      "verification.started",
      "defect",
      overspray.id,
      `Follow-up sample evidence uploaded for "${overspray.title}".`,
      v.frames.map((f) => ({ fileName: f.fileName, label: "Follow-up (sample)" })),
    );
    ev(
      2,
      "verification.completed",
      "verification",
      v.id,
      `Simulated comparison for "${overspray.title}": Visually verified (90% confidence). Not AI analysis.`,
      [
        ...(v.before ? [{ fileName: v.before.fileName, label: "Original (sample)" }] : []),
        { fileName: v.frames[0]!.fileName, label: "Follow-up (sample)" },
      ],
    );
  }
  for (const d of db.defects.filter((x) => x.status === "repair_submitted")) {
    ev(2.8, "defect.updated", "defect", d.id, `"${d.title}": status Assigned → In progress.`);
    ev(1, "defect.updated", "defect", d.id, `"${d.title}": status In progress → Repair submitted.`);
  }
  // Keep the chain in time order.
  db.audit.sort((a, b) => a.at.localeCompare(b.at));
  rechain(db.audit);
}
