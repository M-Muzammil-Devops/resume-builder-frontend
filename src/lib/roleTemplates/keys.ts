/** Tiny, data-free helpers the landing bundle can import without pulling in the role content. */
export type RoleKeyLevel = "junior" | "mid" | "senior";

/** Library departments that have role templates (editor-ready). Others keep the static library page. */
export const ROLE_TEMPLATE_DEPTS: ReadonlySet<string> = new Set(["software-engineering"]);

/** Same key shape as the library: dept--field--level. */
export function roleTemplateKey(dept: string, field: string, level: RoleKeyLevel | string): string {
  return `${dept}--${field}--${level}`;
}

export function isRoleTemplateKey(key: string | null | undefined): key is string {
  return typeof key === "string" && /^[a-z0-9-]{2,60}--[a-z0-9-]{2,60}--(junior|mid|senior)$/.test(key);
}

/** Library page key: dept--field--level, any of the library's 8 levels (Use this template from the gallery or a page). */
export const LIBRARY_LEVELS = ["junior", "mid", "senior", "team-lead", "manager", "director", "vp", "c-level"] as const;
export function isLibraryKey(key: string | null | undefined): key is string {
  return typeof key === "string" && /^[a-z0-9-]{2,60}--[a-z0-9-]{2,60}--(junior|mid|senior|team-lead|manager|director|vp|c-level)$/.test(key);
}
