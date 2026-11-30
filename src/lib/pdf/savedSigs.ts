/**
 * BUG-1692: signatures, initials and stamps made in Sign PDF are kept on this device (localStorage),
 * per account (the user id from the access token), so they are still there after a reload. The user
 * can remove each one; "Remember on this device" decides whether NEW ones are saved (BUG-1750). BUG-1731:
 * remembering is opt-in (off by default), and sign-out clears every saved signature (clearToken). Only PNG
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

/** BUG-1731: opt-in; removed on sign-out together with the signatures. */
const ON = "rb_sigs_on";
export const rememberSigs = () => typeof localStorage !== "undefined" && localStorage.getItem(ON) === "1";

/** BUG-1750: a new signature is saved only when Remember is on; the ones already saved are never touched by that. */
export function addSavedSig(sg: Signature): void {
  saveSigs([sg, ...loadSigs().filter((x) => x.src !== sg.src)]);
}

/** Removes one saved signature (the × button). */
export function removeSavedSig(src: string): void {
  saveSigs(loadSigs().filter((x) => x.src !== src));
}

/**
 * Remember on: this visit's signatures are saved too. Remember off (BUG-1750): new ones are not saved;
 * the saved ones stay (remove them one by one with ×; sign-out removes all of them).
 */
export function setRememberSigs(on: boolean, current: Signature[]) {
  try {
    if (on) {
      localStorage.setItem(ON, "1");
      const saved = loadSigs();
      saveSigs([...current, ...saved.filter((x) => !current.some((c) => c.src === x.src))]);
    } else localStorage.removeItem(ON);
  } catch {
    /* ignore */
  }
}
