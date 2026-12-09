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

const LEVEL_TEXT: Record<string, string> = { junior: "Junior", mid: "Mid-level", senior: "Senior" };
export function pendingRoleLabel(p: PendingRole): string {
  if (p.source === "library") return p.role || "Your";
  const level = LEVEL_TEXT[p.level] ?? "";
  return [p.role || "Your", level ? `(${level})` : ""].filter(Boolean).join(" ");
}
