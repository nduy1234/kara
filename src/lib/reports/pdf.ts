import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from "pdf-lib";
import type { ChainCheck, RecordStatus } from "@/lib/domain/journal";
import { DEFECT_STATUS_LABEL } from "@/lib/domain/status";
import { PRIORITY_LABEL } from "@/lib/domain/coordinator";
import {
  CATEGORY_LABEL,
  effectiveOutcome,
  JOURNAL_KIND_LABEL,
  OUTCOME_LABEL,
  type AuditEvent,
  type DefectStatus,
  type Severity,
  type VerificationOutcome,
} from "@/lib/domain/types";
import { DISCLAIMER } from "@/lib/domain/verification";
import type { ProjectRecord } from "@/lib/services/projects";

/* ---------- Text safety ---------- */

const REPLACE: Record<string, string> = {
  "→": "->",
  "←": "<-",
  "≥": ">=",
  "≤": "<=",
  "≈": "~",
  "✓": "v",
  "\u2009": " ",
  "\u202f": " ",
  "\u00a0": " ",
  "\t": " ",
};
const CP1252_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");

/** Standard PDF fonts use WinAnsi encoding; map or replace anything outside it. */
export function pdfSafe(s: string): string {
  let out = "";
  for (const ch of s.normalize("NFC")) {
    const r = REPLACE[ch];
    if (r !== undefined) out += r;
    else {
      const c = ch.codePointAt(0)!;
      out += c === 10 || (c >= 0x20 && c <= 0x7e) || (c >= 0xa1 && c <= 0xff) || CP1252_EXTRA.has(ch) ? ch : "?";
    }
  }
  return out;
}

/* ---------- Layout ---------- */

const PAGE: [number, number] = [612, 792]; // US Letter
const M = 48;
const W = PAGE[0] - M * 2;

const hex = (h: string): RGB =>
  rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const C = {
  ink: hex("#0f172a"),
  body: hex("#1e293b"),
  muted: hex("#64748b"),
  line: hex("#dbe1ea"),
  soft: hex("#f3f6fa"),
  navy: hex("#070b14"),
  volt: hex("#168fff"),
  white: rgb(1, 1, 1),
  amberBg: hex("#fff7e6"),
  amber: hex("#b45309"),
};
const SEVERITY_COLOR: Record<Severity, RGB> = {
  critical: hex("#e11d48"),
  major: hex("#d97706"),
  minor: hex("#6366f1"),
};
const STATUS_COLOR: Record<DefectStatus, RGB> = {
  detected: hex("#64748b"),
  awaiting_review: hex("#6366f1"),
  assigned: hex("#168fff"),
  in_progress: hex("#8b5cf6"),
  repair_submitted: hex("#0891b2"),
  verification_pending: hex("#d97706"),
  visually_verified: hex("#059669"),
  unresolved: hex("#e11d48"),
  requires_human_review: hex("#ea580c"),
  dismissed: hex("#94a3b8"),
};
const OUTCOME_COLOR: Record<VerificationOutcome, RGB> = {
  visually_verified: hex("#059669"),
  unresolved: hex("#e11d48"),
  human_review_required: hex("#ea580c"),
};

interface Fonts {
  r: PDFFont;
  b: PDFFont;
  m: PDFFont;
}

class Writer {
  page!: PDFPage;
  y = 0;
  constructor(
    readonly pdf: PDFDocument,
    readonly f: Fonts,
    readonly running: string,
  ) {}

  addPage(withHeader = true) {
    this.page = this.pdf.addPage(PAGE);
    this.y = PAGE[1] - M;
    if (withHeader) {
      this.page.drawText(pdfSafe(this.running), { x: M, y: PAGE[1] - 30, size: 7.5, font: this.f.r, color: C.muted });
      this.page.drawLine({
        start: { x: M, y: PAGE[1] - 36 },
        end: { x: PAGE[0] - M, y: PAGE[1] - 36 },
        thickness: 0.5,
        color: C.line,
      });
      this.y = PAGE[1] - 54;
    }
  }

  room(h: number) {
    if (this.y - h < M + 18) this.addPage();
  }

