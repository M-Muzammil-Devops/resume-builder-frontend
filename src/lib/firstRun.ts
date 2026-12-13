import { apiFetch } from "@/lib/api";
import { LANDING_TEMPLATES, type LandingTemplate } from "@/lib/landingTemplates";
import { ROLE_TEMPLATE_DEPTS, roleTemplateKey } from "@/lib/roleTemplates/keys";
import {
  LANDING_PRESETS,
  applyPresetStructure,
  buildTemplateDesign,
  markSampleContent,
  type ResumeContent,
  type ResumeDocument,
} from "@/shared";

export type WizardLevel = "junior" | "mid" | "senior";

export const LEVEL_NOTE: Record<WizardLevel, string> = {
  junior: "Junior resumes fit on one page, in a single ATS-safe column.",
  mid: "Mid-level resumes run 1 to 2 pages in a single, ATS-safe column.",
  senior: "Senior resumes run 2 to 3 pages in a single, ATS-safe column.",
};

/**
 * BUG-1849: the tour shows once on every resume made through the wizard (pending = that resume id, per tab),
 * on any editor link with ?tour=1, and from the profile menu ("Take the tour"). The old "done" flag no longer
 * blocks a new wizard resume; it is only a record (v2 so old browsers start clean).
 */
export const TOUR_PENDING_KEY = "rb_tour_pending";
export const TOUR_DONE_KEY = "rb_tour_done_v2";

/** Single-column designs with a thumbnail: the three the wizard offers (ATS-safe, same content flow). */
export function wizardTemplates(): LandingTemplate[] {
  const single = LANDING_TEMPLATES.filter((t) => {
    if (!LANDING_PRESETS[t.id]) return false;
    return buildTemplateDesign(t.id).columnLayout === "single";
  });
  return single.slice(0, 3);
}

/**
 * BUG-1841: text from the role library is real starting copy, so only identity facts stay untouched sample text
 * (name, contact, employers, schools, issuers, places and dates). Everything else is the user's to edit and exports.
 */
const IDENTITY_PATH = /^header\/(fullName|contact\/)|\/(company|school|issuer|location|startDate|endDate|date)$/;

/**
 * BUG-1841 (follow-up): library numbers are made up, and a fake metric must never reach a real resume. Every number in
 * the role text becomes a clearly marked "[X]" placeholder; a line holding one stays sample text and is left out of
 * exports until the user puts in their own figure (the export also drops any line that still contains "[X]").
 */
