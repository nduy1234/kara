import "server-only";
import { randomUUID } from "node:crypto";
import type { AIProvider } from "@/lib/ai/provider";
import {
  openLoad,
  PRIORITY_LABEL,
  recommendPriority,
  suggestContractor,
  suggestDueDate,
  suggestTrade,
} from "@/lib/domain/coordinator";
import type { VerificationResult } from "@/lib/domain/schemas";
import type { Database, Defect, DefectCategory, Inspection, Severity, Verification } from "@/lib/domain/types";
import { HttpError } from "@/lib/http";
import { runExclusive } from "@/lib/jobs";
import { mutateDb, readDb } from "@/lib/store/json-store";
import { formatTimestamp } from "@/lib/utils";
import { recordAudit } from "./audit";
import { addTaskNote, approveTask, updateDefect } from "./defects";
import { verifyRepair } from "./verifications";

/**
 * Project Riverside: a scripted, repeatable demonstration [demo-experience]. Everything here is
 * sample data with simulated results. No AI provider is called and no image is analyzed. The demo
 * uses the real services (tasks, approvals, status rules, verification outcomes, journal), so what
 * judges see is how the app behaves; only the "AI" answers are fixed in advance.
 */

export const DEMO_PROJECT_ID = "7c3f8a52-9d1e-4b6a-8f2c-5e1d0a9b3c47";
export const DEMO_PROJECT_NAME = "PhantomInspect Construction Demo: Project Riverside";
const ACTOR = "Demo script (simulated)";
const MODEL = "riverside-demo-script";

interface Scripted {
  title: string;
  category: DefectCategory;
  severity: Severity;
  confidence: number;
  timestampSec: number;
  location: string;
  description: string;
  recommendation: string;
  before: string;
  after: string;
  result: Pick<VerificationResult, "verdict" | "confidence" | "reasoning" | "remainingDamage"> & { finding: string };
}

const SCRIPT: Scripted[] = [
  {
    title: "Diagonal crack above window",
    category: "wall_crack",
    severity: "major",
    confidence: 0.92,
    timestampSec: 12,
    location: "Unit 2B living room, north wall above the window",
    description: "A diagonal crack runs from the window head corner up through the drywall, about 40 cm long.",
    recommendation: "Check the framing at the opening, then cut out, re-tape with mesh, finish, and repaint.",
    before: "samples/wall-crack.svg",
    after: "samples/after-wall-crack.svg",
    result: {
      verdict: "verified",
      confidence: 0.91,
      reasoning:
        "The crack seen in BEFORE no longer appears in AFTER 0. The wall above the window is patched and painted.",
      remainingDamage: [],
      finding: "Crack patched and painted; no crack line visible.",
    },
  },
  {
    title: "Water stain on ceiling",
    category: "water_damage",
    severity: "major",
    confidence: 0.87,
    timestampSec: 31,
    location: "Unit 2B living room, ceiling next to the bathroom wall",
    description: "A brown ring-shaped stain on the ceiling, consistent with a leak from the bathroom above.",
    recommendation: "Find and repair the leak source, let the area dry, then replace and refinish the damaged board.",
    before: "samples/water-damage.svg",
    after: "samples/after-water-damage.svg",
    result: {
      verdict: "verified",
      confidence: 0.88,
      reasoning: "The stain visible in BEFORE is gone in AFTER 0. The ceiling board has been replaced and painted.",
      remainingDamage: [],
      finding: "Ceiling board replaced; no staining visible.",
    },
  },
  {
    title: "Exposed wiring at open junction box",
    category: "exposed_wiring",
    severity: "critical",
    confidence: 0.94,
    timestampSec: 47,
    location: "Unit 2B living room, ceiling junction box",
    description: "The junction box has no cover, and the conductors are visible and within reach.",
    recommendation: "De-energize the circuit, terminate the conductors correctly, and install a blank cover.",
    before: "samples/exposed-wiring.svg",
    // The follow-up walkthrough shows the box unchanged.
    after: "samples/exposed-wiring.svg",
    result: {
      verdict: "not_fixed",
      confidence: 0.86,
      reasoning: "AFTER 0 still shows the open junction box with exposed conductors, the same as BEFORE.",
      remainingDamage: ["Junction box still has no cover; conductors exposed"],
      finding: "Open junction box with exposed conductors, unchanged.",
    },
  },
];

