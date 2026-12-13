/**
 * Plan A · Presets Studio: six one-tap looks on top of the template's own design, the "Edited" check, and the
 * per-section / reset-all helpers. Pure functions; the Design panel calls updateDesign / commitDocument with them.
 * Looks only change design values (and, for "Skills first", the section order). Resume text never changes.
 */
import {
  DEFAULT_DESIGN,
  TEMPLATES,
  isLetterPage,
  isSingleColumnLayout,
  pageMarginsIn,
  resolveColumns,
  type LookId,
  type ResumeDesign,
  type ResumeDocument,
  type TemplateMeta,
} from "@/shared";
import { templateDesignFor } from "@/store/editorStore";

export type Look = { id: LookId; name: string; note: string; patch: Partial<ResumeDesign> };

export const LOOKS: Look[] = [
  { id: "classic", name: "Classic", note: "Centered header", patch: { headerAlign: "center" } },
  {
    id: "compact",
    name: "Compact",
    note: "Fits one page",
    patch: { fontSize: 1, lineHeight: 0, sectionSpacing: 0, marginXIn: 0.5, marginYIn: 0.5, density: "compact" },
  },
  { id: "modern", name: "Modern", note: "Skills in columns", patch: { headerAlign: "left", skillsArrangement: "columns" } },
  {
    id: "spacious",
    name: "Spacious",
    note: "Extra white space",
    patch: { fontSize: 3, lineHeight: 3, sectionSpacing: 5, marginXIn: 1, marginYIn: 1, density: "comfortable" },
  },
  {
    id: "ats",
    name: "ATS plain",
    note: "Simplest, for robots",
    patch: {
      columnLayout: "single",
      headerStyle: "default",
      headerAlign: "left",
      background: "white",
      sectionHeadingStyle: "underline",
      skillsArrangement: "comma",
      entryLayout: "side-meta",
    },
  },
  { id: "skills-first", name: "Skills first", note: "Skills at the top", patch: {} },
];

/** Design values a look owns: switching looks resets these to the template's value before the look's own patch. */
const LOOK_KEYS = [
  "fontSize",
  "lineHeight",
  "sectionSpacing",
  "marginXIn",
  "marginYIn",
  "density",
  "headerAlign",
  "skillsArrangement",
  "columnLayout",
  "headerStyle",
  "sectionHeadingStyle",
  "entryLayout",
  "background",
] as const satisfies readonly (keyof ResumeDesign)[];

export type DesignSectionId = "looks" | "template" | "font" | "page" | "align";

/** Which accordion section owns each design value (for per-section Reset and the "Edited" summary). */
export const SECTION_KEYS: Record<Exclude<DesignSectionId, "looks">, readonly (keyof ResumeDesign)[]> = {
  template: ["accentColor", "inkColor", "background"],
  font: ["fontFamily", "fontSize", "lineHeight", "sectionSpacing", "density"],
  page: ["marginXIn", "marginYIn", "showBranding"],
  align: ["headerAlign", "dateAlign", "locationAlign", "skillsArrangement", "columnLayout", "entryLayout", "headerStyle", "sectionHeadingStyle"],
};

export const SECTION_LABEL: Record<DesignSectionId, string> = {
  looks: "Look",
  template: "Colour",
  font: "Font & spacing",
  page: "Margins",
  align: "Alignments",
};

export function lookById(id: string | undefined): Look | undefined {
  return LOOKS.find((l) => l.id === id);
}

function currentMeta(doc: ResumeDocument): TemplateMeta {
  return (
    TEMPLATES.find((t) => t.id === doc.templateId) ?? {
      id: doc.templateId,
      name: "",
      department: "",
      layoutKey: doc.layoutKey,
      accentColor: "",
      fontFamily: "",
      isPremium: false,
      previewLabel: "",
    }
  );
}

/** The template's own design for this resume (paper size and branding stay the user's). */
export function templateDefaultDesign(doc: ResumeDocument): ResumeDesign {
  const clean: ResumeDocument = { ...doc, design: { ...DEFAULT_DESIGN, pageSize: doc.design.pageSize } };
  const { design } = templateDesignFor(clean, currentMeta(doc));
  const out: ResumeDesign = { ...design, pageSize: doc.design.pageSize, showBranding: doc.design.showBranding };
  delete out.lookId;
  return out;
}

/** What the design should be if nothing was changed after picking the current look. */
export function baselineDesign(doc: ResumeDocument): ResumeDesign {
  const base = templateDefaultDesign(doc);
  const look = lookById(doc.design.lookId);
  return look ? { ...base, ...look.patch } : base;
}

/** Effective value of a design key (unset alignments fall back the way the canvas does). */
function effective(d: ResumeDesign, key: keyof ResumeDesign): unknown {
  const stacked = d.entryLayout === "stacked" || d.entryLayout === "date-left";
  switch (key) {
    case "headerAlign":
      return d.headerAlign || (d.headerStyle === "centered" ? "center" : "left");
    case "dateAlign":
      return d.dateAlign || (stacked ? "left" : "right");
    case "locationAlign":
      return d.locationAlign || (stacked ? "left" : "right");
    case "marginXIn":
      return pageMarginsIn(d).x.toFixed(2);
    case "marginYIn":
      return pageMarginsIn(d).y.toFixed(2);
    case "accentColor":
    case "inkColor":
      return String(d[key] || "").toLowerCase();
    case "density":
      return d.density || "comfortable";
    case "skillsArrangement":
      return d.skillsArrangement || "";
    case "entryLayout":
      return d.entryLayout || "side-meta";
    case "headerStyle":
      return d.headerStyle || "default";
    case "sectionHeadingStyle":
      return d.sectionHeadingStyle || "underline";
    default:
      return d[key];
  }
}

