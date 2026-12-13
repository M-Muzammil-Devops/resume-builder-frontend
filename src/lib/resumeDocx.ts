import { exportOrderIds } from "@/lib/readingOrder";
import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  TabStopType,
  TextRun,
} from "docx";
import {
  isLetterPage,
  pageMarginsIn,
  resolveColumns,
  isSingleColumnLayout,
  type ResumeDesign,
  type ResumeDocument,
  type ResumeSection,
} from "@/shared";
import { flattenResumeText } from "@/lib/atsEngine";
import { isPlaceholder, sectionIsEmpty } from "@/lib/placeholders";

/**
 * DOCX export (Word). Same Page Setup and Alignments & Layouts as the canvas/PDF:
 * paper size, left/right + top/bottom margins, header alignment, dates/locations inline
 * or flush right (right tab stop), and the skills layout. One column, real text: ATS friendly.
 */

const TWIP = 1440;
const SIZE = 21; // 10.5pt body
const SMALL = 19;

function plain(value: unknown): string {
  let text = String(value ?? "");
  text = text
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(p|div|li)>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, "&");
  return text.replace(/\s+/g, " ").trim();
}

function real(value: unknown): string {
  const text = plain(value);
  return text && !isPlaceholder(value) && !isPlaceholder(text) ? text : "";
}

type Ctx = {
  font: string;
  contentW: number;
  design: ResumeDesign;
  dateSide: "left" | "right";
  locSide: "left" | "right";
};

function run(text: string, ctx: Ctx, opts: { bold?: boolean; size?: number; italics?: boolean; color?: string } = {}) {
  return new TextRun({ text, font: ctx.font, size: opts.size ?? SIZE, bold: opts.bold, italics: opts.italics, ...(opts.color ? { color: opts.color } : {}) });
}

function para(text: string, ctx: Ctx, opts: { bold?: boolean; size?: number; after?: number; bullet?: boolean } = {}) {
  return new Paragraph({
    spacing: { after: opts.after ?? 40 },
    ...(opts.bullet ? { bullet: { level: 0 } } : {}),
    children: [run(text, ctx, opts)],
  });
}

/** BUG-1840: same colour roles as the PDF: headings and role titles use the ink colour, the company uses the accent. */
function hexOf(value: unknown, fallback: string): string {
  const raw = String(value || "").trim().replace(/^#/, "");
  if (/^[0-9a-f]{6}$/i.test(raw)) return raw.toUpperCase();
  if (/^[0-9a-f]{3}$/i.test(raw)) return raw.split("").map((c) => c + c).join("").toUpperCase();
  return fallback;
}
function accentHex(design: ResumeDesign): string {
  return hexOf(design.accentColor, "333333");
}
function inkHex(design: ResumeDesign): string {
  return hexOf(design.inkColor, "0F172A");
}

function heading(title: string, ctx: Ctx) {
  const ink = inkHex(ctx.design);
  return new Paragraph({
    spacing: { before: 200, after: 80 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: ink, space: 1 } },
    keepNext: true,
    children: [new TextRun({ text: title.toUpperCase(), font: ctx.font, size: 23, bold: true, color: ink })],
  });
}

/** "Company • date" inline, or the date/location flush right on the same line (right tab stop). */
function metaLine(lead: string, date: string, location: string, ctx: Ctx, leadBold = true) {
  const left: string[] = [];
  const right: string[] = [];
  if (date) (ctx.dateSide === "left" ? left : right).push(date);
  if (location) (ctx.locSide === "left" ? left : right).push(location);
  if (!lead && !left.length && !right.length) return null;
  const children: TextRun[] = [];
  if (lead) children.push(run(lead, ctx, { bold: leadBold, color: accentHex(ctx.design) }));
  if (left.length) children.push(run(`${lead ? " • " : ""}${left.join(" • ")}`, ctx, { size: SMALL }));
  if (right.length) {
    children.push(new TextRun({ text: "\t", font: ctx.font, size: SMALL }));
    children.push(run(right.join(" • "), ctx, { size: SMALL }));
  }
  return new Paragraph({
    spacing: { after: 40 },
    keepNext: true,
    tabStops: right.length ? [{ type: TabStopType.RIGHT, position: ctx.contentW }] : [],
    children,
  });
}

function dateText(start?: string, end?: string) {
  return [real(start), real(end)].filter(Boolean).join(" – ");
}