export const DEMO_STEPS = [
  "Load the sample walkthrough",
  "Show the inspection findings",
  "Generate repair tasks",
  "Simulate contractor repairs",
  "Load the follow-up walkthrough",
  "Compare original and follow-up evidence",
  "Show the final result",
] as const;

const SIMULATED = "Demo mode (simulated, not AI analysis):";

/** Fixed comparison answers for the Riverside tasks. Labeled simulated, never presented as AI. */
class ScriptedDemoProvider implements AIProvider {
  readonly name = "demo" as const;
  readonly model = MODEL;
  readonly isRealAI = false;
  async analyzeInspection(): Promise<never> {
    throw new Error("The Riverside demo does not analyze video.");
  }
  async verifyRepair({ defect }: { defect: Defect }): Promise<VerificationResult> {
    const s = SCRIPT.find((x) => x.title === defect.title);
    if (!s) throw new Error("No scripted result for this task.");
    return {
      verdict: s.result.verdict,
      confidence: s.result.confidence,
      reasoning: `${SIMULATED} ${s.result.reasoning}`,
      sameLocation: "yes",
      evidenceQuality: "good",
      bestAfterFrameIndex: 0,
      observations: [
        {
          afterFrameIndex: 0,
          finding: `Sample observation: ${s.result.finding}`,
          kind: s.result.verdict === "verified" ? "resolved" : "remaining_damage",
        },
      ],
      remainingDamage: s.result.remainingDamage,
      limitations: ["Scripted demonstration result. The demo did not analyze the images."],
    };
  }
}

/* ---------- State ---------- */

export interface DemoTask {
  id: string;
  title: string;
  category: DefectCategory;
  severity: Severity;
  confidence: number;
  timestampSec: number;
  location: string;
  description: string;
  recommendation: string;
  evidenceImage: string;
  status: Defect["status"];
  priority: Defect["priority"];
  suggestedTrade: string;
  contractor: string | null;
  verification:
    | (Pick<Verification, "id" | "outcome" | "verdict" | "confidence" | "reasoning" | "outcomeReasons"> & {
        afterImage: string;
      })
    | null;
}

export interface DemoState {
  projectId: string;
  projectName: string;
  /** Number of completed steps, 0–7. */
  step: number;
  steps: readonly string[];
  inspection: Pick<Inspection, "id" | "title" | "location" | "summary" | "frames"> | null;
  tasks: DemoTask[];
  followUp: Array<{ fileName: string; title: string }> | null;
  final: { verified: number; total: number; message: string } | null;
  runs: number;
}

const liveInspection = (db: Readonly<Database>) =>
  db.inspections.find((i) => i.projectId === DEMO_PROJECT_ID && !i.archivedAt) ?? null;

const hasEvent = (db: Readonly<Database>, action: string, inspectionId: string) =>
  db.audit.some((e) => e.action === action && e.inspectionId === inspectionId);

function finalOf(tasks: DemoTask[]) {
  const verified = tasks.filter((t) => t.verification?.outcome === "visually_verified").length;
  const open = tasks.length - verified;
  return {
    verified,
    total: tasks.length,
    message: `${verified} of ${tasks.length} defects visually verified.${open ? ` ${open === 1 ? "One issue still requires" : `${open} issues still require`} attention.` : ""}`,
  };
}

