/**
 * Role templates for the landing role picker (Phase 1: Software Engineering).
 * buildRoleDocument() turns one RoleDoc into the editor's ResumeContent + design. Every text field is
 * marked as untouched sample (owner decision 2026-12-04): the editor shows a reminder and exports
 * leave untouched sample text out until the user edits it.
 */
import { LANDING_PRESETS, applyPresetStructure, buildTemplateDesign } from "@/shared/templateStarter";
import { DEFAULT_HEADER_SETTINGS } from "@/shared/defaults";
import { markSampleContent } from "@/shared/sampleMarks";
import type { LayoutKey, ResumeContent, ResumeDesign, ResumeSection } from "@/shared/types";
import { FRONTEND, FULL_STACK } from "./se1";
import { BACKEND, MOBILE } from "./se2";
import { EMBEDDED, GAME_DEV } from "./se3";
import { ARCHITECT, ERP_CRM } from "./se4";
import type { RoleDoc, RoleLevel, RoleSet } from "./types";
export { ROLE_TEMPLATE_DEPTS, isRoleTemplateKey, roleTemplateKey } from "./keys";
import { roleTemplateKey } from "./keys";

export const ROLE_SETS: RoleSet[] = [FRONTEND, BACKEND, FULL_STACK, MOBILE, EMBEDDED, GAME_DEV, ERP_CRM, ARCHITECT];

const BY_KEY = new Map<string, { set: RoleSet; level: RoleLevel; doc: RoleDoc }>();
for (const set of ROLE_SETS) {
  for (const level of ["junior", "mid", "senior"] as RoleLevel[]) {
    BY_KEY.set(roleTemplateKey(set.dept, set.field, level), { set, level, doc: set.levels[level] });
  }
}

export function findRoleTemplate(key: string) {
  return BY_KEY.get(key) ?? null;
}

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };
/** "Jan 2025" -> "2025-01" (the editor's date format); "2021" and "Present" stay as they are. */
function editorDate(v: string): string {
  const m = /^([A-Za-z]{3})[a-z]*\.? (\d{4})$/.exec(v.trim());
  if (m && MONTHS[m[1].toLowerCase()]) return `${m[2]}-${MONTHS[m[1].toLowerCase()]}`;
  return v;
}

export function presetIdFor(level: RoleLevel) {
  return level === "junior" ? "role-se-junior" : "role-se-pro";
}

export function sectionsOf(doc: RoleDoc): ResumeSection[] {
  const out: ResumeSection[] = [
    {
      type: "header",
      id: "header",
      fullName: doc.name,
      title: doc.title,
      contact: {
        phone: doc.phone,
        email: doc.email,
        linkedin: doc.linkedin,
        linkedinHref: `https://${doc.linkedin}`,
        location: doc.location,
        ...(doc.github ? { extraLink: doc.github, extraLinkHref: `https://${doc.github}` } : {}),
      },
      settings: { ...DEFAULT_HEADER_SETTINGS, photo: false, uppercaseName: false, extraLink: Boolean(doc.github), extraField: false, dateOfBirth: false, nationality: false },
    },
    { type: "summary", id: "summary", title: "Professional Summary", content: doc.summary },
    {
      type: "skills",
      id: "skills",
      title: "Skills",
      categories: doc.skills.map(([name, skills], i) => ({ id: `sk${i + 1}`, name, skills: [...skills] })),
    },
    {
      type: "experience",
      id: "experience",
      title: "Experience",
      items: doc.experience.map(([title, company, location, start, end, bullets], i) => ({
        id: `exp${i + 1}`,
        title,
        company,
        location,
        startDate: editorDate(start),
        endDate: editorDate(end),
        bullets: [...bullets],
      })),
    },
  ];
  if (doc.projects?.length) {
    out.push({
      type: "projects",
      id: "projects",
      title: "Projects",
      items: doc.projects.map(([name, technologies, description, date], i) => ({
        id: `pr${i + 1}`,
        name,
        description,
        technologies: [...technologies],
        endDate: date,
      })),
    });
  }
  if (doc.achievements?.length) {
    out.push({
      type: "achievements",
      id: "achievements",
      title: "Achievements",
      items: doc.achievements.map((text, i) => ({ id: `ac${i + 1}`, text, title: text, description: "", icon: "star" })),
    });
  }
  out.push({
    type: "education",
    id: "education",
    title: "Education",
    items: doc.education.map(([degree, school, location, start, end, details], i) => ({
      id: `ed${i + 1}`,
      degree,
      school,
      location,
      startDate: start,
      endDate: end,
      ...(details ? { bullets: [details] } : {}),
    })),
  });
  if (doc.certifications?.length) {
    out.push({
      type: "certifications",
      id: "certifications",
      title: "Certifications",
      items: doc.certifications.map(([name, issuer, date], i) => ({ id: `ce${i + 1}`, name, issuer, date })),
    });
  }
  if (doc.languages?.length) {
    out.push({
      type: "languages",
      id: "languages",
      title: "Languages",
      items: doc.languages.map(([name, level, proficiency], i) => ({ id: `ln${i + 1}`, name, level, proficiency })),
    });
  }
  return out;
}

