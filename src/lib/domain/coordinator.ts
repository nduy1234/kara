/**
 * Autonomous repair coordinator [repair-coordination 4]. Pure functions: it recommends
 * priorities, trades, contractors, due dates, and next actions, and flags overdue work.
 * It never changes data, sends messages, or assigns anyone. Every suggestion is applied
 * only by an explicit inspector action through the API, which writes the audit journal.
 */
import { CONTRACTOR_STATUSES, OPEN_STATUSES } from "./status";
import type { Contractor, Defect, DefectCategory, Priority, Severity } from "./types";

/* ---------- Trades ---------- */

export const CATEGORY_TRADE: Record<DefectCategory, { trade: string; keywords: string[] }> = {
  wall_crack: { trade: "Drywall / Plaster", keywords: ["drywall", "plaster", "paint", "framing"] },
  water_damage: { trade: "Plumbing", keywords: ["plumb", "roof", "waterproof", "envelope"] },
  exposed_wiring: { trade: "Electrical", keywords: ["electric"] },
  missing_materials: { trade: "General contractor", keywords: ["general", "carpentry", "safety", "framing"] },
  installation_issue: { trade: "Installing trade", keywords: ["firestop", "mechanical", "hvac", "general", "install"] },
  damaged_surface: { trade: "Finish carpentry / Paint", keywords: ["carpentry", "paint", "drywall", "finish"] },
  incomplete_finishing: { trade: "Paint / Finishes", keywords: ["paint", "finish", "drywall", "tile"] },
};

/** Title keywords that point at a specific trade more precisely than the category does. */
const TITLE_TRADE: Array<[RegExp, string[]]> = [
  [/firestop|penetration|rated wall/i, ["firestop"]],
  [/duct|hvac|diffuser/i, ["mechanical", "hvac"]],
  [/tile|grout/i, ["tile"]],
  [/guardrail|handrail|railing/i, ["general", "safety"]],
];

function tradeScore(contractor: Contractor, keywords: string[]): number {
  const t = `${contractor.trade} ${contractor.company}`.toLowerCase();
  const i = keywords.findIndex((k) => t.includes(k));
  return i < 0 ? 0 : keywords.length - i;
}

export function suggestTrade(d: Pick<Defect, "category" | "title">): string {
  const byTitle = TITLE_TRADE.find(([re]) => re.test(d.title));
  if (byTitle?.[1][0] === "firestop") return "Firestopping";
  if (byTitle?.[1][0] === "mechanical") return "Mechanical / HVAC";
  return CATEGORY_TRADE[d.category].trade;
}

/** Best-matching contractor by trade, breaking ties by the lightest open workload. */
export function suggestContractor(
  d: Pick<Defect, "category" | "title">,
  contractors: Contractor[],
  openLoad: Record<string, number>,
): Contractor | null {
  const keywords = [
    ...(TITLE_TRADE.find(([re]) => re.test(d.title))?.[1] ?? []),
    ...CATEGORY_TRADE[d.category].keywords,
  ];
  const ranked = contractors
    .map((c) => ({ c, score: tradeScore(c, keywords), load: openLoad[c.id] ?? 0 }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.load - b.load);
  return ranked[0]?.c ?? null;
}

/* ---------- Priority and due dates ---------- */

const SAFETY_CATEGORIES: DefectCategory[] = ["exposed_wiring", "missing_materials"];
const BASE_PRIORITY: Record<Severity, Priority> = { critical: 1, major: 2, minor: 3 };
const DUE_DAYS: Record<Priority, number> = { 1: 2, 2: 5, 3: 10, 4: 14 };

export const PRIORITY_LABEL: Record<Priority, string> = {
  1: "P1 · Urgent",
  2: "P2 · High",
  3: "P3 · Normal",
  4: "P4 · Low",
};

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(toIso.slice(0, 10)) - Date.parse(fromIso.slice(0, 10))) / 86_400_000);
}