function headerBlock(section: Extract<ResumeSection, { type: "header" }>, ctx: Ctx) {
  const d = ctx.design;
  const align = d.headerAlign || (d.headerStyle === "centered" ? "center" : "left");
  const alignment =
    align === "center" ? AlignmentType.CENTER : align === "right" ? AlignmentType.RIGHT : AlignmentType.LEFT;
  const out: Paragraph[] = [];
  const name = real(section.fullName);
  const title = real(section.title);
  const c = section.contact;
  const contact = [c.phone, c.email, c.linkedinHref || c.linkedin, c.location, c.website || c.extraLinkHref, c.github]
    .map(real)
    .filter(Boolean)
    .join(" | ");
  if (name) out.push(new Paragraph({ alignment, spacing: { after: 40 }, children: [run(name, ctx, { bold: true, size: 36, color: inkHex(ctx.design) })] }));
  if (title) out.push(new Paragraph({ alignment, spacing: { after: 40 }, children: [run(title, ctx, { size: 24, color: accentHex(ctx.design) })] }));
  if (contact) out.push(new Paragraph({ alignment, spacing: { after: 120 }, children: [run(contact, ctx, { size: SMALL })] }));
  return out;
}

function skillsBlock(section: Extract<ResumeSection, { type: "skills" }>, ctx: Ctx): Paragraph[] {
  const arrangement = ctx.design.skillsArrangement;
  const showName = section.settings?.groupName !== false;
  const cats = section.categories
    .map((cat) => ({ name: showName ? real(cat.name) : "", skills: cat.skills.map(real).filter(Boolean) }))
    .filter((cat) => cat.name || cat.skills.length);
  const row = (cat: { name: string; skills: string[] }, bullet: boolean) =>
    new Paragraph({
      spacing: { after: 40 },
      ...(bullet ? { bullet: { level: 0 } } : {}),
      children: [
        ...(cat.name ? [run(`${cat.name}: `, ctx, { bold: true })] : []),
        run(cat.skills.join(", "), ctx),
      ],
    });
  if (arrangement === "columns" && cats.length) {
    // BUG-1825: columns are plain paragraphs with left tab stops (no table), so every ATS reads them in order.
    // BUG-1834: same grouping as the PDF, one column per skill group side by side (more than 3 groups wrap into a new band).
    const groups = cats;
    const perRow = Math.min(3, groups.length);
    const colW = Math.floor(ctx.contentW / perRow);
    const stops = Array.from({ length: perRow - 1 }, (_, i) => ({ type: TabStopType.LEFT, position: colW * (i + 1) }));
    const lines: Paragraph[] = [];
    for (let g = 0; g < groups.length; g += perRow) {
      const band = groups.slice(g, g + perRow);
      const tabRow = (cells: string[], bold: boolean) =>
        new Paragraph({
          spacing: { after: 20 },
          tabStops: stops,
          children: cells.flatMap((cell, k) => [
            ...(k ? [new TextRun({ text: "\t", font: ctx.font, size: SIZE })] : []),
            ...(cell ? [run(cell, ctx, bold ? { bold: true } : {})] : []),
          ]),
        });
      if (band.some((c) => c.name)) lines.push(tabRow(band.map((c) => c.name), true));
      const rows = Math.max(...band.map((c) => c.skills.length));
      for (let r = 0; r < rows; r += 1) lines.push(tabRow(band.map((c) => c.skills[r] || ""), false));
    }
    return lines;
  }
  if (arrangement === "comma" || arrangement === "comma-list") return cats.map((cat) => row(cat, arrangement === "comma-list"));
  // No design-wide choice: follow the section's own style.
  if (section.settings?.skillsLayout === "bullets") {
    return cats.flatMap((cat) => [
      ...(cat.name ? [para(cat.name, ctx, { bold: true, after: 20 })] : []),
      ...cat.skills.map((s) => para(s, ctx, { bullet: true, after: 20 })),
    ]);
  }
  return cats.map((cat) => row(cat, false));
}

/** Any other section: the same lines as the TXT/ATS export, "- " lines as bullets. */
function genericBlock(section: ResumeSection, doc: ResumeDocument, ctx: Ctx) {
  const one: ResumeDocument = {
    ...doc,
    content: { ...doc.content, sections: [section], leftColumnIds: [section.id], rightColumnIds: [] },
  };
  // First line is the section title (drawn by heading()); the dash rule under it may already be stripped.
  const lines = flattenResumeText(one).split("\n").slice(1).filter((line) => !/^-{2,}$/.test(line.trim()));
  return lines
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => (line.startsWith("- ") ? para(line.slice(2), ctx, { bullet: true }) : para(line, ctx)));
}

