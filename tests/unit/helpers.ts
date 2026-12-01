import type { Contractor, Database, Defect, Inspection, Verification } from "@/lib/domain/types";

/** Test fixtures. Plain objects with sensible defaults; override only what a test cares about. */

export const TODAY = "2026-12-01";

export function makeDefect(overrides: Partial<Defect> = {}): Defect {
  return {
    id: "d1",
    inspectionId: "i1",
    projectId: "p1",
    title: "Hairline crack at drywall tape joint",
    description: "Vertical hairline crack along a tape joint.",
    category: "wall_crack",
    severity: "minor",
    location: "Unit 4B, living room",
    timestampSec: 12,
    confidence: 0.8,
    recommendation: "Re-tape, finish, and repaint the joint.",
    status: "awaiting_review",
    contractorId: null,
    dueDate: null,
    priority: 3,
    suggestedTrade: "Drywall / Plaster",
    suggestedContractorId: null,
    suggestedDueDate: null,
    approvedAt: null,
    notes: [],
    evidenceImage: "samples/crack.svg",
    supersededAt: null,
    detectedAt: "2026-11-20T10:00:00.000Z",
    createdAt: "2026-11-20T10:00:00.000Z",
    updatedAt: "2026-11-20T10:00:00.000Z",
    ...overrides,
  };
}

export function makeContractor(overrides: Partial<Contractor> = {}): Contractor {
  return {
    id: "c1",
    name: "Dana Reyes",
    company: "Bayline Drywall & Paint",
    trade: "Drywall and paint",
    email: "dana@example.com",
    createdAt: "2026-11-01T00:00:00.000Z",
    ...overrides,
  };
}

export function makeInspection(overrides: Partial<Inspection> = {}): Inspection {
  return {
    id: "i1",
    projectId: "p1",
    title: "Level 4 walkthrough",
    location: "Unit 4B",
    inspector: "Inspector",
    video: null,
    frames: [{ fileName: "00000000-0000-0000-0000-000000000001.jpg", timestampSec: 12 }],
    status: "completed",
    provider: "demo",
    model: "demo-v2",
    summary: "Demo summary",
    error: null,
    createdAt: "2026-11-20T09:00:00.000Z",
    analyzedAt: "2026-11-20T09:05:00.000Z",
    isSample: false,
    analyses: [
      {
        at: "2026-11-20T09:05:00.000Z",
        provider: "demo",
        model: "demo-v2",
        summary: "Demo summary",
        findings: 1,
        frames: 1,
      },
    ],
    closedAt: null,
    ...overrides,
  };
}

export function makeVerification(overrides: Partial<Verification> = {}): Verification {
  return {
    id: "v1",
    defectId: "d1",
    video: null,
    sourceType: "sample",
    frames: [],
    before: null,
    verdict: "verified",
    confidence: 0.9,
    reasoning: "The crack no longer appears.",
    sameLocation: "yes",
    evidenceQuality: "good",
    bestAfterIndex: 0,
    observations: [],
    remainingDamage: [],
    limitations: [],
    outcome: "visually_verified",
    outcomeReasons: [],
    requiresHumanApproval: false,
    safetyCritical: false,
    provider: "demo",
    model: "demo-v2",
    decisions: [],
    createdAt: "2026-11-25T10:00:00.000Z",
    ...overrides,
  };
}

export function makeDb(overrides: Partial<Database> = {}): Database {
  return {
    version: 5,
    projects: [
      { id: "p1", name: "Harbor View Residences", address: "1 Harbor Way", createdAt: "2026-11-01T00:00:00.000Z" },
    ],
    contractors: [makeContractor()],
    inspections: [makeInspection()],
    defects: [makeDefect({ contractorId: "c1" })],
    verifications: [],
    audit: [],
    settings: {
      providerMode: "mock",
      model: "gemini-2.5-flash",
      openaiModel: "gpt-4o-mini",
      confidenceThreshold: 0.6,
      inspectionFocus: "",
      maxUploadMb: 100,
    },
    ...overrides,
  };
}

/** Deep copy, so a test can mutate the "next" state without touching "prev". */
export const clone = <T>(value: T): T => structuredClone(value);
