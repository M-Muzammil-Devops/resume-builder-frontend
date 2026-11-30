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

type Box = { x: number; y: number; w: number; h: number; stroked: boolean };

/** Bounding boxes of every sub-path the page draws, in top-left points (CTM followed through q / Q / cm). */
export async function pageShapes(doc: PdfDoc, n: number): Promise<Box[]> {
  const { OPS, Util } = await loadPdfJs();
  const page = await doc.getPage(n);
  const vp = page.getViewport({ scale: 1 });
  const ol = await page.getOperatorList();
  const strokes = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const out: Box[] = [];
  let ctm = [1, 0, 0, 1, 0, 0];
  const stack: number[][] = [];
  for (let i = 0; i < ol.fnArray.length && out.length < 4000; i++) {
    const f = ol.fnArray[i];
    const a = ol.argsArray[i] as unknown[];
    if (f === OPS.save) stack.push(ctm);
    else if (f === OPS.restore) ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0];
    else if (f === OPS.transform) ctm = Util.transform(ctm, a as number[]);
    else if (f === OPS.constructPath) {
      const paint = a[0] as number;
      const data = (a[1] as ArrayLike<number>[] | undefined)?.[0];
      if (!data || paint === OPS.endPath) continue;
      const m = Util.transform(vp.transform, ctm);
      let pts: number[][] = [];
      const flush = () => {
        if (pts.length >= 2) {
          const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
          const x = Math.min(...xs), y = Math.min(...ys);
          out.push({ x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y, stroked: strokes.has(paint) });
        }
        pts = [];
      };
      const pt = (x: number, y: number) => pts.push([m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
      for (let k = 0; k < data.length; ) {
        const op = data[k++];
        if (op === 0) { flush(); pt(data[k], data[k + 1]); k += 2; }
        else if (op === 1) { pt(data[k], data[k + 1]); k += 2; }
        else if (op === 2) { pt(data[k + 4], data[k + 5]); k += 6; }
        else if (op === 3) { pt(data[k + 2], data[k + 3]); k += 4; }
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

/** Fields from drawn lines / squares / boxes; `labelled` collects label items that got a field. */
function shapeFields(n: number, W: number, H: number, items: TextItem[], shapes: Box[], used: Set<string>, start: number, labelled: Set<TextItem>): FieldObj[] {
  const out: FieldObj[] = [];
  const text = items.filter((it) => it.str.trim());
  const leftLabel = (x0: number, y: number) =>
    text.filter((it) => it.x + it.w <= x0 + 2 && it.x + it.w >= x0 - 90 && Math.abs(it.y + it.h - y) <= 12).sort((a, b) => b.x + b.w - (a.x + a.w))[0];
  const aboveLabel = (x0: number, y: number) =>
    text.filter((it) => it.y + it.h <= y + 2 && it.y + it.h >= y - 30 && it.x >= x0 - 6 && it.x <= x0 + 60).sort((a, b) => b.y - a.y)[0];
  const seen: Box[] = [];
  const dup = (b: Box) => seen.some((s) => Math.abs(s.x - b.x) < 2 && Math.abs(s.y - b.y) < 2 && Math.abs(s.w - b.w) < 2 && Math.abs(s.h - b.h) < 2);
  for (const b of shapes) {
    if (dup(b)) continue;
    // horizontal line (or a hairline filled rectangle) -> text field on it
    if (b.h <= 1.5 && b.w >= 40 && b.w < 0.8 * W) {
      const y = b.y + b.h;
      const onText = text.some((it) => it.x < b.x + b.w && it.x + it.w > b.x && it.y + it.h <= y + 1 && it.y + it.h >= y - 6);
      const lab = leftLabel(b.x, y);
      if (!lab || onText) continue;
      seen.push(b);
      labelled.add(lab);
      const h = 18;
      out.push({ id: objId(), page: n, kind: "field", ftype: "text", name: slug(lab.str, used, `text_${start + out.length + 1}`), x: b.x, y: y - h, w: b.w, h });
      continue;
    }
    if (!b.stroked || !emptyOf(text, b)) continue;
    // small empty square -> checkbox, named by the text right of it
    if (b.w >= 7 && b.w <= 20 && Math.abs(b.w - b.h) <= 1.5) {
      const right = text.filter((it) => it.x >= b.x + b.w - 1 && it.x <= b.x + b.w + 30 && Math.abs(it.y + it.h / 2 - (b.y + b.h / 2)) <= 8)[0];
      seen.push(b);
      out.push({ id: objId(), page: n, kind: "field", ftype: "checkbox", name: slug(right?.str.trim() || "", used, `checkbox_${start + out.length + 1}`), x: b.x, y: b.y, w: b.w, h: b.h });
      continue;
    }
    // large empty box -> multi-line text field, named by the label above (or left)
    if (b.w >= 100 && b.h >= 36 && b.w < 0.9 * W && b.h < 0.5 * H) {
      const lab = aboveLabel(b.x, b.y) ?? leftLabel(b.x, b.y + 14);
      if (lab) labelled.add(lab);
      seen.push(b);
      out.push({ id: objId(), page: n, kind: "field", ftype: "text", name: slug(lab?.str ?? "", used, `text_${start + out.length + 1}`), x: b.x + 1, y: b.y + 1, w: b.w - 2, h: b.h - 2 });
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
        if (!any && isLast && !labelled.has(it) && /[:：]\s*$/.test(it.str) && W - (it.x + it.w) > 120) {
          const x = it.x + it.w + 6;
          out.push({ id: objId(), page: n, kind: "field", ftype: "text", name: slug(it.str, used, `text_${out.length + 1}`), x, y: it.y + it.h - h, w: Math.min(260, W - x - 36), h });
        }
        label = any ? "" : `${label} ${it.str}`.slice(-60);
      });
    }
  }
  return out;
}