function sectionBlock(section: ResumeSection, doc: ResumeDocument, ctx: Ctx): Paragraph[] {
  const title = "title" in section && typeof section.title === "string" ? real(section.title) || section.type : section.type;
  const st = (section as { settings?: Record<string, unknown> }).settings || {};
  const out: Paragraph[] = [heading(title, ctx)];
  const showDate = st.datePeriod !== false;
  const showLoc = st.location !== false;
  switch (section.type) {
    case "experience":
      for (const it of section.items) {
        const role = st.title !== false ? real(it.title) : "";
        if (role) out.push(new Paragraph({ keepNext: true, spacing: { after: 20 }, children: [run(role, ctx, { bold: true, size: 22, color: inkHex(ctx.design) })] }));
        const line = metaLine(
          st.subtitle !== false ? real(it.company) : "",
          showDate ? dateText(it.startDate, it.endDate) : "",
          showLoc ? real(it.location) : "",
          ctx
        );
        if (line) out.push(line);
        if (st.link !== false && real(it.link)) out.push(para(real(it.link), ctx, { size: SMALL }));
        if (st.description !== false && real(it.description)) out.push(para(real(it.description), ctx));
        for (const b of it.bullets ?? []) if (real(b)) out.push(para(real(b), ctx, { bullet: true, after: 20 }));
        for (const p of it.projects ?? []) {
          const name = real(p.name);
          const desc = real(p.description);
          if (name || desc) out.push(para([name, desc].filter(Boolean).join(": "), ctx, { bullet: true, after: 20 }));
        }
        out.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
      }
      return out;
    case "education":
      for (const it of section.items) {
        const degree = st.title !== false ? real(it.degree) : "";
        if (degree) out.push(new Paragraph({ keepNext: true, spacing: { after: 20 }, children: [run(degree, ctx, { bold: true, size: 22, color: inkHex(ctx.design) })] }));
        const line = metaLine(
          st.institution !== false ? real(it.school) : "",
          showDate ? dateText(it.startDate, it.endDate) : "",
          showLoc ? real(it.location) : "",
          ctx
        );
        if (line) out.push(line);
        if (st.gpa && real(it.gpa)) out.push(para(`GPA: ${real(it.gpa)}`, ctx));
        for (const b of it.bullets ?? []) if (real(b)) out.push(para(real(b), ctx, { bullet: true, after: 20 }));
        out.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
      }
      return out;
    case "projects":
      for (const it of section.items) {
        const line = metaLine(
          st.title !== false ? real(it.name) : "",
          showDate ? dateText(it.startDate, it.endDate) : "",
          showLoc ? real(it.location) : "",
          ctx
        );
        if (line) out.push(line);
        if (st.description !== false && real(it.description)) out.push(para(real(it.description), ctx));
        const tech = (it.technologies ?? []).map(real).filter(Boolean);
        if (tech.length) out.push(para(tech.join(" · "), ctx, { size: SMALL }));
        if (real(it.link)) out.push(para(real(it.link), ctx, { size: SMALL }));
        out.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
      }
      return out;
    case "skills":
      return [...out, ...skillsBlock(section, ctx)];
    default:
      return [...out, ...genericBlock(section, doc, ctx)];
  }
}

export async function resumeToDocxBlob(doc: ResumeDocument): Promise<Blob> {
  const letter = isLetterPage(doc.design.pageSize);
  const pageW = letter ? 12240 : 11906;
  const pageH = letter ? 15840 : 16838;
  const margins = pageMarginsIn(doc.design);
  const mx = Math.round(margins.x * TWIP);
  const my = Math.round(margins.y * TWIP);
  const stacked = doc.design.entryLayout === "stacked" || doc.design.entryLayout === "date-left";
  const ctx: Ctx = {
    font: doc.design.fontFamily || "Calibri",
    contentW: pageW - 2 * mx,
    design: doc.design,
    dateSide: doc.design.dateAlign || (stacked ? "left" : "right"),
    locSide: doc.design.locationAlign || (stacked ? "left" : "right"),
  };
  const sections = doc.content.sections;
  const byId = new Map(sections.map((s) => [s.id, s]));
  const cols = resolveColumns(doc.content, doc.design.columnLayout);
  const children: Paragraph[] = [];
  const header = sections.find((s) => s.type === "header");
  if (header && header.type === "header") children.push(...headerBlock(header, ctx));
  // BUG-1824: same reading order as the PDF. Two columns read side column first, then the main column.
  const twoCol = !isSingleColumnLayout(doc.layoutKey, doc.design.columnLayout, cols.right.length);
  const order = exportOrderIds(sections, cols, doc.design.columnLayout, twoCol);
  for (const id of order) {
    const section = byId.get(id);
    if (!section || section.type === "header" || sectionIsEmpty(section)) continue;
    children.push(...sectionBlock(section, doc, ctx));
  }
  const file = new Document({
    creator: "CVotter",
    sections: [
      {
        properties: {
          page: {
            size: { width: pageW, height: pageH },
            margin: { top: my, right: mx, bottom: my, left: mx },
          },
        },
        children,
      },
    ],
  });
  return Packer.toBlob(file);
}
