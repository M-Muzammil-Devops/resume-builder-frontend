"use client";

import { loadPdfJs, type PdfDoc } from "./pdfjs";

/** One text run from pdf.js, in points on the page as the reader sees it (origin top-left). */
export type TextItem = { str: string; x: number; y: number; w: number; h: number; size: number; bold: boolean; font: string; eol: boolean };

const cache = new WeakMap<PdfDoc, Map<number, Promise<TextItem[]>>>();

/**
 * Horizontal text items of a page (vertical / rotated runs are skipped). `withFonts` also resolves
 * the font names (needed to detect bold), which costs a parse of the page's drawing operators.
 */
export function pageText(doc: PdfDoc, n: number, withFonts = false): Promise<TextItem[]> {
  let m = cache.get(doc);
  if (!m) {
    m = new Map();
    cache.set(doc, m);
  }
  const key = withFonts ? -n : n;
  const hit = m.get(key);
  if (hit) return hit;
  const p = (async () => {
    const { Util } = await loadPdfJs();
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    if (withFonts) await page.getOperatorList();
    const tc = await page.getTextContent();
    const out: TextItem[] = [];
    for (const it of tc.items) {
      if (!("str" in it)) continue;
      const tx = Util.transform(vp.transform, it.transform);
      const size = Math.hypot(tx[2], tx[3]);
      if (!size || Math.abs(tx[1]) > size * 0.05) continue;
      let font = it.fontName;
      let bold = false;
      if (withFonts) {
        try {
          const f = page.commonObjs.get(it.fontName) as { name?: string; black?: boolean; bold?: boolean } | undefined;
          font = f?.name || font;
          bold = Boolean(f?.bold || f?.black || /bold|black|heavy|semibold|demi/i.test(font));
        } catch {
          /* font not resolved */
        }
      }
      const w = it.width * vp.scale;
      out.push({ str: it.str, x: tx[4], y: tx[5] - size * 0.86, w, h: size * 1.08, size, bold, font, eol: Boolean(it.hasEOL) });
    }
    page.cleanup();
    return out;
  })();
  m.set(key, p);
  return p;
}

/** Splits text items into words with their own boxes (width shared by character count). */
export function words(items: TextItem[]): Array<{ text: string; x: number; y: number; w: number; h: number }> {
  const out: Array<{ text: string; x: number; y: number; w: number; h: number }> = [];
  for (const it of items) {
    const str = it.str;
    if (!str.trim()) continue;
    const per = it.w / Math.max(1, str.length);
    const re = /\S+/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(str))) out.push({ text: m[0], x: it.x + m.index * per, y: it.y, w: m[0].length * per, h: it.h });
  }
  return out;
}

/** Groups items into lines (same baseline), sorted top to bottom, left to right. */
export function lines(items: TextItem[]): TextItem[][] {
  const sorted = items.filter((i) => i.str.trim()).sort((a, b) => a.y - b.y || a.x - b.x);
  const out: TextItem[][] = [];
  for (const it of sorted) {
    const last = out[out.length - 1];
    const ref = last?.[0];
    if (ref && Math.abs(ref.y + ref.h / 2 - (it.y + it.h / 2)) < Math.min(ref.h, it.h) * 0.5) last.push(it);
    else out.push([it]);
  }
  for (const l of out) l.sort((a, b) => a.x - b.x);
  return out;
}
