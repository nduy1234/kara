/**
 * Phantom, the ghost inspector. Pure functions that turn app state into short,
 * friendly, professional guidance. No I/O, safe to import from client components.
 */
import type {
  DefectCategory,
  DefectStatus,
  Inspection,
  Severity,
  Verdict,
  VerificationOutcome,
} from "@/lib/domain/types";

export type PhantomMood = "idle" | "scanning" | "alert" | "happy" | "concerned";

export interface PhantomStep {
  label: string;
  href: string;
}

export interface PhantomMessage {
  mood: PhantomMood;
  title: string;
  body: string;
  steps: PhantomStep[];
}

const WORDS = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];

export function numberWord(n: number): string {
  return n >= 0 && n <= 10 ? WORDS[n]! : String(n);
}

/** "Two problems" for small counts, "14 problems" otherwise. */
export function countWord(n: number, singular: string, plural = `${singular}s`): string {
  return `${numberWord(n)} ${n === 1 ? singular : plural}`;
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/* ---------- Dashboard ---------- */

export function dashboardMessage(d: {
  openDefects: number;
  verified: number;
  awaitingVerification: number;
  criticalOpen: number;
  overdue: number;
  inspections: number;
  topCritical: { id: string; title: string; location: string } | null;
}): PhantomMessage {
  if (d.inspections === 0) {
    return {
      mood: "idle",
      title: "Quiet in here. Too quiet.",
      body: "Upload a walkthrough video and I will look for anything hiding in the walls.",
      steps: [{ label: "Start an inspection", href: "/inspections" }],
    };
  }
  if (d.openDefects === 0) {
    return {
      mood: "happy",
      title: "Nothing left haunting your sites.",
      body: `${countWord(d.verified, "repair")} verified and no open items. Time for the next walkthrough.`,
      steps: [{ label: "Start an inspection", href: "/inspections" }],
    };
  }
  const steps: PhantomStep[] = [];
  if (d.awaitingVerification > 0)
    steps.push({
      label: `Verify ${d.awaitingVerification} repair${d.awaitingVerification === 1 ? "" : "s"}`,
      href: "/verification",
    });
  if (d.topCritical) steps.push({ label: "Review the top critical item", href: `/defects/${d.topCritical.id}` });
  if (d.overdue > 0)
    steps.push({ label: `Chase ${d.overdue} overdue item${d.overdue === 1 ? "" : "s"}`, href: "/punch-list?sort=due" });
  steps.push({ label: "Open the repair coordinator", href: "/coordinator" });

  // e.g. "Two problems resolved. One still haunting this project."
  const title =
    d.verified > 0
      ? `${countWord(d.verified, "problem")} resolved. ${numberWord(d.openDefects)} still haunting this project.`
      : `${countWord(d.openDefects, "open defect")} on the board.`;
  const body = d.criticalOpen
    ? `${countWord(d.criticalOpen, "critical item")} need${d.criticalOpen === 1 ? "s" : ""} attention first${d.topCritical ? `, starting with ${lower(d.topCritical.title)}` : ""}.`
    : d.awaitingVerification
      ? "Repair detected. Verification required."
      : "No critical items. Keep contractors moving on the rest.";
  return { mood: d.criticalOpen ? "alert" : "idle", title, body, steps: steps.slice(0, 3) };
}

/* ---------- Inspection ---------- */

export function inspectionMessage(
  inspection: Pick<Inspection, "id" | "status" | "error" | "isSample"> & { video: unknown },
  findings: Array<{ severity: Severity; category: DefectCategory; location: string; belowThreshold?: boolean }>,
  isDemo = false,
): PhantomMessage {
  switch (inspection.status) {
    case "uploaded":
      return {
        mood: "idle",
        title: "Footage received.",
        body: "Run the analysis and I will go frame by frame looking for defects.",
        steps: [],
      };
    case "analyzing":
      return {
        mood: "scanning",
        title: isDemo ? "Preparing demo findings…" : "Scanning every frame…",
        body: isDemo
          ? "Demo mode does not analyze images. It attaches sample findings to your frames."
          : "Checking walls, ceilings, openings, and finishes. Nothing escapes a ghost.",
        steps: [],
      };
    case "failed":
      return {
        mood: "concerned",
        title: "My vision went blurry.",
        body: `The analysis did not finish${inspection.error ? `: ${inspection.error}` : "."} Retry, or check the AI settings.`,
        steps: [{ label: "Check AI settings", href: "/settings" }],
      };
  }
  const actionable = findings.filter((f) => !f.belowThreshold);
  if (isDemo) {
    return {
      mood: "idle",
      title: inspection.isSample
        ? "This is sample data, not a real inspection."
        : "Demo mode: these findings are simulated.",
      body: inspection.isSample
        ? "The findings and images were loaded to show how PhantomInspect works. Upload a walkthrough to try the full workflow."
        : `I attached ${countWord(findings.length, "sample finding").toLowerCase()} to real frames from your video so you can try the workflow. I did not analyze the images. Add an AI provider in Settings for a real inspection.`,
      steps: [
        { label: "Configure an AI provider", href: "/settings" },
        { label: "Open the punch list", href: "/punch-list" },
      ],
    };
  }
  if (actionable.length === 0) {
    return {
      mood: "happy",
      title: "Clean walkthrough.",
      body: "I did not find anything above the confidence threshold.",
      steps: [],
    };
  }
  const critical = actionable.filter((f) => f.severity === "critical").length;
  const inWall = actionable.some(
    (f) => f.category === "wall_crack" || f.category === "water_damage" || /wall|partition|drywall/i.test(f.location),
  );
  const held = findings.length - actionable.length;
  return {
    mood: critical ? "alert" : "idle",
    title: inWall
      ? "I spotted something hiding in this wall."
      : `I found ${countWord(actionable.length, "item").toLowerCase()} worth a closer look.`,
    body: [
      `${countWord(actionable.length, "finding")} made the punch list${critical ? `, ${critical} critical` : ""}.`,
      held ? `${countWord(held, "low-confidence finding")} held for your review.` : "",
      "Click a timestamp to see exactly what I saw.",
    ]
      .filter(Boolean)
      .join(" "),
    steps: [
      { label: "Assign on the punch list", href: "/punch-list" },
      { label: "Browse all evidence", href: "/defects" },
    ],
  };
}

/* ---------- Defect ---------- */

const WHY_IT_MATTERS: Record<DefectCategory, string> = {
  wall_crack:
    "Cracks can point to framing movement, settlement, or missing reinforcement. Wide or diagonal cracks deserve an engineer's look.",
  water_damage:
    "Moisture spreads out of sight and leads to mold and rot. Find and fix the source before repairing finishes.",
  exposed_wiring: "Exposed or unprotected conductors are a shock and fire risk and will fail electrical inspection.",
  missing_materials:
    "Something specified is not installed. If it is protective, like a guardrail or cover, it is a safety gap right now.",
  installation_issue:
    "Incorrect installation tends to fail early or fail inspection. Fixing it now is cheaper than after close-up.",
  damaged_surface: "Owners notice damage first at walkthrough. Repair before the area is turned over.",
  incomplete_finishing: "Unfinished work will be on the owner's punch list if it is not on yours. Cheap to fix now.",
};

const SEVERITY_ADVICE: Record<Severity, string> = {
  critical: "Treat as priority one.",
  major: "Fix before turnover.",
  minor: "Batch with other finish work.",
};

export function defectMessage(d: {
  id: string;
  status: DefectStatus;
  category: DefectCategory;
  severity: Severity;
  location: string;
  contractorName: string | null;
  lastVerdict: Verdict | null;
  belowThreshold: boolean;
  isDemo?: boolean;
}): PhantomMessage {
  const why = `${WHY_IT_MATTERS[d.category]} ${SEVERITY_ADVICE[d.severity]}`;
  switch (d.status) {
    case "detected":
    case "awaiting_review":
      return {
        mood: d.severity === "critical" ? "alert" : "idle",
        title: d.isDemo ? "Sample task awaiting review (Demo mode)." : "New repair task. Your call.",
        body: `${why} I filled in a suggested trade, contractor, priority, and due date. Nothing is assigned until you approve.`,
        steps: [],
      };
    case "requires_human_review":
      return {
        mood: "concerned",
        title: d.isDemo
          ? "Needs your review (Demo mode)."
          : d.lastVerdict
            ? "I could not decide this one."
            : "I am not fully sure about this one.",
        body: d.isDemo
          ? `This sample result is below your confidence threshold, so it needs a human decision. Check the evidence, then approve or dismiss. ${why}`
          : d.lastVerdict
            ? "The follow-up was inconclusive or below the confidence threshold. Compare before and after and make the call."
            : `My confidence is below your threshold. Check the evidence, then approve or dismiss. ${why}`,
        steps: d.lastVerdict ? [{ label: "Open verification workspace", href: `/verification?defect=${d.id}` }] : [],
      };
    case "assigned":
    case "in_progress":
      return {
        mood: "idle",
        title: d.status === "assigned" ? "Assigned and waiting." : "Repair in progress.",
        body: `${d.contractorName ?? "The contractor"} owns this. When they report it fixed, mark the repair submitted and record a short follow-up clip.`,
        steps: [],
      };
    case "unresolved":
      return d.isDemo
        ? {
            mood: "idle",
            title: "Demo verdict: unresolved.",
            body: `This verdict is simulated, not an AI comparison. In a real inspection it would go back to ${d.contractorName ?? "the contractor"}.`,
            steps: [],
          }
        : {
            mood: "concerned",
            title: "This defect hasn't ghosted us. It is still here.",
            body: `The follow-up still shows the problem. Send it back to ${d.contractorName ?? "the contractor"} with the evidence.`,
            steps: [],
          };
    case "repair_submitted":
      return {
        mood: "scanning",
        title: "Repair detected. Verification required.",
        body: `Record 10–20 seconds of the ${d.location || "repaired area"} from the same angle as the original and upload it. I will compare before and after.`,
        steps: [{ label: "Open verification workspace", href: `/verification?defect=${d.id}` }],
      };
    case "verification_pending":
      return {
        mood: "scanning",
        title: "Comparing before and after…",
        body: "The follow-up evidence is uploaded and the check is running.",
        steps: [],
      };
    case "visually_verified":
      return d.isDemo
        ? {
            mood: "happy",
            title: "Marked visually verified.",
            body: "The verdict behind this came from Demo mode or your decision. It is recorded in the audit journal.",
            steps: [],
          }
        : {
            mood: "happy",
            title: "Exorcised. This one is fixed.",
            body: "The repair is visually verified and recorded in the audit journal.",
            steps: [],
          };
    case "dismissed":
      return {
        mood: "idle",
        title: "Dismissed as a false positive.",
        body: "Just a shadow, then. Reopen it if you change your mind.",
        steps: [],
      };
  }
}

/* ---------- Verification ---------- */

export function outcomeMessage(
  outcome: VerificationOutcome | null,
  opts: { isDemo?: boolean; safetyCritical?: boolean; pendingApproval?: boolean; location?: string } = {},
): PhantomMessage {
  const demo = opts.isDemo ? " This is a Demo mode result: simulated, not AI analysis." : "";
  switch (outcome) {
    case "visually_verified":
      return {
        mood: "happy",
        title: opts.isDemo ? "Demo result: visually verified." : "Repair visually verified.",
        body: `The original defect no longer appears in the follow-up evidence. One less ghost on site.${demo} This is a visual check, not a code or safety certification.`,
        steps: [],
      };
    case "unresolved":
      return {
        mood: "concerned",
        title: opts.isDemo ? "Demo result: unresolved." : "This defect hasn't ghosted us. It is still here.",
        body: `The original defect still appears in the follow-up, so it goes back to the contractor.${demo}`,
        steps: [],
      };
    case "human_review_required":
      if (opts.pendingApproval && opts.safetyCritical) {
        return {
          mood: "alert",
          title: "Looks fixed, but a person has to sign off.",
          body: `This is a safety-critical repair. I will not mark it verified on my own. Review the comparison and approve it, or mark it unresolved.${demo}`,
          steps: [],
        };
      }
      return {
        mood: "concerned",
        title: "I could not get a clear enough look.",
        body: `The evidence is insufficient, ambiguous, or inconsistent. Compare the images and decide, or upload a steadier clip of the ${opts.location || "repaired area"}.${demo}`,
        steps: [],
      };
    default:
      return {
        mood: "scanning",
        title: "Repair detected. Verification required.",
        body: "Upload a follow-up video or photos of the same spot. I will compare them with the original evidence.",
        steps: [],
      };
  }
}

/* ---------- Route guides for the Phantom dock ---------- */

export const ROUTE_GUIDES: Array<{ match: RegExp; title: string; tips: string[] }> = [
  {
    match: /^\/$/,
    title: "Executive dashboard",
    tips: [
      "Severity and progress only count findings above your confidence threshold.",
      "Click any project, inspection, or activity row to drill in.",
    ],
  },
  {
    match: /^\/inspections\/[^/]+/,
    title: "Inspection workspace",
    tips: [
      "Click a timestamp or a marker on the timeline to jump to the evidence.",
      "Dimmed findings are below the confidence threshold. Open one to assign or dismiss it.",
    ],
  },
  {
    match: /^\/inspections/,
    title: "New inspection",
    tips: [
      "Drag a walkthrough video onto the drop zone. MP4, MOV, or WebM. Frames are extracted in your browser before upload.",
      "Walk slowly and pause on problem areas. Pauses make sharper evidence frames.",
    ],
  },
  {
    match: /^\/defects\/[^/]+/,
    title: "Defect details",
    tips: [
      "Use the frame strip to step around the evidence moment.",
      "Assigning a contractor moves the item to Assigned automatically.",
    ],
  },
  {
    match: /^\/defects/,
    title: "Defects and evidence",
    tips: ["Tick Include low confidence to see everything I flagged.", "Every card links to the exact video moment."],
  },
  {
    match: /^\/punch-list/,
    title: "Punch list",
    tips: [
      "Click a column header to sort. Click it again to reverse.",
      "Export CSV for contractors who do not use PhantomInspect.",
    ],
  },
  {
    match: /^\/coordinator/,
    title: "Repair coordinator",
    tips: [
      "I only recommend. Nothing is assigned or sent until you approve it.",
      "Select suggestions and confirm to apply them in one step. Each change is journaled.",
    ],
  },
  {
    match: /^\/contractors/,
    title: "Contractors",
    tips: ["Overdue counts use each item's due date.", "Add every trade you work with so assignments are one click."],
  },
  {
    match: /^\/verification/,
    title: "Verification workspace",
    tips: [
      "Pick a task, then upload a follow-up video or photos of the same spot.",
      "Use Highlight changes to see where the images differ. Camera movement shows up too.",
      "Safety-critical repairs always need a person's approval. This is a visual check, never a certification.",
    ],
  },
  {
    match: /^\/audit/,
    title: "Inspection journal",
    tips: [
      "The journal is append-only and hash-chained. Editing any event breaks the chain, and the badge at the top turns red.",
      "Filter by project, defect, contractor, status, type, or date. Filters live in the URL, so you can share a view.",
    ],
  },
  {
    match: /^\/projects/,
    title: "Project records",
    tips: [
      "The PDF report includes evidence, repairs, verification results, outstanding issues, and the journal.",
      "Each report's SHA-256 is written to the journal, so a printed copy can be matched to the record.",
    ],
  },
  {
    match: /^\/settings/,
    title: "Settings",
    tips: [
      "Raise the confidence threshold to see fewer, surer findings.",
      "Without GEMINI_API_KEY or OPENAI_API_KEY I run in Demo mode. Demo results are simulated, never AI analysis.",
    ],
  },
];

export function routeGuide(pathname: string) {
  return ROUTE_GUIDES.find((g) => g.match.test(pathname)) ?? ROUTE_GUIDES[0]!;
}
