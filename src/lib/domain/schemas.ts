import { z } from "zod";
import {
  DEFECT_CATEGORIES,
  type DefectCategory,
  type Priority,
  DEFECT_STATUSES,
  PROVIDER_MODES,
  SEVERITIES,
  VERDICTS,
} from "./types";

const id = z.string().uuid();
const shortText = (max: number) => z.string().trim().min(1).max(max);

/* ---------- AI output ---------- */

const CATEGORY_SYNONYMS: Array<[RegExp, DefectCategory]> = [
  [/crack/i, "wall_crack"],
  [/water|moist|leak|stain|mold|mould|damp|efflorescence|plumb/i, "water_damage"],
  [/wir|electric|conductor|junction|outlet|receptacle|cable/i, "exposed_wiring"],
  [/missing|absent|omitted/i, "missing_materials"],
  [/finish|paint|caulk|overspray|trim|tile|patch|incomplete/i, "incomplete_finishing"],
  [/damage|dent|gouge|scratch|chip|hole|broken|surface/i, "damaged_surface"],
  [/install|align|support|seal|fasten|mount|fire|penetration|structural|mechanical|duct/i, "installation_issue"],
];

/** Map model output onto the supported categories; unknown labels fall back to installation_issue. */
export function normalizeCategory(value: unknown): DefectCategory {
  const raw = String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if ((DEFECT_CATEGORIES as readonly string[]).includes(raw)) return raw as DefectCategory;
  return CATEGORY_SYNONYMS.find(([re]) => re.test(raw))?.[1] ?? "installation_issue";
}

export const FindingSchema = z.object({
  title: shortText(120),
  description: shortText(1000),
  category: z.preprocess(normalizeCategory, z.enum(DEFECT_CATEGORIES)),
  severity: z.preprocess(
    (v) =>
      String(v ?? "")
        .trim()
        .toLowerCase(),
    z.enum(SEVERITIES),
  ),
  location: z.string().trim().max(200).default(""),
  /** Index into the frames the model was given; the evidence image and timestamp come from that frame. */
  frameIndex: z.coerce.number().int().min(0),
  confidence: z.coerce.number().min(0).max(1),
  recommendation: z.string().trim().max(1000).default(""),
});
export type Finding = z.infer<typeof FindingSchema>;

export const AnalysisResultSchema = z.object({
  summary: z.string().trim().max(2000).default(""),
  findings: z.array(FindingSchema).max(100),
});
export type AnalysisResult = z.infer<typeof AnalysisResultSchema>;

const lower = (v: unknown) =>
  String(v ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

/** Structured before/after comparison from a provider [repair-verification 2]. */
export const VerificationResultSchema = z.object({
  verdict: z.preprocess(lower, z.enum(VERDICTS)),
  confidence: z.coerce.number().min(0).max(1),
  reasoning: shortText(2000),
  sameLocation: z.preprocess(lower, z.enum(["yes", "no", "unclear"])).catch("unclear"),
  evidenceQuality: z.preprocess(lower, z.enum(["good", "partial", "poor"])).catch("partial"),
  bestAfterFrameIndex: z.coerce.number().int().min(0).catch(0),
  observations: z
    .array(
      z.object({
        afterFrameIndex: z.coerce.number().int().min(0),
        finding: shortText(300),
        kind: z.preprocess(lower, z.enum(["resolved", "remaining_damage", "new_issue", "unclear"])).catch("unclear"),
      }),
    )
    .max(12)
    .catch([]),
  remainingDamage: z.array(z.string().trim().min(1).max(300)).max(10).catch([]),
  limitations: z.array(z.string().trim().min(1).max(300)).max(10).catch([]),
});
export type VerificationResult = z.infer<typeof VerificationResultSchema>;

/* ---------- API input ---------- */

export const CreateInspectionFieldsSchema = z.object({
  title: shortText(120),
  projectId: id,
  location: z.string().trim().max(200).default(""),
  inspector: z.string().trim().max(80).default("Lead Inspector"),
  durationSec: z.coerce
    .number()
    .min(0)
    .max(60 * 60 * 4)
    .optional(),
});

const dueDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const priority = z.coerce
  .number()
  .int()
  .min(1)
  .max(4)
  .transform((n) => n as Priority);

export const UpdateDefectSchema = z
  .object({
    status: z.enum(DEFECT_STATUSES).optional(),
    severity: z.enum(SEVERITIES).optional(),
    priority: priority.optional(),
    recommendation: z.string().trim().min(1).max(1000).optional(),
    contractorId: id.nullable().optional(),
    dueDate: dueDate.nullable().optional(),
    /** Required for human-judgment transitions (see requiresReason). Saved as a task note. */
    reason: z.string().trim().min(1).max(500).optional(),
    acknowledgeSafety: z.boolean().optional(),
  })
  .refine(
    (v) => Object.keys(v).filter((k) => k !== "reason" && k !== "acknowledgeSafety").length > 0,
    "No changes provided",
  );
export type UpdateDefectInput = z.infer<typeof UpdateDefectSchema>;

/** Inspector approval of an AI-generated task [repair-coordination 3.1]. Contractor optional. */
export const ApproveTaskSchema = z.object({
  contractorId: id.nullable().optional(),
  dueDate: dueDate.nullable().optional(),
  priority: priority.optional(),
  recommendation: z.string().trim().min(1).max(1000).optional(),
});
export type ApproveTaskInput = z.infer<typeof ApproveTaskSchema>;

export const AddNoteSchema = z.object({ text: z.string().trim().min(1).max(2000) });

/** Explicitly approved batch of coordinator suggestions. */
export const ApplySuggestionsSchema = z.object({
  defectIds: z.array(id).min(1).max(100),
  kind: z.enum(["assign", "priority"]),
});

export const CreateContractorSchema = z.object({
  name: shortText(80),
  company: shortText(120),
  trade: shortText(60),
  email: z.string().trim().email().max(200),
});

export const OverrideVerificationSchema = z.object({
  verdict: z.enum(VERDICTS),
  reason: shortText(500),
  /** Required to mark a safety-critical repair visually verified [repair-verification 4.4]. */
  acknowledgeSafety: z.boolean().optional(),
});

/**
 * Model names go into provider request URLs (Gemini) and bodies. `:` and `/` are allowed for names
 * such as `llama3.2-vision:11b` or `openai/gpt-4o-mini`, but not path segments like `..` [security-privacy-testing 2.4].
 */
const modelName = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-zA-Z0-9._:/-]+$/, "Letters, numbers, and . _ : / - only")
  .refine((v) => !/(^|\/)\.{1,2}(\/|$)/.test(v) && !v.startsWith("/") && !v.endsWith("/") && !v.includes("//"), {
    message: "Use a model name, not a path",
  });

export const UpdateSettingsSchema = z.object({
  providerMode: z.enum(PROVIDER_MODES),
  model: modelName,
  openaiModel: modelName,
  confidenceThreshold: z.coerce.number().min(0).max(1),
  inspectionFocus: z.string().trim().max(1000),
  maxUploadMb: z.coerce.number().int().min(1).max(1024),
});

export const DefectFilterSchema = z.object({
  status: z.enum(DEFECT_STATUSES).optional(),
  category: z.enum(DEFECT_CATEGORIES).optional(),
  severity: z.enum(SEVERITIES).optional(),
  projectId: id.optional(),
});
export type DefectFilter = z.infer<typeof DefectFilterSchema>;
