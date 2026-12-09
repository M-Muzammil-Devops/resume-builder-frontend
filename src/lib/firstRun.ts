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

export const TOUR_PENDING_KEY = "rb_tour_pending";
export const TOUR_DONE_KEY = "rb_tour_done";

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

function identityMarksOnly(content: ResumeContent): ResumeContent {
  const marks: Record<string, string> = {};
  for (const [path, value] of Object.entries(content.sampleFields ?? {})) {
    if (IDENTITY_PATH.test(path)) marks[path] = value;
  }
  return { ...content, sampleFields: marks };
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
    sessionStorage.setItem(TOUR_PENDING_KEY, "1");
  } catch {
    /* private mode: the tour just doesn't auto-start */
  }
  return res.resume.id;
}
