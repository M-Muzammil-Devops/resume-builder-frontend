/**
 * "Use this template" for the template library (263 static pages under /public/templates/library).
 * The resume is built from that page's own text (department, role and level), in the browser, so nothing new runs
 * on the server: the normal POST /resumes path still checks the plan (Pro template gating, 402 resume limit).
 *
 * Rules (same as the first-run wizard, BUG-1841/1844):
 * - every "[...]" placeholder in the page text (numbers, years, names) becomes a marked "[X]"; a line holding one stays
 *   sample text and is left out of exports until the user edits it;
 * - identity facts (name, contact, employers, schools, issuers, places, dates) stay untouched sample text;
 * - the job title is the user's choice and is real text.
 */
import { apiFetch } from "@/lib/api";
import { LIB_TEMPLATES, type LibTemplate } from "@/lib/resumeLibrary";
import { isLibraryKey } from "@/lib/roleTemplates/keys";
import type { RoleDoc, RoleLevel } from "@/lib/roleTemplates/types";
import { LANDING_PRESETS, applyPresetStructure, buildTemplateDesign, markSampleContent, type ResumeContent, type ResumeDocument, type ResumeSection } from "@/shared";

export function findLibraryTemplate(key: string | null | undefined): LibTemplate | null {
  if (!isLibraryKey(key)) return null;
  const [dept, field, level] = key.split("--");
  return LIB_TEMPLATES.find((t) => t.dept === dept && t.field === field && t.level === level) ?? null;
}

export { libraryKey } from "@/lib/resumeLibrary";

const MAX_TEXT = 1200;
/** Plain text only: no angle brackets, collapsed spaces, bounded length; "[anything]" becomes the marked "[X]". */
function clean(raw: string | null | undefined, keepBrackets = false): string {
  let t = String(raw ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
  if (!keepBrackets) t = t.replace(/\[[^\]]{0,60}\]/g, "[X]");
  return t.slice(0, MAX_TEXT);
}
const hasToken = (s: string) => /\[[^\]]*\]/.test(s);

function texts(root: ParentNode, sel: string): string[] {
  return Array.from(root.querySelectorAll(sel)).map((n) => clean(n.textContent)).filter(Boolean);
}

/** Parse one library page into the role-template shape (then the shared builder makes the editor sections). */
export function parseLibraryHtml(html: string): { doc: RoleDoc; leadership: string[]; jobTitle: string } | null {
  const dom = new DOMParser().parseFromString(html, "text/html");
  const page = dom.querySelector(".cv-page");
  if (!page) return null;
  const jobTitle = clean(page.querySelector(".cv-title")?.textContent, true) || "Your role";
  const sec = (name: string) => page.querySelector(`[data-section="${name}"]`);

  const skills: Array<[string, string[]]> = [];
  for (const g of Array.from(sec("skills")?.querySelectorAll(".cv-skill-group") ?? [])) {
    const name = clean(g.querySelector(".cv-skill-label")?.textContent);
    const list = clean(g.querySelector(".cv-skill-list")?.textContent)
      .split(/\s*,\s*(?![^()]*\))/)
      .map((x) => x.trim())
      .filter((x) => x && !hasToken(x))
      .slice(0, 30);
    if (list.length) skills.push([name, list]);
  }

  const startYear = new Date().getFullYear() - 1;
  const jobs = Array.from(sec("experience")?.querySelectorAll(".cv-job") ?? []).slice(0, 8);
  const experience: RoleDoc["experience"] = jobs.map((j, i) => {
    const company = clean(j.querySelector(".cv-job-company")?.textContent, true);
    const dates = clean(j.querySelector(".cv-job-dates")?.textContent, true);
    const current = /present/i.test(dates) && i === 0;
    // Starter dates are sample text (identity facts), never in the future: newest job first, three years apart.
    const endYear = startYear - i * 3;
    const start = `${endYear - 2}-01`;
    const end = current ? "Present" : `${endYear}-12`;
    return [
      clean(j.querySelector(".cv-job-role")?.textContent) || jobTitle,
      hasToken(company) || !company ? "Company name" : company,
      "City, Country",
      start,
      end,
      texts(j, ".cv-bullets li").slice(0, 12),
    ];
  });

  const projects: NonNullable<RoleDoc["projects"]> = Array.from(sec("projects")?.querySelectorAll(".cv-project") ?? [])
    .slice(0, 8)
    .map((p) => [clean(p.querySelector(".cv-project-name")?.textContent), [], clean(p.querySelector(".cv-project-desc")?.textContent), ""] as [string, string[], string, string])
    .filter((p) => p[0]);

  const education: RoleDoc["education"] = Array.from(sec("education")?.querySelectorAll(".cv-edu") ?? [])
    .slice(0, 6)
    .map((e) => {
      const school = clean(e.querySelector(".cv-edu-school")?.textContent, true);
      const note = clean(e.querySelector(".cv-edu-note")?.textContent);
      return [
        clean(e.querySelector(".cv-edu-degree")?.textContent) || "Degree",
        hasToken(school) || !school ? "University Name" : school,
        "City, Country",
        "",
        "",
        note || undefined,
      ] as [string, string, string, string, string, string?];
    });

  const certifications: NonNullable<RoleDoc["certifications"]> = texts(sec("certifications") ?? dom, ".cv-cert")
    .slice(0, 10)
    .map((c) => {
      const name = c.split(/\s+[–-]\s+(?=\[X\]|\d{4}$)/)[0].trim();
      return [name, "", ""] as [string, string, string];
    })
    .filter((c) => c[0] && !/^\[X\]$/.test(c[0]));

  // "Languages: English (Fluent), [X] (Native) | ..." -> the languages list; the other extras are only placeholders.
  const languages: NonNullable<RoleDoc["languages"]> = [];
  const extra = clean(sec("extra")?.querySelector(".cv-extra")?.textContent);
  const langPart = extra.split("|").map((p) => p.trim()).find((p) => /^languages?\s*:/i.test(p));
  if (langPart) {
    for (const item of langPart.replace(/^languages?\s*:/i, "").split(",")) {
      const m = /^\s*([^()]+?)\s*(?:\(([^)]+)\))?\s*$/.exec(item);
      if (!m || hasToken(m[1])) continue;
      const level = (m[2] || "").trim();
      languages.push([m[1].trim(), level, /native|fluent/i.test(level) ? 100 : /advanced|professional/i.test(level) ? 80 : 60]);
    }
  }

  const doc: RoleDoc = {
    name: "Your Name",
    title: jobTitle,
    location: "City, Country",
    email: "hello@email.com",
    phone: "+1-(234)-555-1234",
    linkedin: "linkedin.com/in/your-name",
    summary: clean(sec("summary")?.querySelector(".cv-summary")?.textContent),
    skills,
    experience,
    projects,
    education: education.length ? education : [["Degree", "University Name", "City, Country", "", ""]],
    certifications,
    achievements: texts(sec("achievements") ?? dom.createElement("div"), "li").slice(0, 8),
    languages,
  };
  return { doc, leadership: texts(sec("leadership") ?? dom.createElement("div"), "li").slice(0, 8), jobTitle };
}

