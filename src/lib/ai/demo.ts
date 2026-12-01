import "server-only";
import type { AnalysisResult, Finding, VerificationResult } from "@/lib/domain/schemas";
import type { DefectCategory, Severity } from "@/lib/domain/types";
import type { AIProvider, AnalyzeInput, VerifyInput } from "./provider";

/**
 * Demo mode. Does NOT look at image content and calls no external service.
 * It attaches realistic, seeded sample findings to real frames from the uploaded video
 * so the workflow can be demonstrated without AI credentials. Every result it produces is
 * labeled as simulated in the UI, the summary, and the audit journal.
 */

interface CatalogItem {
  title: string;
  description: string;
  category: DefectCategory;
  severity: Severity;
  area: string;
  recommendation: string;
}

const CATALOG: CatalogItem[] = [
  { title: "Diagonal crack at window corner", description: "Crack runs diagonally from the window head corner through the drywall, typical of framing movement or missing corner reinforcement.", category: "wall_crack", severity: "major", area: "wall beside window", recommendation: "Check framing at the opening, then cut out, re-tape with mesh, finish, and repaint." },
  { title: "Hairline crack at drywall tape joint", description: "Vertical hairline crack along a tape joint beside the door frame.", category: "wall_crack", severity: "minor", area: "wall beside door frame", recommendation: "Re-tape, apply compound, sand, prime, and repaint the joint." },
  { title: "Moisture stain on ceiling", description: "Brown ring-shaped staining on the ceiling consistent with a leak from above.", category: "water_damage", severity: "major", area: "ceiling near bathroom", recommendation: "Find and repair the leak source, let the area dry, then replace and refinish the damaged board." },
  { title: "Water damage at base of wall", description: "Discoloration and bubbling paint at the bottom of the wall suggest wicking moisture.", category: "water_damage", severity: "major", area: "base of exterior wall", recommendation: "Locate the moisture source, verify the wall is dry with a meter, then cut out and replace damaged material." },
  { title: "Exposed conductors in open junction box", description: "Junction box has no cover and the conductors are visible and reachable.", category: "exposed_wiring", severity: "critical", area: "ceiling junction box", recommendation: "De-energize the circuit, terminate conductors correctly, and install a blank cover." },
  { title: "Receptacle missing cover plate", description: "Installed receptacle has no cover plate, leaving terminals exposed.", category: "exposed_wiring", severity: "major", area: "kitchen backsplash", recommendation: "Install a cover plate matching the specified device finish." },
  { title: "Missing guardrail at floor opening", description: "Floor-edge opening has no guardrail or secured cover.", category: "missing_materials", severity: "critical", area: "stair landing", recommendation: "Install a compliant guardrail system or secured cover immediately." },
  { title: "Missing insulation in stud bay", description: "One stud bay has no insulation while adjacent bays are filled.", category: "missing_materials", severity: "major", area: "exterior wall stud bay", recommendation: "Install insulation to the specified R-value before the wall is closed." },
  { title: "Unsealed penetration in rated wall", description: "Pipe or conduit passes through the wall with no visible firestop sealant around the opening.", category: "installation_issue", severity: "critical", area: "corridor wall above ceiling line", recommendation: "Install a listed firestop system matching the wall rating and label it." },
  { title: "Unsupported ductwork run", description: "Duct section sags between hangers, exceeding hanger spacing.", category: "installation_issue", severity: "major", area: "corridor ceiling plenum", recommendation: "Add hangers per SMACNA spacing and re-level the duct run." },
  { title: "Gouged door frame", description: "Door frame has a deep gouge and chipped paint at the strike side.", category: "damaged_surface", severity: "minor", area: "unit entry door", recommendation: "Fill, sand, prime, and repaint the frame, or replace the damaged casing." },
  { title: "Chipped floor tile", description: "Corner of a floor tile is chipped, exposing the tile body.", category: "damaged_surface", severity: "minor", area: "bathroom floor", recommendation: "Remove and replace the damaged tile, matching grout color." },
  { title: "Unpainted patch on finished wall", description: "Sanded compound patch was left unprimed and unpainted.", category: "incomplete_finishing", severity: "minor", area: "living room wall", recommendation: "Prime the patch and apply finish coats to match the wall." },
  { title: "Paint overspray on window frame", description: "Wall paint overspray on the window frame and glazing gasket.", category: "incomplete_finishing", severity: "minor", area: "living room window", recommendation: "Clean overspray with a manufacturer-approved solvent." },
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
  readonly model = "demo-v2";
  readonly isRealAI = false;

  async analyzeInspection({ frames, location, title }: AnalyzeInput): Promise<AnalysisResult> {
    await sleep(1200);
    // Seed from the frame timestamps and the first frame's bytes so the same upload gives the same result.
    const seedText = title + frames.map((f) => f.timestampSec).join(",") + (frames[0]?.data.subarray(0, 64).toString("hex") ?? "");
    const rand = rng(hash(seedText));
    const count = Math.min(frames.length, 3 + Math.floor(rand() * 4)); // 3–6 findings, at most one per frame
    // Spread findings across distinct frames.
    const step = frames.length / count;
    const pool = [...CATALOG];
    const findings: Finding[] = [];
    for (let i = 0; i < count && pool.length; i++) {
      const item = pool.splice(Math.floor(rand() * pool.length), 1)[0]!;
      const frameIndex = Math.min(frames.length - 1, Math.floor(step * i + rand() * step));
      findings.push({
        title: item.title,
        description: item.description,
        category: item.category,
        severity: item.severity,
        location: location ? `${location}, ${item.area}` : item.area,
        frameIndex,
        confidence: Math.round((0.55 + rand() * 0.43) * 100) / 100,
        recommendation: item.recommendation,
      });
    }
    return {
      summary: `Demo mode: these ${findings.length} findings are simulated sample results attached to ${frames.length} real frames from your video. No AI analysis was performed. Configure GEMINI_API_KEY or OPENAI_API_KEY for real inspection.`,
      findings,
    };
  }

  /**
   * Predictable demo outcomes [repair-verification 6]. Demo mode never looks at the images:
   * 1. Fewer than 2 follow-up images → inconclusive (insufficient evidence).
   * 2. Major severity, first attempt → not fixed.
   * 3. Otherwise → verified (safety-critical repairs are then routed to human approval).
   */
  async verifyRepair({ defect, afterCount, attempt, sample }: VerifyInput): Promise<VerificationResult> {
    await sleep(900);
    const note = "Demo mode (simulated, not AI analysis):";
    const limitations = ["Demo mode did not look at the images. This result follows fixed demonstration rules."];
    const lastIndex = Math.max(0, afterCount - 1);
    if (afterCount < 2 && !sample) {
      return {
        verdict: "inconclusive",
        confidence: 0.4,
        reasoning: `${note} only ${afterCount} follow-up image was provided, so the demo rule treats the evidence as insufficient.`,
        sameLocation: "unclear",
        evidenceQuality: "poor",
        bestAfterFrameIndex: 0,
        observations: [{ afterFrameIndex: 0, finding: "Sample observation: the repaired area is not clearly framed.", kind: "unclear" }],
        remainingDamage: [],
        limitations,
      };
    }
    if (defect.severity === "major" && attempt === 1) {
      return {
        verdict: "not_fixed",
        confidence: 0.82,
        reasoning: `${note} on the first follow-up for a major defect, the demo rule reports that "${defect.title}" is still visible.`,
        sameLocation: "yes",
        evidenceQuality: "good",
        bestAfterFrameIndex: Math.min(1, lastIndex),
        observations: [
          { afterFrameIndex: 0, finding: "Sample observation: part of the area has been worked on.", kind: "resolved" },
          { afterFrameIndex: Math.min(1, lastIndex), finding: `Sample observation: the ${defect.title.toLowerCase()} condition is still visible.`, kind: "remaining_damage" },
        ],
        remainingDamage: [`${defect.title} (sample)`],
        limitations,
      };
    }
    return {
      verdict: "verified",
      confidence: 0.9,
      reasoning: `${note} the demo rule reports that the "${defect.title}" condition no longer appears in the follow-up.`,
      sameLocation: "yes",
      evidenceQuality: "good",
      bestAfterFrameIndex: lastIndex,
      observations: [{ afterFrameIndex: lastIndex, finding: "Sample observation: the original defect is no longer visible.", kind: "resolved" }],
      remainingDamage: [],
      limitations,
    };
  }
}