export const METRIC_TOKEN = "[X]";
const METRIC_FIELDS = new Set(["content", "bullets", "description", "text", "title"]);
const METRIC_SECTIONS = new Set(["summary", "experience", "projects", "achievements", "volunteering", "custom"]);
const METRIC = /(?<![\w.[\/#+-])(?:[$€£₹]\s?)?\d+(?:[.,]\d+)*(?:\s?(?:k|K|M|B|bn))?\+?(?![\w/])/g;
/** Versions after these words are names, not results (Next.js 14, OAuth 2.0, ISO 27001). */
const VERSIONED = /(?:\.js|\.NET|Node|Ubuntu|Postgres|PostgreSQL|MySQL|Redis|Rails|Django|Laravel|Spring Boot|Next|Nuxt|Vite|Webpack|Ruby|Go|OAuth|HTTP|HTML|CSS|Java|Python|PHP|Angular|Vue|React|iOS|Android|Swift|Kotlin|Unity|Unreal|Engine|ISO|IEC|SOC|PCI|DSS|Level|Gen|Web|Wave|Office|Windows|Server|SQL|ES|v|V)\s?$/;

export function maskMetrics(text: string): string {
  return text.replace(METRIC, (m, offset: number, all: string) => (VERSIONED.test(all.slice(Math.max(0, offset - 12), offset)) ? m : METRIC_TOKEN));
}

function maskNode(node: unknown, key: string | null): unknown {
  if (typeof node === "string") return key && METRIC_FIELDS.has(key) ? maskMetrics(node) : node;
  if (Array.isArray(node)) return node.map((child) => maskNode(child, key));
  if (node && typeof node === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) out[k] = k === "id" || k === "settings" ? v : maskNode(v, k);
    return out;
  }
  return node;
}

export function identityMarksOnly(content: ResumeContent): ResumeContent {
  const masked: ResumeContent = {
    ...content,
    sections: content.sections.map((s) => (METRIC_SECTIONS.has(s.type) ? (maskNode(s, null) as typeof s) : s)),
  };
  const all = markSampleContent({ ...masked, sampleFields: undefined } as ResumeContent).sampleFields ?? {};
  const marks: Record<string, string> = {};
  for (const [path, value] of Object.entries(all)) {
    if (IDENTITY_PATH.test(path) || value.includes(METRIC_TOKEN)) marks[path] = value;
  }
  return { ...masked, sampleFields: marks };
}

/** Resume name sent to the API: plain text, no control characters, at most 80 characters. */
export function cleanResumeName(raw: string, fallback: string): string {
  const name = raw.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return name || fallback;
}

/**
 * The resume the wizard starts. A role with library text (Software Engineering) opens with that text as real
 * content, identity facts aside. Other fields open with neutral prompts for the chosen role: no other
 * department's persona, and every prompt stays out of exports until the user replaces it.
 */
export async function buildWizardResume(opts: {
  dept: string;
  field: string;
  role: string;
  level: WizardLevel;
  templateId: string;
  name?: string;
}): Promise<{ title: string; templateId: string; layoutKey: string; content: ResumeContent; design: ResumeDocument["design"] }> {
  const preset = LANDING_PRESETS[opts.templateId];
  const design = buildTemplateDesign(opts.templateId);
  let content: ResumeContent | null = null;
  if (ROLE_TEMPLATE_DEPTS.has(opts.dept)) {
    const { buildRoleDocument } = await import("@/lib/roleTemplates");
    const doc = buildRoleDocument(roleTemplateKey(opts.dept, opts.field, opts.level));
    if (doc) {
      const ids = new Set(doc.content.sections.map((s) => s.id));
      content = applyPresetStructure(doc.content, preset);
      content.leftColumnIds = content.leftColumnIds.filter((id) => ids.has(id));
      content.rightColumnIds = content.rightColumnIds.filter((id) => ids.has(id));
      content = identityMarksOnly(content);
    }
  }
  if (!content) {
    const { buildNeutralSections } = await import("@/lib/roleTemplates");
    const sections = buildNeutralSections(opts.role);
    const ids = new Set(sections.map((s) => s.id));
    let neutral: ResumeContent = { sections, leftColumnIds: [], rightColumnIds: [] };
    neutral = applyPresetStructure(neutral, preset);
    neutral.leftColumnIds = neutral.leftColumnIds.filter((id) => ids.has(id));
    neutral.rightColumnIds = neutral.rightColumnIds.filter((id) => ids.has(id));
    content = markSampleContent(neutral);
  }
  // The role the user picked is their own choice, not sample text: it stays in exports.
  const marks = { ...(content.sampleFields ?? {}) };
  for (const s of content.sections) if (s.type === "header") delete marks[`${s.id}/title`];
  content = {
    ...content,
    sampleFields: marks,
    sections: content.sections.map((s) => (s.type === "header" ? { ...s, title: opts.role } : s)),
  };
  return {
    title: cleanResumeName(opts.name ?? "", `${opts.role} Resume`),
    templateId: LANDING_TEMPLATES.find((t) => t.id === opts.templateId)?.templateId ?? `tmpl-landing-${opts.templateId}`,
    layoutKey: preset.layoutKey,
    content,
    design,
  };
}

export async function createWizardResume(opts: Parameters<typeof buildWizardResume>[0]): Promise<string> {
  const body = await buildWizardResume(opts);
  const res = await apiFetch<{ resume: { id: string } }>("/resumes", { method: "POST", body: JSON.stringify(body) });
  try {
    sessionStorage.setItem(TOUR_PENDING_KEY, res.resume.id);
  } catch {
    /* private mode: the tour just doesn't auto-start */
  }
  return res.resume.id;
}
