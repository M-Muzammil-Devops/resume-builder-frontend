/**
 * BUG-1692: signatures, initials and stamps made in Sign PDF are kept on this device (localStorage),
 * per account (the user id from the access token), so they are still there after a reload. The user
 * can remove each one, or switch "Remember on this device" off (which also deletes them). Only PNG
 * data URLs we drew ourselves are stored, at most 6, about 1.5 MB in total.
 */
import { getToken } from "@/lib/api";
import type { Signature } from "@/components/pdf/editor/SignatureDialog";

const MAX = 6;
const MAX_BYTES = 1_500_000;

function userKey(): string | null {
  try {
    const t = getToken();
    const part = t?.split(".")[1];
    if (!part) return null;
    const json = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
    const id = typeof json.userId === "string" ? json.userId : typeof json.sub === "string" ? json.sub : null;
    return id ? `rb_sigs:${id}` : null;
  } catch {
    return null;
  }
}

const valid = (s: unknown): s is Signature =>
  !!s && typeof s === "object" && typeof (s as Signature).src === "string" && (s as Signature).src.startsWith("data:image/png;base64,") && Number((s as Signature).w) > 0 && Number((s as Signature).h) > 0;

export function loadSigs(): Signature[] {
  const k = userKey();
  if (!k || typeof localStorage === "undefined") return [];
  try {
    const v = JSON.parse(localStorage.getItem(k) || "[]");
    return Array.isArray(v) ? v.filter(valid).slice(0, MAX) : [];
  } catch {
    return [];
  }
}

export function saveSigs(list: Signature[]): void {
  const k = userKey();
  if (!k || typeof localStorage === "undefined") return;
  const keep: Signature[] = [];
  let bytes = 0;
  for (const s of list.filter(valid).slice(0, MAX)) {
    bytes += s.src.length;
    if (bytes > MAX_BYTES) break;
    keep.push({ src: s.src, w: s.w, h: s.h, kind: s.kind });
  }
  try {
    if (keep.length) localStorage.setItem(k, JSON.stringify(keep));
    else localStorage.removeItem(k);
  } catch {
    /* storage full or blocked: they stay for this visit only */
  }
}

const OFF = "rb_sigs_off";
export const rememberSigs = () => typeof localStorage !== "undefined" && localStorage.getItem(OFF) !== "1";
export function setRememberSigs(on: boolean, current: Signature[]) {
  try {
    if (on) {
      localStorage.removeItem(OFF);
      saveSigs(current);
    } else {
      localStorage.setItem(OFF, "1");
      saveSigs([]);
    }
  } catch {
    /* ignore */
  }
}
