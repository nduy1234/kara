import "server-only";
import type { AnalysisResult, Finding, VerificationResult } from "@/lib/domain/schemas";
import type { AIProvider, AnalyzeInput, VerifyInput } from "./provider";

/**
 * Deterministic demo provider. Produces realistic findings without calling an external API,
 * so the full workflow can be demonstrated offline. Results are labeled "Demo AI" in the UI.
 */

type CatalogItem = Omit<Finding, "timestampSec" | "confidence" | "location"> & { area: string };

const CATALOG: CatalogItem[] = [
  { title: "Unsealed penetration in rated wall", description: "Pipe or conduit penetration through a rated wall has no visible firestop sealant around the opening.", category: "fire_safety", severity: "critical", recommendation: "Install a listed firestop system matching the wall rating and apply a label.", area: "corridor wall above ceiling line" },
  { title: "Missing receptacle cover plate", description: "Installed receptacle has no cover plate, exposing terminals.", category: "electrical", severity: "major", recommendation: "Install a cover plate matching the specified device finish.", area: "kitchen backsplash" },
  { title: "Drywall crack at tape joint", description: "Visible crack along a tape joint, likely from joint compound shrinkage or framing movement.", category: "finishes", severity: "minor", recommendation: "Re-tape, apply compound, sand, prime, and repaint the joint.", area: "wall beside door frame" },
  { title: "Water staining on ceiling", description: "Discoloration on the ceiling consistent with a leak from above.", category: "plumbing", severity: "major", recommendation: "Locate and repair the leak source, then replace and refinish the damaged board.", area: "ceiling near bathroom" },
  { title: "Damaged door frame", description: "Door frame has a gouge and chipped paint at the strike side.", category: "finishes", severity: "minor", recommendation: "Fill, sand, and repaint the frame, or replace the damaged casing.", area: "unit entry door" },
  { title: "Exposed wiring in open junction box", description: "Junction box without a blank cover, leaving conductors exposed.", category: "electrical", severity: "critical", recommendation: "De-energize, terminate conductors properly, and install a blank cover.", area: "ceiling junction box" },
  { title: "Tile lippage exceeding tolerance", description: "Adjacent floor tiles are set at uneven heights, creating a trip edge.", category: "finishes", severity: "minor", recommendation: "Remove and reset affected tiles within the specified lippage tolerance.", area: "bathroom floor" },
  { title: "Missing guardrail at opening", description: "Floor-edge opening lacks a guardrail or cover.", category: "safety", severity: "critical", recommendation: "Install a compliant guardrail system or secured cover immediately.", area: "stair landing" },
  { title: "Paint overspray on window frame", description: "Wall paint overspray on the window frame and glazing gasket.", category: "finishes", severity: "minor", recommendation: "Clean overspray with a manufacturer-approved solvent.", area: "living room window" },
  { title: "Unsupported ductwork run", description: "Duct section sags between hangers, exceeding hanger spacing.", category: "mechanical", severity: "major", recommendation: "Add hangers per SMACNA spacing and re-level the duct run.", area: "corridor ceiling plenum" },
  { title: "Gap at window perimeter sealant", description: "Sealant joint at the window perimeter is discontinuous, allowing air and water intrusion.", category: "envelope", severity: "major", recommendation: "Remove failed sealant, prepare the joint, install backer rod, and re-seal.", area: "exterior wall window" },
];

function hash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Small seeded PRNG (mulberry32). */
function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class DemoProvider implements AIProvider {
  readonly name = "demo" as const;
  readonly model = "demo-v1";

  async analyzeInspection({ video, location }: AnalyzeInput): Promise<AnalysisResult> {
    await sleep(1200);
    const rand = rng(hash(video.fileName));
    const duration = video.durationSec && video.durationSec > 0 ? video.durationSec : 120;
    const count = 3 + Math.floor(rand() * 4); // 3–6 findings
    const pool = [...CATALOG];
    const findings: Finding[] = [];
    for (let i = 0; i < count && pool.length; i++) {
      const item = pool.splice(Math.floor(rand() * pool.length), 1)[0]!;
      const slot = duration / (count + 1);
      const { area, ...rest } = item;
      findings.push({
        ...rest,
        location: location ? `${location}, ${area}` : area,
        timestampSec: Math.round(slot * (i + 1) + (rand() - 0.5) * slot * 0.5),
        confidence: Math.round((0.55 + rand() * 0.43) * 100) / 100,
      });
    }
    return {
      summary: `Demo AI reviewed ${Math.round(duration)} seconds of footage and flagged ${findings.length} visible items. Connect a Gemini API key in Settings for real analysis.`,
      findings,
    };
  }

  async verifyRepair({ video, defect }: VerifyInput): Promise<VerificationResult> {
    await sleep(900);
    const r = rng(hash(video.fileName + defect.id))();
    if (r < 0.7) {
      return { verdict: "verified", confidence: Math.round((0.8 + r * 0.2) * 100) / 100, reasoning: `Demo AI: the follow-up footage shows the ${defect.location || "reported area"} with the "${defect.title}" condition corrected.` };
    }
    if (r < 0.88) {
      return { verdict: "not_fixed", confidence: 0.78, reasoning: `Demo AI: the "${defect.title}" condition is still visible in the follow-up footage.` };
    }
    return { verdict: "inconclusive", confidence: 0.45, reasoning: "Demo AI: the reported location is not clearly visible in the follow-up footage." };
  }
}