/** The POST /resumes body for a library page. */
export async function buildLibraryResume(key: string): Promise<{ title: string; templateId: string; layoutKey: string; content: ResumeContent; design: ResumeDocument["design"] }> {
  const t = findLibraryTemplate(key);
  if (!t) throw new Error("This template is not available any more.");
  const res = await fetch(t.href, { credentials: "omit", cache: "force-cache" });
  if (!res.ok) throw new Error("This template is not available any more.");
  const parsed = parseLibraryHtml(await res.text());
  if (!parsed) throw new Error("This template is not available any more.");

  const [{ sectionsOf, presetIdFor }, { identityMarksOnly }] = await Promise.all([import("@/lib/roleTemplates"), import("@/lib/firstRun")]);
  const level: RoleLevel = t.level === "junior" ? "junior" : t.level === "mid" ? "mid" : "senior";
  const presetId = presetIdFor(level);
  const preset = LANDING_PRESETS[presetId];
  let sections: ResumeSection[] = sectionsOf(parsed.doc);
  if (parsed.leadership.length) {
    const lead: ResumeSection = {
      type: "achievements",
      id: "leadership",
      title: "Leadership & Strategy",
      items: parsed.leadership.map((text, i) => ({ id: `ld${i + 1}`, text, title: text, description: "", icon: "star" })),
    } as ResumeSection;
    const at = sections.findIndex((s) => s.type === "experience");
    sections = [...sections.slice(0, at + 1), lead, ...sections.slice(at + 1)];
  }
  // Empty optional sections are not added at all.
  sections = sections.filter((s) => !("items" in s) || (Array.isArray(s.items) && s.items.length > 0));
  sections = sections.filter((s) => s.type !== "skills" || s.categories.length > 0);
  sections = sections.filter((s) => s.type !== "summary" || Boolean(s.content));

  const ids = new Set(sections.map((s) => s.id));
  let content: ResumeContent = applyPresetStructure({ sections, leftColumnIds: [], rightColumnIds: [] }, preset);
  content.leftColumnIds = content.leftColumnIds.filter((id) => ids.has(id));
  content.rightColumnIds = content.rightColumnIds.filter((id) => ids.has(id));
  for (const id of ids) if (id !== "header" && !content.leftColumnIds.includes(id) && !content.rightColumnIds.includes(id)) content.leftColumnIds.push(id);
  content = identityMarksOnly(content);
  // Any line still holding a "[X]" placeholder stays sample text (masking only covers the main text sections).
  const all = markSampleContent({ ...content, sampleFields: undefined } as ResumeContent).sampleFields ?? {};
  const marks = { ...(content.sampleFields ?? {}) };
  for (const [path, value] of Object.entries(all)) if (value.includes("[X]")) marks[path] = value;
  // The job title is the user's pick: real text.
  delete marks["header/title"];
  content = { ...content, sampleFields: marks };

  return {
    title: `${parsed.jobTitle} Resume`.slice(0, 80),
    templateId: `tmpl-landing-${presetId}`,
    layoutKey: preset.layoutKey,
    content,
    design: buildTemplateDesign(presetId),
  };
}

export async function createResumeFromLibrary(key: string): Promise<ResumeDocument> {
  const body = await buildLibraryResume(key);
  const res = await apiFetch<{ resume: ResumeDocument }>("/resumes", { method: "POST", body: JSON.stringify(body) });
  return res.resume;
}