  wrap(text: string, font: PDFFont, size: number, width: number): string[] {
    const lines: string[] = [];
    for (const para of pdfSafe(text).split("\n")) {
      let line = "";
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(next, size) <= width) {
          line = next;
          continue;
        }
        if (line) lines.push(line);
        // Hard-break words longer than the line.
        let w = word;
        while (font.widthOfTextAtSize(w, size) > width) {
          let n = w.length - 1;
          while (n > 1 && font.widthOfTextAtSize(w.slice(0, n), size) > width) n--;
          lines.push(w.slice(0, n));
          w = w.slice(n);
        }
        line = w;
      }
      lines.push(line);
    }
    return lines;
  }

  /** Draw wrapped text at a fixed position without page breaks. Returns the y below it. */
  at(
    text: string,
    x: number,
    y: number,
    width: number,
    o: { size?: number; font?: PDFFont; color?: RGB; maxLines?: number } = {},
  ) {
    const size = o.size ?? 9;
    const font = o.font ?? this.f.r;
    let lines = this.wrap(text, font, size, width);
    if (o.maxLines && lines.length > o.maxLines)
      lines = [...lines.slice(0, o.maxLines - 1), `${lines[o.maxLines - 1]!.slice(0, -3)}...`];
    for (const l of lines) {
      this.page.drawText(l, { x, y: y - size, size, font, color: o.color ?? C.body });
      y -= size * 1.38;
    }
    return y;
  }

  height(text: string, width: number, size = 9, font = this.f.r, maxLines?: number) {
    const n = this.wrap(text, font, size, width).length;
    return Math.min(n, maxLines ?? n) * size * 1.38;
  }

  /** Flowing paragraph with page breaks. */
  text(
    text: string,
    o: { size?: number; font?: PDFFont; color?: RGB; after?: number; x?: number; width?: number } = {},
  ) {
    const size = o.size ?? 9.5;
    const font = o.font ?? this.f.r;
    for (const l of this.wrap(text, font, size, o.width ?? W)) {
      this.room(size * 1.4);
      this.page.drawText(l, { x: o.x ?? M, y: this.y - size, size, font, color: o.color ?? C.body });
      this.y -= size * 1.4;
    }
    this.y -= o.after ?? 4;
  }

  heading(text: string, n?: number) {
    this.room(60);
    this.y -= 10;
    const label = n ? `${n}. ${text}` : text;
    this.page.drawText(pdfSafe(label), { x: M, y: this.y - 15, size: 15, font: this.f.b, color: C.ink });
    this.y -= 22;
    this.page.drawRectangle({ x: M, y: this.y, width: 28, height: 2, color: C.volt });
    this.y -= 12;
  }

  sub(text: string) {
    this.room(30);
    this.y -= 4;
    this.page.drawText(pdfSafe(text), { x: M, y: this.y - 11, size: 11, font: this.f.b, color: C.ink });
    this.y -= 18;
  }

  /** Small colored label; returns its width. */
  pill(x: number, yTop: number, label: string, color: RGB, page = this.page) {
    const text = pdfSafe(label);
    const w = this.f.b.widthOfTextAtSize(text, 7) + 10;
    page.drawRectangle({
      x,
      y: yTop - 12,
      width: w,
      height: 12,
      color,
      opacity: 0.12,
      borderColor: color,
      borderWidth: 0.6,
      borderOpacity: 0.6,
    });
    page.drawText(text, { x: x + 5, y: yTop - 9, size: 7, font: this.f.b, color });
    return w;
  }

  image(img: PDFImage | null, x: number, yTop: number, w: number, h: number, caption?: string) {
    this.page.drawRectangle({
      x,
      y: yTop - h,
      width: w,
      height: h,
      color: C.soft,
      borderColor: C.line,
      borderWidth: 0.6,
    });
    if (img) {
      const s = Math.min(w / img.width, h / img.height);
      const dw = img.width * s;
      const dh = img.height * s;
      this.page.drawImage(img, { x: x + (w - dw) / 2, y: yTop - h + (h - dh) / 2, width: dw, height: dh });
    } else {
      this.at("No image available", x + 8, yTop - h / 2 + 5, w - 16, { size: 7.5, color: C.muted });
    }
    if (caption)
      this.page.drawText(pdfSafe(caption), { x, y: yTop - h - 9, size: 6.5, font: this.f.r, color: C.muted });
  }

  divider(after = 10) {
    this.room(after + 2);
    this.page.drawLine({
      start: { x: M, y: this.y },
      end: { x: PAGE[0] - M, y: this.y },
      thickness: 0.5,
      color: C.line,
    });
    this.y -= after;
  }

  box(text: string, o: { title?: string; bg: RGB; border: RGB; color: RGB }) {
    const width = W - 20;
    const h = this.height(text, width, 8.5) + (o.title ? 14 : 0) + 14;
    this.room(h + 6);
    this.page.drawRectangle({
      x: M,
      y: this.y - h,
      width: W,
      height: h,
      color: o.bg,
      borderColor: o.border,
      borderWidth: 0.6,
    });
    let y = this.y - 8;
    if (o.title) {
      this.page.drawText(pdfSafe(o.title), { x: M + 10, y: y - 9, size: 9, font: this.f.b, color: o.color });
      y -= 14;
    }
    this.at(text, M + 10, y, width, { size: 8.5, color: o.color });
    this.y -= h + 8;
  }

  /** Simple table with wrapped cells; repeats the header after page breaks. */
  table(cols: Array<{ label: string; width: number; mono?: boolean }>, rows: string[][], size = 7.5, maxLines = 8) {
    const drawHeader = () => {
      this.room(18);
      this.page.drawRectangle({ x: M, y: this.y - 14, width: W, height: 14, color: C.soft });
      let x = M + 4;
      for (const c of cols) {
        this.page.drawText(pdfSafe(c.label.toUpperCase()), {
          x,
          y: this.y - 10,
          size: 6.5,
          font: this.f.b,
          color: C.muted,
        });
        x += c.width;
      }
      this.y -= 16;
    };
    drawHeader();
    for (const row of rows) {
      const cells = row.map((cell, i) => {
        const lines = this.wrap(cell, cols[i]!.mono ? this.f.m : this.f.r, size, cols[i]!.width - 8);
        return lines.length > maxLines
          ? [...lines.slice(0, maxLines - 1), `${lines[maxLines - 1]!.slice(0, -3)}...`]
          : lines;
      });
      const h = Math.max(...cells.map((c) => c.length)) * size * 1.35 + 5;
      if (this.y - h < M + 18) {
        this.addPage();
        drawHeader();
      }
      let x = M + 4;
      cells.forEach((lines, i) => {
        let y = this.y - size;
        for (const l of lines) {
          this.page.drawText(l, { x, y, size, font: cols[i]!.mono ? this.f.m : this.f.r, color: C.body });
          y -= size * 1.35;
        }
        x += cols[i]!.width;
      });
      this.y -= h;
      this.page.drawLine({
        start: { x: M, y: this.y + 1 },
        end: { x: PAGE[0] - M, y: this.y + 1 },
        thickness: 0.4,
        color: C.line,
      });
    }
    this.y -= 6;
  }
}

