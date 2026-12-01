import { z } from "zod";
import {
  DEFECT_CATEGORIES,
  type DefectCategory,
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
  const raw = String(value ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if ((DEFECT_CATEGORIES as readonly string[]).includes(raw)) return raw as DefectCategory;
  return CATEGORY_SYNONYMS.find(([re]) => re.test(raw))?.[1] ?? "installation_issue";
}

export const FindingSchema = z.object({
  title: shortText(120),
  description: shortText(1000),
  category: z.preprocess(normalizeCategory, z.enum(DEFECT_CATEGORIES)),
  severity: z.preprocess((v) => String(v ?? "").trim().toLowerCase(), z.enum(SEVERITIES)),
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

export const VerificationResultSchema = z.object({
  verdict: z.enum(VERDICTS),
  confidence: z.coerce.number().min(0).max(1),
  reasoning: shortText(2000),
});
export type VerificationResult = z.infer<typeof VerificationResultSchema>;

/* ---------- API input ---------- */

export const CreateInspectionFieldsSchema = z.object({
  title: shortText(120),
  projectId: id,
  location: z.string().trim().max(200).default(""),
  inspector: z.string().trim().max(80).default("Lead Inspector"),
  durationSec: z.coerce.number().min(0).max(60 * 60 * 4).optional(),
});

export const UpdateDefectSchema = z
  .object({
    status: z.enum(DEFECT_STATUSES).optional(),
    severity: z.enum(SEVERITIES).optional(),
    contractorId: id.nullable().optional(),
    dueDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
      .nullable()
      .optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "No changes provided");
export type UpdateDefectInput = z.infer<typeof UpdateDefectSchema>;

export const CreateContractorSchema = z.object({
  name: shortText(80),
  company: shortText(120),
  trade: shortText(60),
  email: z.string().trim().email().max(200),
});

export const OverrideVerificationSchema = z.object({
  verdict: z.enum(VERDICTS),
  reason: shortText(500),
});

const modelName = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-zA-Z0-9._:/-]+$/, "Letters, numbers, and . _ : / - only");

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
