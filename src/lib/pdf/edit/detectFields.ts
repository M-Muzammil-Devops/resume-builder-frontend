"use client";

/**
 * BUG-1683: finds where a flat (non-fillable) PDF wants answers and proposes form fields:
 * - runs of underscores ("Name: ________") -> text field over the line
 * - box characters (☐ □ ❏ ▢ ◻) or "[ ]" -> checkbox
 * - a label ending with ":" that is the last thing on its line, with empty space after it -> text field
 * - BUG-1723: drawn shapes (vector paths): a horizontal line after / under a label -> text field on the
 *   line, an empty small square -> checkbox, an empty large box -> multi-line text field
 * Names come from the label text. The user reviews / moves / renames them before saving.
 */
import { loadPdfJs, type PdfDoc } from "../pdfjs";
import { lines, pageText, type TextItem } from "../text";
import { objId } from "@/components/pdf/editor/store";
import type { FieldObj } from "./types";

const slug = (t: string, used: Set<string>, fb: string) => {
  const base = t.replace(/[:_\s.]+$/g, "").replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_+|_+$/g, "").slice(0, 40).toLowerCase() || fb;
  let n = base;
  for (let k = 2; used.has(n); k++) n = `${base}_${k}`;
  used.add(n);
  return n;
};

/** Underscores are wider than an average letter: measure the run from its right end (0.556 em, Helvetica / Arial). */
function underSpan(it: { x: number; w: number; size: number; str: string }, at: number, len: number, per: number) {
  const uw = Math.min(per * 1.6, it.size * 0.556);
  const x1 = it.x + it.w - (it.str.length - (at + len)) * per;
  const w = Math.max(30, len * uw);
  return { x: Math.max(it.x, x1 - w), w };
}

/** `curves` / `segs`: path segments (icons are curvy); `dark`: drawn in a text-like dark colour. */
type Box = { x: number; y: number; w: number; h: number; stroked: boolean; curves: number; segs: number; dark: boolean };