export type RoleResume = {
  key: string;
  title: string;
  templateId: string;
  layoutKey: LayoutKey;
  content: ResumeContent;
  design: ResumeDesign;
  role: string;
  level: RoleLevel;
};

/** The resume a role template starts as (also what the landing preview renders). */
export function buildRoleDocument(key: string): RoleResume | null {
  const hit = BY_KEY.get(key);
  if (!hit) return null;
  const presetId = presetIdFor(hit.level);
  const preset = LANDING_PRESETS[presetId];
  const sections = sectionsOf(hit.doc);
  const ids = new Set(sections.map((s) => s.id));
  let content: ResumeContent = { sections, leftColumnIds: [], rightColumnIds: [] };
  content = applyPresetStructure(content, preset);
  content.leftColumnIds = content.leftColumnIds.filter((id) => ids.has(id));
  content.rightColumnIds = content.rightColumnIds.filter((id) => ids.has(id));
  const levelWord = hit.level === "junior" ? "Junior" : hit.level === "mid" ? "Mid-level" : "Senior";
  return {
    key,
    title: `${hit.set.role} (${levelWord}) Resume`,
    templateId: `tmpl-landing-${presetId}`,
    layoutKey: preset.layoutKey,
    // Owner decision: names, employers, numbers and bullets are all sample text until edited.
    content: markSampleContent(content),
    design: buildTemplateDesign(presetId),
    role: hit.set.role,
    level: hit.level,
  };
}

/**
 * BUG-1842: starter content for a role that has no library text yet. Neutral prompts that name the chosen role,
 * no other department's persona. Every field is untouched sample text, so nothing here is exported until edited.
 */
export function buildNeutralSections(role: string): ResumeSection[] {
  const doc: RoleDoc = {
    name: "Your Name",
    title: role,
    location: "City, Country",
    email: "you@email.com",
    phone: "+00 000 000 0000",
    linkedin: "linkedin.com/in/yourname",
    summary: `Write 2 to 3 lines about your ${role} experience: what you do, your strongest results, and the kind of role you want next.`,
    skills: [["Core skills", ["Add a key skill", "Add a tool you use", "Add a method you know"]]],
    experience: [
      [
        role,
        "Company name",
        "City, Country",
        "2023-01",
        "Present",
        [
          `Describe a result you delivered as a ${role}. Add a number if you can.`,
          "Name a tool, method or system you used and what it improved.",
          "Show how you worked with others or led a piece of work.",
        ],
      ],
    ],
    education: [["Degree or qualification", "School or university", "City, Country", "2018-01", "2022-01"]],
  };
  return sectionsOf(doc);
}

/** BUG-1819: one label per section id (the preset's section titles, then the section's own title), for every width. */
export function roleSectionLabels(key: string): Record<string, string> {
  const hit = BY_KEY.get(key);
  if (!hit) return {};
  const preset = LANDING_PRESETS[presetIdFor(hit.level)];
  const out: Record<string, string> = { header: "Header" };
  for (const sec of sectionsOf(hit.doc)) {
    const t = preset.sectionTitles?.[sec.id] || (sec as { title?: string }).title;
    if (t) out[sec.id] = t;
  }
  return out;
}
