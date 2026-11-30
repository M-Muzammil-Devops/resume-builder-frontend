/**
 * Editor objects (Edit PDF, Sign PDF, PDF Forms). Coordinates are PDF points on the page as the
 * reader sees it (rotation applied), origin top-left. `page` is 1-based.
 */
import type { SymbolKey } from "./symbols";

export type FontKey = "sans" | "serif" | "mono";
/** "start" = the paragraph's start side (left for Latin, right for Urdu / Arabic); the rest are physical (BUG-1703). */
export type Align = "start" | "left" | "center" | "right";

/** BUG-1661: `rotate` = clockwise degrees about the box centre (text, images, rectangles, ellipses). */
type Base = { id: string; page: number; x: number; y: number; w: number; h: number; opacity?: number; rotate?: number };

export type TextObj = Base & { kind: "text"; text: string; font: FontKey; size: number; color: string; bold: boolean; italic?: boolean; underline?: boolean; align: Align; bg?: string | null };
/** Kinds that can be rotated (BUG-1661). */
export const ROTATABLE = new Set<string>(["text", "image", "rect", "ellipse", "symbol"]);
export type ImageObj = Base & { kind: "image"; src: string; mime: "image/png" | "image/jpeg"; role?: "signature" | "image" };
export type ShapeObj = Base & { kind: "rect" | "ellipse"; stroke: string; fill: string | null; strokeWidth: number };
/** Line / arrow from (x, y) to (x + w, y + h); w and h may be negative. */
export type LineObj = Base & { kind: "line" | "arrow"; stroke: string; strokeWidth: number };
/** Freehand: points relative to (x, y), scaled by w/bw and h/bh when the box is resized. */
/** `marker` (BUG-1662): freehand highlighter, see-through and multiplied over the page. */
export type PenObj = Base & { kind: "pen"; points: number[]; bw: number; bh: number; stroke: string; strokeWidth: number; marker?: boolean };
export type MarkupObj = Base & { kind: "highlight" | "underline" | "strike" | "squiggly"; color: string };
/** BUG-1662: vector symbol (✓ ✗ ● ○ ★ →), see symbols.ts. */
export type SymbolObj = Base & { kind: "symbol"; symbol: SymbolKey; color: string };
export type WhiteoutObj = Base & { kind: "whiteout"; color: string };
export type NoteObj = Base & { kind: "note"; text: string; color: string };
/** BUG-1683: radio (one choice per `group`, `name` is the option value), dropdown (`options`), signature, required. */
export type FieldObj = Base & { kind: "field"; ftype: "text" | "checkbox" | "radio" | "dropdown" | "signature"; name: string; group?: string; options?: string[]; required?: boolean };

/**
 * Edit Text (BUG-1601): an existing line / block of the PDF, re-typed. x, y, w, h is the original box;
 * `lines` are the original baselines (top-left points), `starts` the run start points in PDF user
 * space (used to find and remove the original text in the content stream).
 */
export type TextEditObj = Base & {
  kind: "textedit";
  text: string;
  orig: string;
  lines: number[];
  lineH: number;
  font: FontKey;
  bold: boolean;
  italic: boolean;
  size: number;
  color: string;
  bg: string;
  align: Align;
  rtl: boolean;
  starts: Array<{ x: number; y: number }>;
  /** BUG-1726: left edge of the page's text (a longer right-aligned line never starts left of it). */
  minX?: number;
  /** BUG-1746: right edge of the page's text, and the page width (the line also stays inside the right margin). */
  maxX?: number;
  pageW?: number;
  /** BUG-1703: the detected alignment, so an alignment-only change still counts as an edit. */
  origAlign?: Align;
};

/** BUG-1660: clickable area: a web / mail link (`url`) or a jump to `toPage` (1-based). */
export type LinkObj = Base & { kind: "link"; url?: string; toPage?: number };
/** BUG-1660: document extras saved with the edits. */
export type Bookmark = { title: string; page: number };
export type Attachment = { name: string; bytes: Uint8Array; mime: string };

/** An Edit Text box that changes the page: new text, or (BUG-1703) a new alignment. */
export function editChanged(x: EditObj): x is TextEditObj {
  return x.kind === "textedit" && (x.text !== x.orig || (x.origAlign !== undefined && x.align !== x.origAlign));
}

/** BUG-1703: "start" is the block's own start side (right for Urdu / Arabic). */
export function editAlign(o: Pick<TextEditObj, "align" | "rtl">): "left" | "center" | "right" {
  return o.align === "start" ? (o.rtl ? "right" : "left") : o.align;
}

/** BUG-1726: how far a right-aligned block moves right so its widest line does not start left of the text margin. */
export function rightShift(o: Pick<TextEditObj, "x" | "w" | "minX">, widest: number): number {
  const limit = Math.min(o.x, o.minX ?? o.x);
  return Math.max(0, limit - (o.x + o.w - widest));
}

/**
 * BUG-1726 / 1746: a right-aligned box keeps the original right edge; a wider line moves right (not left of
 * the text margin) and, when it is wider than the space between the margins, the text is made smaller to fit
 * (at most down to 60 %). The right margin is the page's rightmost text or the left margin mirrored.
 */
export function fitRight(o: Pick<TextEditObj, "x" | "w" | "minX" | "maxX" | "pageW">, widest: number): { shift: number; scale: number } {
  const left = Math.min(o.x, o.minX ?? o.x);
  const right = Math.max(o.x + o.w, o.maxX ?? 0, o.pageW && o.minX != null ? o.pageW - o.minX : 0);
  const room = right - left;
  const scale = widest > room && room > 0 ? Math.max(0.6, room / widest) : 1;
  const wd = widest * scale;
  const shift = Math.max(0, left - (o.x + o.w - wd));
  return { shift: Math.min(shift, Math.max(0, right - (o.x + o.w))), scale };
}

export type EditObj = TextEditObj | TextObj | ImageObj | ShapeObj | LineObj | PenObj | MarkupObj | WhiteoutObj | NoteObj | FieldObj | SymbolObj | LinkObj;

/** BUG-1660: only web and mail links are written (no javascript:, file:, data: …). */
export function safeLinkUrl(raw: string | undefined): string | null {
  const t = (raw ?? "").trim();
  if (!t || t.length > 2000 || /[\s<>"]/.test(t)) return null;
  if (/^mailto:[^@\s]+@[^@\s]+$/i.test(t)) return t;
  const withProto = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`;
  try {
    const u = new URL(withProto);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}

export const ATTACH_MAX = { files: 5, bytes: 10 * 1024 * 1024 };
export type EditKind = EditObj["kind"];

/** Existing AcroForm field (PDF Forms). Widget rects in the same top-left point space. */
export type FormFieldInfo = {
  name: string;
  type: "text" | "checkbox" | "radio" | "dropdown" | "list" | "other";
  value: string | boolean;
  options: string[];
  multiline: boolean;
  readOnly: boolean;
  widgets: Array<{ page: number; x: number; y: number; w: number; h: number; option?: string }>;
};

export type FormValues = Record<string, string | boolean>;

/** Compare: highlight boxes per page (top-left point space). */
export type DiffBox = { page: number; x: number; y: number; w: number; h: number };

/** True when the text needs the Arabic-script font (Urdu, Arabic, Persian). */
export const RTL_RE = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
