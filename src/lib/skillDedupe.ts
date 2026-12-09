import type { ResumeContent } from "@/shared";

const key = (s: string) => s.replace(/<[^>]*>/g, "").trim().toLowerCase();

/** Drops repeated skills (case-insensitive, first one wins). Blank entries are kept for the editor. */
export function uniqueSkills(list: string[], seen = new Set<string>()): string[] {
  return list.filter((s) => {
    const k = key(s);
    if (!k) return true;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Same skill listed twice anywhere in one Skills section is shown and exported once. */
export function dedupeSkillsContent<T>(content: T): T {
  const c = content as unknown as ResumeContent;
  if (!c || !Array.isArray(c.sections)) return content;
  let changed = false;
  const sections = c.sections.map((s) => {
    if (s.type !== "skills") return s;
    const seen = new Set<string>();
    const categories = s.categories.map((cat) => {
      const skills = uniqueSkills(cat.skills, seen);
      if (skills.length !== cat.skills.length) changed = true;
      return skills.length === cat.skills.length ? cat : { ...cat, skills };
    });
    return { ...s, categories };
  });
  return changed ? ({ ...c, sections } as unknown as T) : content;
}
