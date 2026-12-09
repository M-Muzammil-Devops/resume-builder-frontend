import { apiFetch } from "@/lib/api";
import { LANDING_TEMPLATES, type LandingTemplate } from "@/lib/landingTemplates";
import { ROLE_TEMPLATE_DEPTS, roleTemplateKey } from "@/lib/roleTemplates/keys";
import {
  LANDING_PRESETS,
  applyPresetStructure,
  buildTemplateContent,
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
 * The resume the wizard starts: role content when the library has it (Software Engineering), otherwise the
 * design's starter text with the chosen role as the job title. Everything stays untouched sample text, so
 * nothing invented is exported until the user edits it. The chosen role title itself is real.
 */
export async function buildWizardResume(opts: {
  dept: string;
  field: string;
  role: string;
  level: WizardLevel;
  templateId: string;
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
    }
  }
  // The design's starter text belongs to some other role, so here every field is untouched sample text and stays
  // out of exports until the user edits it (role content from the library is already marked the same way).
  if (!content) content = markSampleContent(buildTemplateContent(opts.templateId));
  // The role the user picked is their own choice, not sample text: it stays in exports.
  const marks = { ...(content.sampleFields ?? {}) };
  for (const s of content.sections) if (s.type === "header") delete marks[`${s.id}/title`];
  content = {
    ...content,
    sampleFields: marks,
    sections: content.sections.map((s) => (s.type === "header" ? { ...s, title: opts.role } : s)),
  };
  return { title: `${opts.role} Resume`, templateId: LANDING_TEMPLATES.find((t) => t.id === opts.templateId)?.templateId ?? `tmpl-landing-${opts.templateId}`, layoutKey: preset.layoutKey, content, design };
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