/** Sections whose values differ from the baseline, in panel order. */
export function editedSections(doc: ResumeDocument): Exclude<DesignSectionId, "looks">[] {
  const base = baselineDesign(doc);
  const out: Exclude<DesignSectionId, "looks">[] = [];
  for (const id of ["template", "font", "page", "align"] as const) {
    if (SECTION_KEYS[id].some((k) => effective(doc.design, k) !== effective(base, k))) out.push(id);
  }
  return out;
}

/** Count of changed values (for "edited (2 changes)"). */
export function editedCount(doc: ResumeDocument): number {
  const base = baselineDesign(doc);
  const keys = new Set(Object.values(SECTION_KEYS).flat());
  let n = 0;
  for (const k of keys) if (effective(doc.design, k) !== effective(base, k)) n += 1;
  // A colour pair (ink + accent) is one change.
  if (effective(doc.design, "accentColor") !== effective(base, "accentColor") && effective(doc.design, "inkColor") !== effective(base, "inkColor")) n -= 1;
  return n;
}

/** Skills section moved to the top of its column (single column: the top of the page). */
function skillsFirst(doc: ResumeDocument): ResumeDocument["content"] {
  const content = doc.content;
  const skills = content.sections.find((s) => s.type === "skills");
  if (!skills) return content;
  const cols = resolveColumns(content, doc.design.columnLayout);
  const single = isSingleColumnLayout(doc.layoutKey, doc.design.columnLayout, cols.right.length);
  if (single) {
    const all = [...cols.left, ...cols.right].filter((id) => id !== skills.id);
    return { ...content, leftColumnIds: [skills.id, ...all], rightColumnIds: [] };
  }
  const inRight = cols.right.includes(skills.id);
  const move = (ids: string[]) => [skills.id, ...ids.filter((id) => id !== skills.id)];
  return {
    ...content,
    leftColumnIds: inRight ? cols.left : move(cols.left),
    rightColumnIds: inRight ? move(cols.right) : cols.right,
  };
}

/** The document after tapping a look: look-owned values back to the template's, then the look's own values. */
export function applyLook(doc: ResumeDocument, id: LookId): ResumeDocument {
  const look = lookById(id);
  if (!look) return doc;
  const base = templateDefaultDesign(doc);
  const owned: Partial<ResumeDesign> = {};
  for (const k of LOOK_KEYS) (owned as Record<string, unknown>)[k] = base[k];
  const design: ResumeDesign = { ...doc.design, ...owned, ...look.patch, lookId: id };
  for (const k of LOOK_KEYS) if (design[k] === undefined) delete design[k];
  const next = { ...doc, design };
  return id === "skills-first" ? { ...next, content: skillsFirst(next) } : next;
}

/** One section back to the baseline (template + current look). */
export function resetSectionDesign(doc: ResumeDocument, section: Exclude<DesignSectionId, "looks">): ResumeDesign {
  const base = baselineDesign(doc);
  const design: ResumeDesign = { ...doc.design };
  for (const k of SECTION_KEYS[section]) {
    if (base[k] === undefined) delete design[k];
    else (design as unknown as Record<string, unknown>)[k] = base[k];
  }
  return design;
}

/** Looks section reset: back to the template's own look (other sections keep their edits). */
export function resetLook(doc: ResumeDocument): ResumeDesign {
  const base = templateDefaultDesign(doc);
  const design: ResumeDesign = { ...doc.design };
  delete design.lookId;
  for (const k of LOOK_KEYS) {
    if (base[k] === undefined) delete design[k];
    else (design as unknown as Record<string, unknown>)[k] = base[k];
  }
  return design;
}

/** Footer line: "Classic · A4 · 0.63 in". */
export function designSummary(doc: ResumeDocument): string {
  const look = lookById(doc.design.lookId)?.name ?? "Template look";
  const m = pageMarginsIn(doc.design);
  return `${look} · ${isLetterPage(doc.design.pageSize) ? "Letter" : "A4"} · ${m.x.toFixed(2)} in`;
}

/** Rearrange "Reset section order": the column order the current template gives these sections. */
export function templateSectionOrder(doc: ResumeDocument): { leftColumnIds: string[]; rightColumnIds: string[] } {
  const { content } = templateDesignFor(doc, currentMeta(doc));
  const sections = doc.content.sections.filter((s) => s.type !== "header");
  const used = new Set<string>();
  // Template orders name section ids or types ("experience"); map each to one of this resume's sections.
  const pick = (ref: string) => {
    const hit = sections.find((s) => s.id === ref && !used.has(s.id)) ?? sections.find((s) => s.type === ref && !used.has(s.id));
    if (!hit) return null;
    used.add(hit.id);
    return hit.id;
  };
  const left = content.leftColumnIds.map(pick).filter((id): id is string => Boolean(id));
  const right = content.rightColumnIds.map(pick).filter((id): id is string => Boolean(id));
  // Sections the template doesn't know keep their current column, after the template's own.
  for (const s of sections) {
    if (used.has(s.id)) continue;
    (doc.content.rightColumnIds.includes(s.id) && right.length ? right : left).push(s.id);
  }
  return { leftColumnIds: left, rightColumnIds: right };
}
