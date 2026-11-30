"use client";

/**
 * BUG-1683: finds where a flat (non-fillable) PDF wants answers and proposes form fields:
 * - runs of underscores ("Name: ________") -> text field over the line
 * - box characters (☐ □ ❏ ▢ ◻) or "[ ]" -> checkbox
 * - a label ending with ":" that is the last thing on its line, with empty space after it -> text field
 * Names come from the label text. The user reviews / moves / renames them before saving.
 */
import type { PdfDoc } from "../pdfjs";
import { lines, pageText } from "../text";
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

export async function detectFields(doc: PdfDoc, pageW: (n: number) => Promise<number>): Promise<FieldObj[]> {
  const out: FieldObj[] = [];
  const used = new Set<string>();
  for (let n = 1; n <= doc.numPages; n++) {
    const W = await pageW(n);
    for (const line of lines(await pageText(doc, n))) {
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
        if (!any && isLast && /[:：]\s*$/.test(it.str) && W - (it.x + it.w) > 120) {
          const x = it.x + it.w + 6;
          out.push({ id: objId(), page: n, kind: "field", ftype: "text", name: slug(it.str, used, `text_${out.length + 1}`), x, y: it.y + it.h - h, w: Math.min(260, W - x - 36), h });
        }
        label = any ? "" : `${label} ${it.str}`.slice(-60);
      });
    }
  }
  return out;
}