/* ---------- Report ---------- */

export interface ReportInput {
  record: ProjectRecord;
  scope: "project" | "inspection";
  reportId: string;
  generatedAt: string;
  journal: AuditEvent[];
  integrity: ChainCheck;
  threshold: number;
  /** Loads image bytes (JPEG) for an evidence file name, or null. */
  loadImage: (fileName: string) => Promise<Uint8Array | null>;
}

const fmt = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone: "UTC",
      }) + " UTC"
    : "-";
const fmtDay = (d: string | null | undefined) =>
  d
    ? new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      })
    : "-";
const ts = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const pct = (n: number) => `${Math.round(n * 100)}%`;
const short = (h: string) => h.slice(0, 12);

export async function renderReport(input: ReportInput): Promise<{ bytes: Uint8Array; pages: number }> {
  const { record: r, scope } = input;
  const pdf = await PDFDocument.create();
  const title =
    scope === "project"
      ? `${r.project.name}: inspection record`
      : `${r.inspections[0]?.title ?? "Inspection"}: inspection report`;
  pdf.setTitle(pdfSafe(title));
  pdf.setAuthor("PhantomInspect");
  pdf.setSubject(pdfSafe(`Report ${input.reportId}`));
  pdf.setCreator("PhantomInspect");
  pdf.setProducer("PhantomInspect (pdf-lib)");
  pdf.setCreationDate(new Date(input.generatedAt));
  pdf.setKeywords(["inspection", "punch list", "repair verification", input.reportId]);
  const f: Fonts = {
    r: await pdf.embedFont(StandardFonts.Helvetica),
    b: await pdf.embedFont(StandardFonts.HelveticaBold),
    m: await pdf.embedFont(StandardFonts.Courier),
  };
  const images = new Map<string, PDFImage | null>();
  const img = async (name: string | null | undefined) => {
    if (!name) return null;
    if (!images.has(name)) {
      const bytes = await input.loadImage(name);
      images.set(name, bytes ? await pdf.embedJpg(bytes).catch(() => null) : null);
    }
    return images.get(name) ?? null;
  };

  const w = new Writer(pdf, f, `PhantomInspect  |  ${r.project.name}  |  ${input.reportId}`);

  /* Cover */
  w.addPage(false);
  const band = 210;
  w.page.drawRectangle({ x: 0, y: PAGE[1] - band, width: PAGE[0], height: band, color: C.navy });
  w.page.drawRectangle({ x: 0, y: PAGE[1] - band, width: PAGE[0], height: 3, color: C.volt });
  w.page.drawText("PHANTOMINSPECT", { x: M, y: PAGE[1] - 52, size: 9, font: f.b, color: hex("#7cc6ff") });
  w.page.drawText(scope === "project" ? "Project inspection record" : "Inspection report", {
    x: M,
    y: PAGE[1] - 84,
    size: 24,
    font: f.b,
    color: C.white,
  });
  w.at(
    scope === "project" ? r.project.name : `${r.inspections[0]?.title ?? ""} - ${r.project.name}`,
    M,
    PAGE[1] - 98,
    W,
    { size: 14, font: f.b, color: C.white, maxLines: 2 },
  );
  w.page.drawText(pdfSafe(r.project.address), { x: M, y: PAGE[1] - 150, size: 10, font: f.r, color: hex("#b8c4d6") });
  w.page.drawText(pdfSafe(`Report ${input.reportId}   |   Generated ${fmt(input.generatedAt)}`), {
    x: M,
    y: PAGE[1] - 182,
    size: 8.5,
    font: f.r,
    color: hex("#b8c4d6"),
  });
  w.y = PAGE[1] - band - 24;

  const st = r.record;
  const stColor = st.state === "closed" ? hex("#059669") : st.state === "open" ? hex("#d97706") : C.muted;
  w.page.drawText("FINAL INSPECTION STATUS", { x: M, y: w.y - 8, size: 7.5, font: f.b, color: C.muted });
  w.page.drawText(pdfSafe(st.label), { x: M, y: w.y - 28, size: 16, font: f.b, color: stColor });
  w.y -= 46;

  const kpis: Array<[string, string]> = [
    ["Inspections", String(r.inspections.length)],
    ["Repair tasks", String(st.total)],
    ["Outstanding", String(st.outstanding)],
    ["Visually verified", String(st.verified)],
    ["Unresolved", String(st.unresolved)],
    ["Verifications", String(r.verificationCount)],
  ];
  const kw = (W - 5 * 8) / 6;
  kpis.forEach(([label, value], i) => {
    const x = M + i * (kw + 8);
    w.page.drawRectangle({
      x,
      y: w.y - 52,
      width: kw,
      height: 52,
      color: C.soft,
      borderColor: C.line,
      borderWidth: 0.6,
    });
    w.page.drawText(pdfSafe(value), { x: x + 8, y: w.y - 28, size: 18, font: f.b, color: C.ink });
    w.page.drawText(pdfSafe(label), { x: x + 8, y: w.y - 44, size: 7, font: f.r, color: C.muted });
  });
  w.y -= 66;

  // Repair progress bar.
  const order: DefectStatus[] = [
    "awaiting_review",
    "requires_human_review",
    "assigned",
    "in_progress",
    "unresolved",
    "repair_submitted",
    "verification_pending",
    "visually_verified",
    "dismissed",
  ];
  const counts = order.map(
    (s) =>
      [
        s,
        r.tasks.filter((t) => t.status === s || (s === "awaiting_review" && t.status === "detected")).length,
      ] as const,
  );
  const total = Math.max(1, r.tasks.length);
  let bx = M;
  for (const [s, n] of counts) {
    if (!n) continue;
    const bw = (n / total) * W;
    w.page.drawRectangle({ x: bx, y: w.y - 8, width: bw, height: 8, color: STATUS_COLOR[s] });
    bx += bw;
  }
  if (r.tasks.length === 0) w.page.drawRectangle({ x: M, y: w.y - 8, width: W, height: 8, color: C.soft });
  w.y -= 16;
  let lx = M;
  for (const [s, n] of counts) {
    if (!n) continue;
    const label = `${DEFECT_STATUS_LABEL[s]} ${n}`;
    const lw = f.r.widthOfTextAtSize(pdfSafe(label), 7) + 16;
    if (lx + lw > PAGE[0] - M) {
      lx = M;
      w.y -= 11;
    }
    w.page.drawRectangle({ x: lx, y: w.y - 7, width: 6, height: 6, color: STATUS_COLOR[s] });
    w.page.drawText(pdfSafe(label), { x: lx + 9, y: w.y - 7, size: 7, font: f.r, color: C.body });
    lx += lw;
  }
  w.y -= 22;

  if (r.demo || r.sample) {
    w.box(
      r.sample
        ? "This report includes sample data loaded for demonstration. Sample findings, images, and verification results are illustrations and were not produced by AI analysis."
        : "Some findings or verification results in this report were produced in Demo mode. Demo mode attaches simulated sample results to real uploaded frames and does not analyze images.",
      { title: r.sample ? "Sample data" : "Demo mode results", bg: C.amberBg, border: hex("#f5c77a"), color: C.amber },
    );
  }
  w.box(DISCLAIMER, { title: "Scope of this report", bg: C.soft, border: C.line, color: C.body });
  w.box(
    input.integrity.ok
      ? `Journal verified: ${input.integrity.count} hash-chained events, head hash ${short(input.integrity.headHash)}. This report lists ${input.journal.length} events for its scope. The SHA-256 of this PDF is recorded in the journal when it is generated.`
      : `Journal integrity check FAILED at event #${input.integrity.brokenAt}: ${input.integrity.reason} Treat this report's history as unverified.`,
    { title: "Traceability", bg: C.soft, border: C.line, color: input.integrity.ok ? C.body : hex("#be123c") },
  );

  /* 1. Project information */
  let n = 1;
  w.addPage();
  w.heading("Project information", n++);
  const contractors = r.contractors.map((c) => `${c.company} (${c.trade})`).join(", ") || "None assigned";
  w.table(
    [
      { label: "Field", width: 140 },
      { label: "Value", width: W - 140 },
    ],
    [
      ["Project", r.project.name],
      ["Address", r.project.address],
      ["Project ID", r.project.id],
      [
        "Report scope",
        scope === "project" ? "All inspections in the project" : `Inspection ${r.inspections[0]?.id ?? ""}`,
      ],
      ["Inspections", String(r.inspections.length)],
      ["Contractors involved", contractors],
      ["Final status", st.label],
    ],
    8,
  );

  /* 2. Inspection summary */
  w.heading("Inspection summary", n++);
  if (r.inspections.length === 0) w.text("No inspections have been recorded for this project.", { color: C.muted });
  for (const i of r.inspections) {
    w.sub(i.title);
    const provider =
      i.provider === "demo"
        ? i.isSample
          ? "Sample data (not AI analysis)"
          : "Demo mode (simulated, not AI analysis)"
        : i.provider
          ? `${i.provider} / ${i.model}`
          : "Not analyzed";
    w.table(
      [
        { label: "Field", width: 140 },
        { label: "Value", width: W - 140 },
      ],
      [
        ["Uploaded", `${fmt(i.createdAt)} by ${i.inspector}`],
        ["Location", i.location || "-"],
        [
          "Video",
          i.video
            ? `${(i.video.sizeBytes / 1048576).toFixed(1)} MB${i.video.durationSec ? `, ${ts(i.video.durationSec)}` : ""}${i.video.sha256 ? `, SHA-256 ${i.video.sha256}` : ""}`
            : "No footage",
        ],
        ["Frames analyzed", String(i.frames.length)],
        [
          "Analysis",
          `${provider}${i.analyzedAt ? `, ${fmt(i.analyzedAt)}` : ""}${i.analyses.length > 1 ? ` (${i.analyses.length} runs; earlier runs kept in the journal)` : ""}`,
        ],
        ["Repair tasks", String(i.taskCount)],
        ["Final status", i.record.label],
      ],
      8,
    );
    if (i.summary) w.text(i.summary, { size: 9, color: C.body, after: 8 });
  }

  /* 3. Detected defects */
  w.heading("Detected defects and repairs", n++);
  if (r.tasks.length === 0) w.text("No defects were detected.", { color: C.muted });
  let k = 0;
  for (const t of r.tasks) {
    k++;
    const imgW = 196;
    const imgH = 110;
    const tx = M + imgW + 14;
    const tw = W - imgW - 14;
    const facts: Array<[string, string]> = [
      ["Category", CATEGORY_LABEL[t.category]],
      ["Location", t.location || "-"],
      ["Evidence", `Video ${ts(t.timestampSec)}, detected ${fmt(t.detectedAt)}`],
      ["Confidence", pct(t.confidence) + (t.confidence < input.threshold ? " (below threshold)" : "")],
      ["Suggested trade", t.suggestedTrade + (t.suggestedContractor ? ` (${t.suggestedContractor.company})` : "")],
      ["Assigned to", t.contractor ? `${t.contractor.name}, ${t.contractor.company}` : "Not assigned"],
      ["Due", t.dueDate ? `${fmtDay(t.dueDate)}${t.overdueDays ? ` (${t.overdueDays} days overdue)` : ""}` : "-"],
    ];
    const recH = w.height(`Recommended repair: ${t.recommendation || "-"}`, tw, 8.5, f.r, 6);
    const bodyH = Math.max(imgH + 14, facts.length * 11.5 + 3 + recH);
    w.room(38 + bodyH + 6);
    const top = w.y;
    w.page.drawText(pdfSafe(`${k}. ${t.title}`), { x: M, y: top - 12, size: 11.5, font: f.b, color: C.ink });
    let px = M;
    px += w.pill(px, top - 18, t.severity.toUpperCase(), SEVERITY_COLOR[t.severity]) + 4;
    px += w.pill(px, top - 18, PRIORITY_LABEL[t.priority], C.volt) + 4;
    px += w.pill(px, top - 18, DEFECT_STATUS_LABEL[t.status], STATUS_COLOR[t.status]) + 4;
    if (t.overdueDays) w.pill(px, top - 18, "OVERDUE", SEVERITY_COLOR.critical);
    const bodyTop = top - 38;
    w.image(
      await img(t.evidenceImage),
      M,
      bodyTop,
      imgW,
      imgH,
      t.evidenceImage?.startsWith("samples/")
        ? "Original evidence (sample illustration)"
        : `Original evidence, video ${ts(t.timestampSec)}`,
    );
    let fy = bodyTop;
    for (const [label, value] of facts) {
      w.page.drawText(pdfSafe(label), { x: tx, y: fy - 8, size: 7.5, font: f.b, color: C.muted });
      fy = w.at(value, tx + 78, fy, tw - 78, { size: 8, maxLines: 1 });
      fy -= 0.5;
    }
    fy -= 3;
    w.at(`Recommended repair: ${t.recommendation || "-"}`, tx, fy, tw, { size: 8.5, maxLines: 6 });
    w.y = top - 38 - bodyH - 6;

    // Verification history, oldest first. Every attempt is listed; none are overwritten.
    if (t.verifications.length) {
      const latest = t.verifications.at(-1)!;
      const textH = 16 + 3 * 10.4 + (latest.remainingDamage.length ? 2 * 10.4 : 0) + latest.decisions.length * 2 * 10.4;
      w.room(16 + Math.max(68 + 14, textH) + 8);
      w.page.drawText(
        pdfSafe(`Repair verification: ${t.verifications.length} attempt${t.verifications.length === 1 ? "" : "s"}`),
        { x: M, y: w.y - 9, size: 9, font: f.b, color: C.ink },
      );
      w.y -= 16;
      const vTop = w.y;
      const vW = 120;
      const vH = 68;
      w.image(await img(latest.before?.fileName ?? t.evidenceImage), M, vTop, vW, vH, "Original");
      const best = latest.frames[Math.min(latest.bestAfterIndex, latest.frames.length - 1)];
      w.image(await img(best?.fileName), M + vW + 8, vTop, vW, vH, `Follow-up (${fmtDay(latest.createdAt)})`);
      const ox = M + vW * 2 + 22;
      const ow = W - (vW * 2 + 22);
      const eff = effectiveOutcome(latest);
      let oy = vTop;
      w.pill(ox, oy, OUTCOME_LABEL[eff].toUpperCase(), OUTCOME_COLOR[eff]);
      oy -= 16;
      oy = w.at(
        `${latest.provider === "demo" ? "Demo mode (simulated)" : `${latest.provider} / ${latest.model}`}: ${OUTCOME_LABEL[latest.outcome]} at ${pct(latest.confidence)}. ${latest.outcomeReasons.join(" ")}`,
        ox,
        oy,
        ow,
        { size: 7.5, maxLines: 3 },
      );
      if (latest.remainingDamage.length)
        oy = w.at(`Remaining damage: ${latest.remainingDamage.join("; ")}`, ox, oy, ow, {
          size: 7.5,
          color: SEVERITY_COLOR.critical,
          maxLines: 2,
        });
      for (const d of latest.decisions)
        oy = w.at(
          `${d.kind === "approval" ? "Approved" : "Overridden"} by ${d.actor}, ${fmt(d.at)}: ${OUTCOME_LABEL[d.outcome]}. ${d.reason}`,
          ox,
          oy,
          ow,
          { size: 7.5, color: hex("#6d28d9"), maxLines: 2 },
        );
      w.y = Math.min(vTop - vH - 14, oy) - 4;
      if (t.verifications.length > 1) {
        w.table(
          [
            { label: "#", width: 24 },
            { label: "Date", width: 120 },
            { label: "Result", width: 120 },
            { label: "Confidence", width: 64 },
            { label: "Human decision", width: W - 328 },
          ],
          t.verifications.map((v, i) => [
            String(i + 1),
            fmt(v.createdAt),
            OUTCOME_LABEL[v.outcome],
            pct(v.confidence),
            v.decisions.map((d) => `${OUTCOME_LABEL[d.outcome]} (${d.reason})`).join("; ") || "-",
          ]),
          7,
        );
      }
    }
    w.divider(12);
  }

  /* 4. Outstanding issues */
  w.heading("Outstanding issues", n++);
  if (r.outstanding.length === 0) {
    w.text("No outstanding issues. Every repair task is visually verified or dismissed.", { color: hex("#047857") });
  } else {
    w.table(
      [
        { label: "Task", width: 150 },
        { label: "Severity / priority", width: 76 },
        { label: "Status", width: 78 },
        { label: "Contractor", width: 84 },
        { label: "Due", width: 58 },
        { label: "Next action", width: W - 446 },
      ],
      r.outstanding.map((t) => [
        t.title,
        `${t.severity}, P${t.priority}`,
        DEFECT_STATUS_LABEL[t.status],
        t.contractor?.company ?? "Unassigned",
        t.dueDate ? `${fmtDay(t.dueDate)}${t.overdueDays ? ` (${t.overdueDays}d late)` : ""}` : "-",
        t.nextAction,
      ]),
    );
  }

  /* 5. Journal */
  w.heading("Inspection journal", n++);
  w.text(
    `Chronological record for this ${scope}. Each event is hash-chained to the one before it; the last 12 characters of each hash are shown. Verify the full chain with scripts/verify-journal.mjs or the journal page.`,
    { size: 8.5, color: C.muted, after: 6 },
  );
  const MAX = 400;
  const events = input.journal.length > MAX ? input.journal.slice(-MAX) : input.journal;
  if (input.journal.length > MAX)
    w.text(`Showing the latest ${MAX} of ${input.journal.length} events.`, { size: 8, color: C.muted });
  w.table(
    [
      { label: "#", width: 26, mono: true },
      { label: "Time (UTC)", width: 78 },
      { label: "Category / actor", width: 92 },
      { label: "Event", width: W - 266 },
      { label: "Hash", width: 70, mono: true },
    ],
    events.map((e) => [
      String(e.seq),
      fmt(e.at).replace(" UTC", ""),
      `${JOURNAL_KIND_LABEL[e.kind]}\n${e.actor}`,
      e.message,
      short(e.hash),
    ]),
    6.8,
    14,
  );

  /* Footers */
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    p.drawText(pdfSafe(`${input.reportId}  |  Visual record only. Not a code, safety, or inspection certification.`), {
      x: M,
      y: 26,
      size: 6.5,
      font: f.r,
      color: C.muted,
    });
    const label = `Page ${i + 1} of ${pages.length}`;
    p.drawText(label, { x: PAGE[0] - M - f.r.widthOfTextAtSize(label, 7), y: 26, size: 7, font: f.r, color: C.muted });
  });

  return { bytes: await pdf.save(), pages: pages.length };
}
