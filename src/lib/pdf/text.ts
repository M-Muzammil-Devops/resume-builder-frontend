"use client";

import { loadPdfJs, type PdfDoc } from "./pdfjs";
import { glyphStream, letterSpaced, respace, shownStrings } from "./edit/textblocks";

/** One text run from pdf.js, in points on the page as the reader sees it (origin top-left). */
export type TextItem = { str: string; x: number; y: number; w: number; h: number; size: number; bold: boolean; font: string; eol: boolean; lossy?: boolean };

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
    let ol = withFonts ? await page.getOperatorList() : null;
    const tc = await page.getTextContent();
    // BUG-1745: letter-spaced text (e.g. "S U M M A RY" headings) gets its real words from the text operators.
    let shown: string[] | null = null;
    const fixSpaced = async (str: string) => {
      // BUG-1761 / 1780: capital headings count too when pdf.js already merged some letters ("K E Y",
      // "AWA R D S", "L A N G UAG E S"): pieces of 1-3 capitals, at least half of them single letters.
      // The words then come from the glyph positions (respace against the glyph stream).
      const caps = str.trim().split(/ +/);
      const capsSpaced = caps.length >= 3 && caps.every((x) => /^[\p{Lu}\d&]{1,3}$/u.test(x)) && caps.filter((x) => [...x].length === 1).length * 2 >= caps.length;
      if (!letterSpaced(str) && !capsSpaced) return str;
      if (!shown) {
        ol ??= await page.getOperatorList();
        const { OPS } = await loadPdfJs();
        // Chrome draws every glyph as its own operator, so the word gaps only show in the glyph positions:
        // the glyph stream puts a space at every gap much wider than the letter gap (BUG-1761).
        const fontScale = (id: string) => {
          try {
            const m = (page.commonObjs.get(id) as { fontMatrix?: number[] } | undefined)?.fontMatrix;
            return m && Number.isFinite(m[0]) && m[0] > 0 ? m[0] : 0.001;
          } catch {
            return 0.001;
          }
        };
        shown = [...shownStrings(ol, OPS), glyphStream(ol, OPS, fontScale)];
      }
      const r = respace(str, shown);
      // no operator match: wider gaps (2+ spaces) are word breaks, single spaces are letter spacing
      return r !== str ? r : str.trim().split(/ {2,}/).map((w) => w.replace(/ /g, "")).join(" ");
    };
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
      // BUG-1744: presentation forms (shaped Urdu / Arabic) and ligatures -> base letters (only those: ™ © ½ stay as they are); unmapped glyphs (NUL) dropped
      const str = (await fixSpaced(it.str)).replace(/[\uFB00-\uFB06\uFB50-\uFDFF\uFE70-\uFEFF]+/g, (m) => m.normalize("NFKC")).replace(/\u0000/g, "");
      out.push({ str, x: tx[4], y: tx[5] - size * 0.86, w, h: size * 1.08, size, bold, font, eol: Boolean(it.hasEOL), ...(str.length < it.str.length * 0.8 && /\u0000/.test(it.str) ? { lossy: true } : {}) });
    }
    // BUG-1744 / 1743: a glyph run that could not be read (NUL only) makes its neighbours on the line unreliable too
    const lost = out.filter((it) => it.lossy && !it.str.trim());
    for (const it of out) {
      if (it.lossy || !it.str.trim()) continue;
      if (lost.some((l) => Math.abs(l.y + l.h - (it.y + it.h)) <= it.size * 0.3 && l.x <= it.x + it.w + it.size * 1.5 && l.x + l.w >= it.x - it.size * 1.5)) it.lossy = true;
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