export function addDays(today: string, days: number): string {
  return new Date(Date.parse(today.slice(0, 10)) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Days past due (positive) for open work, or null. */
export function overdueDays(d: Pick<Defect, "dueDate" | "status">, today: string): number | null {
  if (!d.dueDate || !OPEN_STATUSES.includes(d.status)) return null;
  const n = daysBetween(d.dueDate, today);
  return n > 0 ? n : null;
}

export interface PriorityRecommendation {
  priority: Priority;
  reasons: string[];
}

/** Recommend a priority from severity, safety category, confidence, lateness, and failed verifications. */
export function recommendPriority(
  d: Pick<Defect, "severity" | "category" | "confidence" | "dueDate" | "status">,
  opts: { today: string; threshold: number; failedVerifications?: number },
): PriorityRecommendation {
  let p: number = BASE_PRIORITY[d.severity];
  const reasons = [`${d.severity[0]!.toUpperCase()}${d.severity.slice(1)} severity`];
  if (SAFETY_CATEGORIES.includes(d.category) && p > 1) {
    p -= 1;
    reasons.push("life-safety category");
  }
  const late = overdueDays(d, opts.today);
  if (late) {
    p -= 1;
    reasons.push(`${late} day${late === 1 ? "" : "s"} overdue`);
  }
  if ((opts.failedVerifications ?? 0) > 0) {
    p -= 1;
    reasons.push("failed a repair verification");
  }
  if (d.confidence < opts.threshold && d.severity === "minor") {
    p += 1;
    reasons.push("low AI confidence");
  }
  return { priority: Math.min(4, Math.max(1, p)) as Priority, reasons };
}

export function suggestDueDate(priority: Priority, today: string): string {
  return addDays(today, DUE_DAYS[priority]);
}

/* ---------- Next action ---------- */

export type ActionKind =
  "review" | "approve_assign" | "follow_up" | "verify" | "send_back" | "decide" | "wait" | "none";

export interface NextAction {
  kind: ActionKind;
  label: string;
  reason: string;
  href: string;
  /** Lower is more urgent; used to rank the coordinator queue. */
  urgency: number;
}

export function nextAction(
  d: Pick<Defect, "id" | "status" | "priority" | "dueDate" | "approvedAt" | "suggestedContractorId">,
  ctx: { today: string; contractorName: string | null; suggestedName: string | null },
): NextAction {
  const href = `/defects/${d.id}`;
  const late = overdueDays(d, ctx.today);
  const dueIn = d.dueDate ? daysBetween(ctx.today, d.dueDate) : null;
  const base = d.priority * 10;
  switch (d.status) {
    case "detected":
    case "awaiting_review":
      return ctx.suggestedName
        ? {
            kind: "approve_assign",
            label: `Review and approve for ${ctx.suggestedName}`,
            reason: "AI-generated task waiting for your approval.",
            href,
            urgency: base - 3,
          }
        : {
            kind: "review",
            label: "Review and choose a contractor",
            reason: "No contractor matches this trade yet.",
            href,
            urgency: base - 3,
          };
    case "requires_human_review":
      return {
        kind: "decide",
        label: "Review the evidence and decide",
        reason: "The AI was not confident enough to decide on its own.",
        href,
        urgency: base - 4,
      };
    case "assigned":
    case "in_progress":
      if (late)
        return {
          kind: "follow_up",
          label: `Follow up with ${ctx.contractorName ?? "the contractor"}`,
          reason: `${late} day${late === 1 ? "" : "s"} overdue.`,
          href,
          urgency: base - 6 - Math.min(late, 9),
        };
      return {
        kind: "wait",
        label:
          d.status === "assigned"
            ? `Waiting for ${ctx.contractorName ?? "contractor"} to start`
            : `${ctx.contractorName ?? "Contractor"} is working on it`,
        reason:
          dueIn === null
            ? "No due date set."
            : dueIn === 0
              ? "Due today."
              : `Due in ${dueIn} day${dueIn === 1 ? "" : "s"}.`,
        href,
        urgency: base + 5 + (dueIn ?? 5),
      };
    case "repair_submitted":
      return {
        kind: "verify",
        label: "Record a follow-up video and verify",
        reason: "The contractor reports the repair is done.",
        href: `/verification?defect=${d.id}`,
        urgency: base - 5,
      };
    case "verification_pending":
      return {
        kind: "wait",
        label: "Verification in progress",
        reason: "Phantom is comparing before and after.",
        href: `/verification?defect=${d.id}`,
        urgency: base + 2,
      };
    case "unresolved":
      return {
        kind: "send_back",
        label: `Send back to ${ctx.contractorName ?? "the contractor"}`,
        reason: "The follow-up still shows the defect.",
        href,
        urgency: base - 5,
      };
    case "visually_verified":
    case "dismissed":
      return {
        kind: "none",
        label: "No action needed",
        reason: d.status === "dismissed" ? "Dismissed." : "Repair verified.",
        href,
        urgency: 999,
      };
  }
}

/* ---------- Plan ---------- */

export interface CoordinatorItem {
  defectId: string;
  title: string;
  status: Defect["status"];
  priority: Priority;
  recommendedPriority: PriorityRecommendation;
  overdueDays: number | null;
  contractorName: string | null;
  suggestedContractor: { id: string; name: string } | null;
  action: NextAction;
}

export interface CoordinatorPlan {
  queue: CoordinatorItem[];
  overdue: CoordinatorItem[];
  awaitingApproval: CoordinatorItem[];
  priorityChanges: CoordinatorItem[];
  counts: { open: number; overdue: number; awaitingApproval: number; needsDecision: number; toVerify: number };
}

/** Rank all open tasks by urgency and collect the lists the coordinator page shows. */
export function buildPlan(
  defects: Defect[],
  contractors: Contractor[],
  opts: { today: string; threshold: number; failedVerifications: Record<string, number> },
): CoordinatorPlan {
  const byId = new Map(contractors.map((c) => [c.id, c]));
  const items: CoordinatorItem[] = defects
    .filter((d) => OPEN_STATUSES.includes(d.status))
    .map((d) => {
      const contractor = d.contractorId ? (byId.get(d.contractorId) ?? null) : null;
      const suggested = d.suggestedContractorId ? (byId.get(d.suggestedContractorId) ?? null) : null;
      return {
        defectId: d.id,
        title: d.title,
        status: d.status,
        priority: d.priority,
        recommendedPriority: recommendPriority(d, {
          today: opts.today,
          threshold: opts.threshold,
          failedVerifications: opts.failedVerifications[d.id],
        }),
        overdueDays: overdueDays(d, opts.today),
        contractorName: contractor?.company ?? null,
        suggestedContractor: suggested ? { id: suggested.id, name: suggested.company } : null,
        action: nextAction(d, {
          today: opts.today,
          contractorName: contractor?.company ?? null,
          suggestedName: suggested?.company ?? null,
        }),
      };
    })
    .sort((a, b) => a.action.urgency - b.action.urgency);
  const awaitingApproval = items.filter((i) => i.status === "awaiting_review" || i.status === "detected");
  return {
    queue: items,
    overdue: items.filter((i) => i.overdueDays !== null),
    awaitingApproval,
    priorityChanges: items.filter((i) => i.recommendedPriority.priority !== i.priority),
    counts: {
      open: items.length,
      overdue: items.filter((i) => i.overdueDays !== null).length,
      awaitingApproval: awaitingApproval.length,
      needsDecision: items.filter((i) => i.status === "requires_human_review").length,
      toVerify: items.filter((i) => i.status === "repair_submitted").length,
    },
  };
}

/** Workload per contractor (open contractor-owned tasks) for suggestions. */
export function openLoad(defects: Defect[]): Record<string, number> {
  const load: Record<string, number> = {};
  for (const d of defects)
    if (d.contractorId && CONTRACTOR_STATUSES.includes(d.status))
      load[d.contractorId] = (load[d.contractorId] ?? 0) + 1;
  return load;
}

/**
 * Draft a reminder for the inspector to copy and send themselves. PhantomInspect never sends it.
 */
export function draftReminder(
  d: Pick<Defect, "title" | "location" | "dueDate" | "recommendation">,
  contractor: Pick<Contractor, "name" | "company">,
  late: number | null,
): string {
  return [
    `Hi ${contractor.name.split(" ")[0]},`,
    "",
    `Following up on "${d.title}"${d.location ? ` at ${d.location}` : ""}.`,
    late
      ? `It was due ${d.dueDate} and is now ${late} day${late === 1 ? "" : "s"} overdue.`
      : d.dueDate
        ? `It is due ${d.dueDate}.`
        : "",
    d.recommendation ? `Required fix: ${d.recommendation}` : "",
    "",
    "Please reply with an updated completion date, or let me know when it is ready for verification.",
    "",
    "Thanks",
  ]
    .filter((l, i, a) => l !== "" || a[i - 1] !== "")
    .join("\n");
}
