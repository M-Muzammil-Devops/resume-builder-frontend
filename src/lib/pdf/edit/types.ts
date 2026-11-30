/**
 * Editor objects (Edit PDF, Sign PDF, PDF Forms). Coordinates are PDF points on the page as the
 * reader sees it (rotation applied), origin top-left. `page` is 1-based.
 */
export type FontKey = "sans" | "serif" | "mono";
/** "start" = the paragraph's start side (left for Latin, right for Urdu / Arabic); the rest are physical (BUG-1703). */
export type Align = "start" | "left" | "center" | "right";

type Base = { id: string; page: number; x: number; y: number; w: number; h: number; opacity?: number };

export type TextObj = Base & { kind: "text"; text: string; font: FontKey; size: number; color: string; bold: boolean; align: Align; bg?: string | null };
export type ImageObj = Base & { kind: "image"; src: string; mime: "image/png" | "image/jpeg"; role?: "signature" | "image" };
export type ShapeObj = Base & { kind: "rect" | "ellipse"; stroke: string; fill: string | null; strokeWidth: number };
/** Line / arrow from (x, y) to (x + w, y + h); w and h may be negative. */
export type LineObj = Base & { kind: "line" | "arrow"; stroke: string; strokeWidth: number };
/** Freehand: points relative to (x, y), scaled by w/bw and h/bh when the box is resized. */
export type PenObj = Base & { kind: "pen"; points: number[]; bw: number; bh: number; stroke: string; strokeWidth: number };
export type MarkupObj = Base & { kind: "highlight" | "underline" | "strike"; color: string };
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
};

export type EditObj = TextEditObj | TextObj | ImageObj | ShapeObj | LineObj | PenObj | MarkupObj | WhiteoutObj | NoteObj | FieldObj;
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
