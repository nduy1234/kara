import { z } from "zod";
import {
  DEFECT_CATEGORIES,
  DEFECT_STATUSES,
  PROVIDER_MODES,
  SEVERITIES,
  VERDICTS,
} from "./types";

const id = z.string().uuid();
const shortText = (max: number) => z.string().trim().min(1).max(max);

/* ---------- AI output ---------- */

export const FindingSchema = z.object({
  title: shortText(120),
  description: shortText(1000),
  category: z.enum(DEFECT_CATEGORIES).catch("other"),
  severity: z.enum(SEVERITIES),
  location: z.string().trim().max(200).default(""),
  timestampSec: z.coerce.number().min(0),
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

export const UpdateSettingsSchema = z.object({
  providerMode: z.enum(PROVIDER_MODES),
  model: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-zA-Z0-9.\-_]+$/, "Letters, numbers, dot, dash, underscore only"),
  confidenceThreshold: z.coerce.number().min(0).max(1),
  inspectionFocus: z.string().trim().max(1000),
  maxUploadMb: z.coerce.number().int().min(1).max(1024),
});

export const DefectFilterSchema = z.object({
  status: z.enum(DEFECT_STATUSES).optional(),
  severity: z.enum(SEVERITIES).optional(),
  projectId: id.optional(),
});
export type DefectFilter = z.infer<typeof DefectFilterSchema>;