function stateOf(db: Readonly<Database>): DemoState {
  const project = db.projects.find((p) => p.id === DEMO_PROJECT_ID);
  const inspection = liveInspection(db);
  const defects = inspection
    ? SCRIPT.map((s) =>
        db.defects.find((d) => d.inspectionId === inspection.id && d.title === s.title && !d.supersededAt),
      )
    : [];
  const tasks: DemoTask[] = defects
    .filter((d): d is Defect => !!d)
    .map((d) => {
      const v = db.verifications
        .filter((x) => x.defectId === d.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      return {
        id: d.id,
        title: d.title,
        category: d.category,
        severity: d.severity,
        confidence: d.confidence,
        timestampSec: d.timestampSec,
        location: d.location,
        description: d.description,
        recommendation: d.recommendation,
        evidenceImage: d.evidenceImage ?? "",
        status: d.status,
        priority: d.priority,
        suggestedTrade: d.suggestedTrade,
        contractor: db.contractors.find((c) => c.id === d.contractorId)?.company ?? null,
        verification: v
          ? {
              id: v.id,
              outcome: v.outcome,
              verdict: v.verdict,
              confidence: v.confidence,
              reasoning: v.reasoning,
              outcomeReasons: v.outcomeReasons,
              afterImage: v.frames[0]?.fileName ?? "",
            }
          : null,
      };
    });
  let step = 0;
  if (inspection) {
    step = 1;
    if (tasks.length === SCRIPT.length) step = 2;
    if (step === 2 && tasks.every((t) => t.status !== "detected")) step = 3;
    if (step === 3 && tasks.every((t) => t.contractor && t.status !== "awaiting_review")) step = 4;
    if (step === 4 && hasEvent(db, "demo.followup_loaded", inspection.id)) step = 5;
    if (step === 5 && tasks.every((t) => t.verification)) step = 6;
    if (step === 6 && hasEvent(db, "demo.result_reported", inspection.id)) step = 7;
  }
  return {
    projectId: DEMO_PROJECT_ID,
    projectName: project?.name ?? DEMO_PROJECT_NAME,
    step,
    steps: DEMO_STEPS,
    inspection: inspection
      ? {
          id: inspection.id,
          title: inspection.title,
          location: inspection.location,
          summary: inspection.summary,
          frames: inspection.frames,
        }
      : null,
    tasks,
    followUp: step >= 5 ? SCRIPT.map((s) => ({ fileName: s.after, title: s.title })) : null,
    final: step >= 6 ? finalOf(tasks) : null,
    runs: db.inspections.filter((i) => i.projectId === DEMO_PROJECT_ID).length,
  };
}

/** Create the Riverside project the first time the demo is opened. */
async function ensureProject(): Promise<void> {
  if ((await readDb()).projects.some((p) => p.id === DEMO_PROJECT_ID)) return;
  await mutateDb((db) => {
    if (db.projects.some((p) => p.id === DEMO_PROJECT_ID)) return;
    db.projects.push({
      id: DEMO_PROJECT_ID,
      name: DEMO_PROJECT_NAME,
      address: "1200 Riverside Drive, Unit 2B (sample project)",
      createdAt: new Date().toISOString(),
    });
    recordAudit(db, {
      action: "demo.project_created",
      entityType: "project",
      entityId: DEMO_PROJECT_ID,
      actor: ACTOR,
      kind: "admin",
      message: `Created the sample project "${DEMO_PROJECT_NAME}" for the guided demo. All of its data is sample data.`,
    });
  });
}

export async function getDemoState(): Promise<DemoState> {
  await ensureProject();
  return stateOf(await readDb());
}

/* ---------- Steps ---------- */

async function loadWalkthrough() {
  await mutateDb((db) => {
    const now = new Date().toISOString();
    const inspection: Inspection = {
      id: randomUUID(),
      projectId: DEMO_PROJECT_ID,
      title: "Unit 2B living room walkthrough (sample)",
      location: "Unit 2B, living room",
      inspector: "Lead Inspector",
      video: null,
      frames: SCRIPT.map((s) => ({ fileName: s.before, timestampSec: s.timestampSec })),
      status: "uploaded",
      provider: null,
      model: null,
      summary: null,
      error: null,
      createdAt: now,
      analyzedAt: null,
      isSample: true,
      analyses: [],
      closedAt: null,
    };
    db.inspections.push(inspection);
    recordAudit(db, {
      action: "inspection.uploaded",
      entityType: "inspection",
      entityId: inspection.id,
      actor: ACTOR,
      message: `Loaded the sample walkthrough "${inspection.title}" with ${SCRIPT.length} illustrated sample frames (0:12, 0:31, 0:47). Sample data, not a real video.`,
      media: inspection.frames.map((f) => ({
        fileName: f.fileName,
        label: `Sample frame at ${formatTimestamp(f.timestampSec)}`,
      })),
    });
  });
}

async function showFindings(inspectionId: string) {
  await mutateDb((db) => {
    const inspection = db.inspections.find((i) => i.id === inspectionId)!;
    const now = new Date().toISOString();
    const summary = `${SIMULATED} three scripted sample findings attached to the sample frames: a wall crack, water damage, and exposed wiring. No AI analysis was performed.`;
    for (const s of SCRIPT) {
      const d: Defect = {
        id: randomUUID(),
        inspectionId,
        projectId: DEMO_PROJECT_ID,
        title: s.title,
        description: s.description,
        category: s.category,
        severity: s.severity,
        location: s.location,
        timestampSec: s.timestampSec,
        confidence: s.confidence,
        recommendation: s.recommendation,
        status: "detected",
        contractorId: null,
        dueDate: null,
        priority: 3,
        suggestedTrade: "",
        suggestedContractorId: null,
        suggestedDueDate: null,
        approvedAt: null,
        notes: [],
        evidenceImage: s.before,
        supersededAt: null,
        detectedAt: now,
        createdAt: now,
        updatedAt: now,
      };
      db.defects.push(d);
      recordAudit(db, {
        action: "defect.detected",
        entityType: "defect",
        entityId: d.id,
        actor: "Demo mode",
        message: `Simulated finding "${d.title}" (${d.severity}, ${Math.round(d.confidence * 100)}% confidence) at ${formatTimestamp(d.timestampSec)}.`,
      });
      recordAudit(db, {
        action: "evidence.recorded",
        entityType: "defect",
        entityId: d.id,
        actor: "System",
        message: `Original evidence for "${d.title}": sample frame at ${formatTimestamp(d.timestampSec)}.`,
        media: [{ fileName: s.before, label: "Original evidence (sample)" }],
      });
    }
    Object.assign(inspection, { status: "completed", provider: "demo", model: MODEL, summary, analyzedAt: now });
    inspection.analyses.push({
      at: now,
      provider: "demo",
      model: MODEL,
      summary,
      findings: SCRIPT.length,
      frames: SCRIPT.length,
    });
    recordAudit(db, {
      action: "inspection.analyzed",
      entityType: "inspection",
      entityId: inspectionId,
      actor: "Demo mode",
      message: `Demo mode attached ${SCRIPT.length} simulated sample findings to ${SCRIPT.length} sample frames. No AI analysis was performed.`,
    });
  });
}

async function generateTasks(inspectionId: string) {
  await mutateDb((db) => {
    const today = new Date().toISOString().slice(0, 10);
    const load = openLoad(db.defects);
    for (const d of db.defects.filter((x) => x.inspectionId === inspectionId && x.status === "detected")) {
      const rec = recommendPriority(d, { today, threshold: db.settings.confidenceThreshold });
      const contractor = suggestContractor(d, db.contractors, load);
      d.priority = rec.priority;
      d.suggestedTrade = suggestTrade(d);
      d.suggestedContractorId = contractor?.id ?? null;
      d.suggestedDueDate = suggestDueDate(rec.priority, today);
      d.status = "awaiting_review";
      d.updatedAt = new Date().toISOString();
      recordAudit(db, {
        action: "task.created",
        entityType: "defect",
        entityId: d.id,
        actor: "Repair coordinator",
        message: `Created a repair task for "${d.title}" at ${PRIORITY_LABEL[d.priority]} (${rec.reasons.join(", ")}), suggested ${d.suggestedTrade}${contractor ? ` · ${contractor.company}` : ""}, due ${d.suggestedDueDate}. Awaiting inspector approval.`,
      });
    }
  });
}

async function simulateRepairs(tasks: DemoTask[]) {
  const db = await readDb();
  for (const t of tasks) {
    const d = db.defects.find((x) => x.id === t.id)!;
    const contractorId = d.suggestedContractorId ?? db.contractors[0]?.id ?? null;
    await approveTask(t.id, { contractorId, dueDate: d.suggestedDueDate });
    await updateDefect(t.id, { status: "in_progress" });
    await updateDefect(t.id, { status: "repair_submitted" });
    await addTaskNote(t.id, "Demo script (simulated): the contractor reports the repair is complete.");
  }
}

async function loadFollowUp(inspectionId: string) {
  await mutateDb((db) => {
    recordAudit(db, {
      action: "demo.followup_loaded",
      entityType: "inspection",
      entityId: inspectionId,
      actor: ACTOR,
      kind: "follow_up_upload",
      message: `Loaded the sample follow-up walkthrough of Unit 2B (${SCRIPT.length} illustrated sample frames). Sample data, not a real video.`,
      media: SCRIPT.map((s) => ({ fileName: s.after, label: `Follow-up: ${s.title} (sample)` })),
    });
  });
}

async function compare(tasks: DemoTask[]) {
  const provider = new ScriptedDemoProvider();
  for (const t of tasks) {
    if (t.verification) continue;
    const s = SCRIPT.find((x) => x.title === t.title)!;
    await verifyRepair(t.id, { kind: "sample", fileName: s.after }, provider);
  }
}

async function reportResult(inspectionId: string, final: { message: string }) {
  await mutateDb((db) => {
    recordAudit(db, {
      action: "demo.result_reported",
      entityType: "inspection",
      entityId: inspectionId,
      actor: ACTOR,
      kind: "final_status",
      message: `Project Riverside demo result (simulated): ${final.message}`,
    });
  });
}

/** Run the next step. Steps run one at a time; a second click while one runs gets 409. */
export function nextDemoStep(): Promise<DemoState> {
  return runExclusive("demo:riverside", "A demo step is already running.", async () => {
    await ensureProject();
    const s = stateOf(await readDb());
    const id = s.inspection?.id ?? "";
    switch (s.step) {
      case 0:
        await loadWalkthrough();
        break;
      case 1:
        await showFindings(id);
        break;
      case 2:
        await generateTasks(id);
        break;
      case 3:
        await simulateRepairs(s.tasks);
        break;
      case 4:
        await loadFollowUp(id);
        break;
      case 5:
        await compare(s.tasks);
        break;
      case 6:
        await reportResult(id, s.final ?? finalOf(s.tasks));
        break;
      default:
        throw new HttpError(409, "The demo is complete. Reset it to run it again.");
    }
    return stateOf(await readDb());
  });
}

/** Run every remaining step. */
export async function runDemoToEnd(): Promise<DemoState> {
  let s = await getDemoState();
  while (s.step < DEMO_STEPS.length) s = await nextDemoStep();
  return s;
}

/**
 * Restore the original sample project. The journal is append-only, so the previous run is archived,
 * not deleted: its inspection is hidden from lists and its tasks are superseded, and both stay in
 * the journal [audit-journal-history 2].
 */
export function resetDemo(): Promise<DemoState> {
  return runExclusive("demo:riverside", "A demo step is already running.", async () => {
    await ensureProject();
    await mutateDb((db) => {
      const now = new Date().toISOString();
      let archived = 0;
      for (const i of db.inspections.filter((x) => x.projectId === DEMO_PROJECT_ID && !x.archivedAt)) {
        i.archivedAt = now;
        archived++;
      }
      for (const d of db.defects.filter((x) => x.projectId === DEMO_PROJECT_ID && !x.supersededAt)) {
        d.supersededAt = now;
        d.status = "dismissed";
        d.updatedAt = now;
        d.notes.push({
          id: randomUUID(),
          at: now,
          author: "System",
          text: "Archived by Reset demo. History is kept in the journal.",
        });
      }
      recordAudit(db, {
        action: "demo.reset",
        entityType: "project",
        entityId: DEMO_PROJECT_ID,
        actor: ACTOR,
        kind: "admin",
        message: archived
          ? "Reset the Project Riverside demo. The previous run was archived; its records stay in the journal."
          : "Reset the Project Riverside demo (nothing to archive).",
      });
    });
    return stateOf(await readDb());
  });
}
