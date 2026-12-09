/**
 * Phase 1: a role template picked on the landing page waits here while the visitor signs up or logs in.
 * localStorage (not sessionStorage) so Google sign-in, magic codes and verify-email in a new tab keep it;
 * entries expire after 24 hours. Data-free on purpose: the landing bundle imports this file.
 */
import { isLibraryKey, isRoleTemplateKey } from "@/lib/roleTemplates/keys";

export const PENDING_ROLE_KEY = "rb_pending_role";
export const PENDING_ROLE_TTL_MS = 24 * 60 * 60 * 1000;

/** source "library": a template library page (any of its 263 keys), built from that page's own text. */
export type PendingRole = { key: string; role: string; level: string; savedAt: number; source?: "library" };

export function savePendingRole(p: Omit<PendingRole, "savedAt">): void {
  try {
    localStorage.setItem(PENDING_ROLE_KEY, JSON.stringify({ ...p, savedAt: Date.now() }));
  } catch {
    /* storage blocked: the ?role= query is the fallback */
  }
}

export function readPendingRole(): PendingRole | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(PENDING_ROLE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<PendingRole>;
      const library = p.source === "library";
      const validKey = library ? isLibraryKey(p.key) : isRoleTemplateKey(p.key);
      if (validKey && typeof p.key === "string" && typeof p.savedAt === "number" && Date.now() - p.savedAt < PENDING_ROLE_TTL_MS) {
        return { key: p.key, role: String(p.role || "").slice(0, 120), level: String(p.level || ""), savedAt: p.savedAt, ...(library ? { source: "library" as const } : {}) };
      }
      localStorage.removeItem(PENDING_ROLE_KEY);
    }
  } catch {
    /* ignore */
  }
  // Fallback: /register?next=role&role=<key> (another browser profile, storage blocked).
  try {
    const q = new URLSearchParams(window.location.search);
    const key = q.get("role");
    if (q.get("next") === "role" && isRoleTemplateKey(key)) return { key, role: "", level: key.split("--")[2] ?? "", savedAt: Date.now() };
    const lib = q.get("lib");
    if (q.get("next") === "library" && isLibraryKey(lib)) return { key: lib, role: "", level: lib.split("--")[2] ?? "", savedAt: Date.now(), source: "library" };
  } catch {
    /* ignore */
  }
  return null;
}

export function clearPendingRole(): void {
  try {
    localStorage.removeItem(PENDING_ROLE_KEY);
  } catch {
    /* ignore */
  }
}

const LEVEL_TEXT: Record<string, string> = {
  junior: "Junior",
  mid: "Mid-level",
  senior: "Senior",
  "team-lead": "Team Lead",
  manager: "Manager",
  director: "Director",
  vp: "VP",
  "c-level": "C-level",
};
const SMALL_WORDS = new Set(["and", "of", "the", "for", "in", "to", "a"]);
const UPPER_WORDS = new Set(["qa", "ui", "ux", "it", "hr", "ai", "ml", "seo", "sre", "devops", "ios", "erp", "crm", "bi", "cto", "cfo", "ceo", "vp"]);

/** BUG-1848: "backend" → "Backend", "ui-ux" → "UI UX". Data-free; keys are already validated by the regex. */
export function roleNameFromKey(key: string): string {
  const field = key.split("--")[1] ?? "";
  return field
    .split("-")
    .filter(Boolean)
    .map((w, i) => (UPPER_WORDS.has(w) ? (w === "devops" ? "DevOps" : w === "ios" ? "iOS" : w.toUpperCase()) : i > 0 && SMALL_WORDS.has(w) ? w : w[0].toUpperCase() + w.slice(1)))
    .join(" ")
    .slice(0, 80);
}

/** The template's display name, or "" when nothing reliable is known (callers then use neutral text). */
export function pendingRoleLabel(p: PendingRole): string {
  const role = p.role.trim() || roleNameFromKey(p.key);
  if (!role) return "";
  if (p.source === "library" && p.role.trim()) return role;
  const level = LEVEL_TEXT[p.level] ?? "";
  return level ? `${role} (${level})` : role;
}
