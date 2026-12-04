/**
 * Phase 0 schema for role templates (landing role picker -> editor).
 * One RoleDoc per position and level, keyed `${dept}--${field}--${level}` (same key as the library).
 * Every text is sample content: the resume is created with markSampleContent, so the editor shows the
 * "sample text" reminder and exports leave untouched sample text out.
 */
export type RoleLevel = "junior" | "mid" | "senior";

/** JD keyword set the content was written against (research notes, not rendered). */
export type RoleKeywords = {
  core: string[];
  nice: string[];
  /** Public postings / references the set was built from. */
  sources: string[];
};

export type RoleDoc = {
  name: string;
  title: string;
  location: string;
  email: string;
  phone: string;
  linkedin: string;
  github?: string;
  summary: string;
  /** [group name, skills] */
  skills: Array<[string, string[]]>;
  /** [job title, company, location, start, end, bullets] */
  experience: Array<[string, string, string, string, string, string[]]>;
  /** [name, technologies, description, date] */
  projects?: Array<[string, string[], string, string]>;
  /** [degree, school, location, start, end, details] */
  education: Array<[string, string, string, string, string, string?]>;
  /** [name, issuer, year] */
  certifications?: Array<[string, string, string]>;
  achievements?: string[];
  /** [language, level, proficiency 0-100] */
  languages?: Array<[string, string, number]>;
};

export type RoleSet = {
  dept: string;
  field: string;
  /** Position title in the picker. */
  role: string;
  keywords: RoleKeywords;
  levels: Record<RoleLevel, RoleDoc>;
};