/** pdf.js 6 gives colours as "#rrggbb"; older builds as 0-255 numbers. */
function darkOf(a: unknown[]): boolean {
  let rgb: number[];
  if (typeof a[0] === "string" && /^#[0-9a-f]{6}$/i.test(a[0])) rgb = [1, 3, 5].map((i) => parseInt((a[0] as string).slice(i, i + 2), 16));
  else rgb = (a as number[]).slice(0, 3).map((v) => (v <= 1 ? v * 255 : v));
  return rgb.length === 3 && Math.max(...rgb) < 0x70;
}

/** Bounding boxes of every sub-path the page draws, in top-left points (CTM followed through q / Q / cm). */
export async function pageShapes(doc: PdfDoc, n: number): Promise<Box[]> {
  const { OPS, Util } = await loadPdfJs();
  const page = await doc.getPage(n);
  const vp = page.getViewport({ scale: 1 });
  const ol = await page.getOperatorList();
  const strokes = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const out: Box[] = [];
  let ctm = [1, 0, 0, 1, 0, 0];
  let fillDark = true, strokeDark = true;
  const stack: [number[], boolean, boolean][] = [];
  for (let i = 0; i < ol.fnArray.length && out.length < 4000; i++) {
    const f = ol.fnArray[i];
    const a = ol.argsArray[i] as unknown[];
    if (f === OPS.save) stack.push([ctm, fillDark, strokeDark]);
    else if (f === OPS.restore) [ctm, fillDark, strokeDark] = stack.pop() ?? [[1, 0, 0, 1, 0, 0], true, true];
    else if (f === OPS.transform) ctm = Util.transform(ctm, a as number[]);
    else if (f === OPS.setFillRGBColor) fillDark = darkOf(a);
    else if (f === OPS.setStrokeRGBColor) strokeDark = darkOf(a);
    else if (f === OPS.setFillGray) fillDark = Number(a[0]) < 0.45;
    else if (f === OPS.setStrokeGray) strokeDark = Number(a[0]) < 0.45;
    else if (f === OPS.constructPath) {
      const paint = a[0] as number;
      const data = (a[1] as ArrayLike<number>[] | undefined)?.[0];
      if (!data || paint === OPS.endPath) continue;
      const m = Util.transform(vp.transform, ctm);
      let pts: number[][] = [];
      let curves = 0;
      const flush = () => {
        if (pts.length >= 2) {
          const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
          const x = Math.min(...xs), y = Math.min(...ys);
          const stroked = strokes.has(paint);
          out.push({ x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y, stroked, curves, segs: pts.length - 1, dark: stroked ? strokeDark : fillDark });
        }
        pts = [];
        curves = 0;
      };
      const pt = (x: number, y: number) => pts.push([m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
      for (let k = 0; k < data.length; ) {
        const op = data[k++];
        if (op === 0) { flush(); pt(data[k], data[k + 1]); k += 2; }
        else if (op === 1) { pt(data[k], data[k + 1]); k += 2; }
        else if (op === 2) { pt(data[k + 4], data[k + 5]); k += 6; curves++; }
        else if (op === 3) { pt(data[k + 2], data[k + 3]); k += 4; curves++; }
        else if (op === 4) continue;
        else break;
      }
      flush();
    }
  }
  return out;
}

const emptyOf = (items: TextItem[], b: { x: number; y: number; w: number; h: number }) =>
  !items.some((it) => it.str.trim() && it.x + it.w / 2 > b.x && it.x + it.w / 2 < b.x + b.w && it.y + it.h / 2 > b.y && it.y + it.h / 2 < b.y + b.h);

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;
type Label = { str: string; x: number; y: number; w: number; h: number; rtl: boolean; parts: TextItem[] };

/** BUG-1743: Chrome / Type3 PDFs give Urdu as one item per letter: join neighbours on a line into one label. */
function labelsOf(items: TextItem[]): Label[] {
  const out: Label[] = [];
  const sorted = items.filter((it) => it.str.trim()).sort((a, b) => a.y + a.h - (b.y + b.h) || a.x - b.x);
  for (const it of sorted) {
    const rtl = RTL.test(it.str);
    const prev = out.find((l) => l.rtl === rtl && Math.abs(l.y + l.h - (it.y + it.h)) <= 2 && it.x >= l.x + l.w - 1 && it.x - (l.x + l.w) <= 0.35 * Math.max(l.h, it.h));
    if (prev) {
      const gap = it.x - (prev.x + prev.w) > 0.15 * it.h ? " " : "";
      prev.str = rtl ? it.str + gap + prev.str : prev.str + gap + it.str;
      prev.w = it.x + it.w - prev.x;
      prev.h = Math.max(prev.h, it.h);
      prev.parts.push(it);
    } else out.push({ str: it.str, x: it.x, y: it.y, w: it.w, h: it.h, rtl, parts: [it] });
  }
  return out;
}

const hLine = (b: Box) => b.h <= 1.5 && b.w >= 8;
const vLine = (b: Box) => b.w <= 1.5 && b.h >= 8;
/** BUG-1742: a line that meets a perpendicular line is a table / frame border, not an answer line. */
const inGrid = (b: Box, shapes: Box[]) =>
  hLine(b)
    ? shapes.some((v) => vLine(v) && v.x >= b.x - 2 && v.x <= b.x + b.w + 2 && v.y <= b.y + b.h + 2 && v.y + v.h >= b.y - 2)
    : vLine(b) && shapes.some((h) => hLine(h) && h.x <= b.x + 2 && h.x + h.w >= b.x - 2 && h.y >= b.y - 2 && h.y <= b.y + b.h + 2);
/** BUG-1742: icons (phone, mail ...) are small curvy paths, often with more paths inside; checkboxes are plain squares. */
const plainSquare = (b: Box, shapes: Box[]) =>
  b.w >= 8 && b.w <= 20 && Math.abs(b.w - b.h) <= 1.5 && (b.curves === 0 || (b.curves <= 4 && b.segs <= 8)) &&
  !shapes.some((o) => o !== b && o.w < b.w - 1 && o.x + o.w / 2 > b.x && o.x + o.w / 2 < b.x + b.w && o.y + o.h / 2 > b.y && o.y + o.h / 2 < b.y + b.h);

/** Fields from drawn lines / squares / boxes; `labelled` collects label items that got a field. */
function shapeFields(n: number, W: number, H: number, items: TextItem[], shapes: Box[], used: Set<string>, start: number, labelled: Set<TextItem>): FieldObj[] {
  const out: FieldObj[] = [];
  const text = items.filter((it) => it.str.trim());
  const labels = labelsOf(text);
  const onBase = (l: Label, y: number) => Math.abs(l.y + l.h - y) <= 12;
  // BUG-1742: the label sits close to the line (not a heading far to the left)
  const leftLabel = (x0: number, y: number) =>
    labels.filter((l) => !l.rtl && l.x + l.w <= x0 + 2 && l.x + l.w >= x0 - 60 && onBase(l, y)).sort((a, b) => b.x + b.w - (a.x + a.w))[0];
  // BUG-1743: an Urdu label is right of its line
  const rightLabel = (x1: number, y: number) =>
    labels.filter((l) => l.rtl && l.x >= x1 - 2 && l.x <= x1 + 60 && onBase(l, y)).sort((a, b) => a.x - b.x)[0];
  const aboveLabel = (x0: number, y: number) =>
    labels.filter((l) => l.y + l.h <= y + 2 && l.y + l.h >= y - 30 && l.x >= x0 - 6 && l.x <= x0 + 60).sort((a, b) => b.y - a.y)[0];
  const markUsed = (l: Label | undefined) => l?.parts.forEach((p) => labelled.add(p));
  // letters lost in the PDF (BUG-1744): a garbled name is worse than "text_3"; the user can rename it
  const nameOf = (l: Label | undefined) => (l && !l.parts.some((p) => p.lossy) ? l.str : "");
  const seen: Box[] = [];
  const dup = (b: Box) => seen.some((s) => Math.abs(s.x - b.x) < 2 && Math.abs(s.y - b.y) < 2 && Math.abs(s.w - b.w) < 2 && Math.abs(s.h - b.h) < 2);
  for (const b of shapes) {
    if (dup(b)) continue;
    // horizontal line (or a hairline filled rectangle) -> text field on it
    if (b.h <= 1.5 && b.w >= 40 && b.w < 0.8 * W) {
      if (inGrid(b, shapes)) continue;
      const y = b.y + b.h;
      const onText = text.some((it) => it.x < b.x + b.w && it.x + it.w > b.x && it.y + it.h <= y + 1 && it.y + it.h >= y - 6);
      const lab = leftLabel(b.x, y) ?? rightLabel(b.x + b.w, y);
      // BUG-1742: a pale rule after a heading is decoration; an answer line is dark or follows "Label:"
      if (!lab || onText || (!b.dark && !/[:：]\s*$/.test(lab.str))) continue;
      seen.push(b);
      markUsed(lab);
      const h = 18;
      out.push({ id: objId(), page: n, kind: "field", ftype: "text", name: slug(nameOf(lab), used, `text_${start + out.length + 1}`), x: b.x, y: y - h, w: b.w, h });
      continue;
    }
    if (!b.stroked || !emptyOf(text, b)) continue;
    // small empty square -> checkbox, named by the text right of it (left of it for Urdu)
    if (b.w >= 7 && b.w <= 20 && Math.abs(b.w - b.h) <= 1.5) {
      if (!plainSquare(b, shapes)) continue;
      const mid = (l: Label) => Math.abs(l.y + l.h / 2 - (b.y + b.h / 2)) <= 8;
      const lab = labels.filter((l) => !l.rtl && l.x >= b.x + b.w - 1 && l.x <= b.x + b.w + 30 && mid(l))[0] ??
        labels.filter((l) => l.rtl && l.x + l.w <= b.x + 1 && l.x + l.w >= b.x - 30 && mid(l))[0];
      markUsed(lab);
      seen.push(b);
      out.push({ id: objId(), page: n, kind: "field", ftype: "checkbox", name: slug(nameOf(lab).trim(), used, `checkbox_${start + out.length + 1}`), x: b.x, y: b.y, w: b.w, h: b.h });
      continue;
    }
    // large empty box -> multi-line text field, named by the label above (or left)
    if (b.w >= 100 && b.h >= 36 && b.w < 0.9 * W && b.h < 0.5 * H) {
      const lab = aboveLabel(b.x, b.y) ?? leftLabel(b.x, b.y + 14);
      markUsed(lab);
      seen.push(b);
      out.push({ id: objId(), page: n, kind: "field", ftype: "text", name: slug(nameOf(lab), used, `text_${start + out.length + 1}`), x: b.x + 1, y: b.y + 1, w: b.w - 2, h: b.h - 2 });
    }
  }
  return out;
}

export async function detectFields(doc: PdfDoc, pageW: (n: number) => Promise<number>): Promise<FieldObj[]> {
  const out: FieldObj[] = [];
  const used = new Set<string>();
  for (let n = 1; n <= doc.numPages; n++) {
    const W = await pageW(n);
    const items = await pageText(doc, n);
    const H = (await doc.getPage(n)).getViewport({ scale: 1 }).height;
    const labelled = new Set<TextItem>();
    let shapes: Box[] = [];
    try { shapes = await pageShapes(doc, n); } catch { shapes = []; }
    out.push(...shapeFields(n, W, H, items, shapes, used, out.length, labelled));
    // BUG-1742: "Table:" right above a bordered table is a caption, not a question
    const grid = shapes.filter((b) => inGrid(b, shapes));
    const caption = (it: TextItem) => grid.some((g) => g.y >= it.y + it.h - 2 && g.y <= it.y + it.h + 30 && g.x < it.x + 300 && g.x + g.w > it.x);
    for (const line of lines(items)) {
      let label = "";
      line.forEach((it, idx) => {
        const per = it.w / Math.max(1, it.str.length);
        const h = Math.max(14, Math.min(26, it.h));
        let m: RegExpExecArray | null;
        const under = /_{4,}/g;
        let any = false;
        while ((m = under.exec(it.str))) {
          any = true;
          const before = (label + " " + it.str.slice(0, m.index)).trim();
          out.push({ id: objId(), page: n, kind: "field", ftype: "text", name: slug(before.split(/\s{2,}|_{2,}/).pop() || "", used, `text_${out.length + 1}`), ...underSpan(it, m.index, m[0].length, per), y: it.y + it.h - h, h });
        }
        const box = /[☐□❏▢◻]|\[\s\]/g;
        while ((m = box.exec(it.str))) {
          any = true;
          const s = Math.max(10, Math.min(16, it.size));
          const after = it.str.slice(m.index + m[0].length).trim() || line[idx + 1]?.str.trim() || "";
          out.push({ id: objId(), page: n, kind: "field", ftype: "checkbox", name: slug(after, used, `checkbox_${out.length + 1}`), x: it.x + m.index * per, y: it.y + (it.h - s) / 2, w: s, h: s });
        }
        const isLast = idx === line.length - 1;
        if (!any && isLast && !labelled.has(it) && /[:：]\s*$/.test(it.str) && W - (it.x + it.w) > 120 && !caption(it)) {
          const x = it.x + it.w + 6;
          out.push({ id: objId(), page: n, kind: "field", ftype: "text", name: slug(it.str, used, `text_${out.length + 1}`), x, y: it.y + it.h - h, w: Math.min(260, W - x - 36), h });
        }
        label = any ? "" : `${label} ${it.str}`.slice(-60);
      });
    }
  }
  return out;
}
