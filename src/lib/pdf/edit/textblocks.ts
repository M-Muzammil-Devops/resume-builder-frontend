/**
 * Edit Text (BUG-1601): finds the existing text of a page with pdf.js getTextContent and groups the
 * runs into editable lines / blocks (iLovePDF style). Pure grouping is in `groupRuns` (unit-tested);
 * `detectBlocks` adds font names (commonObjs) and colours sampled from a page render.
 */
import type { Align, FontKey, TextEditObj } from "./types";
import { RTL_RE } from "./types";

/** One pdf.js text run in visual top-left points, plus its start point in PDF user space. */
export type Run = {
  str: string;
  x: number;
  w: number;
  base: number;
  asc: number;
  desc: number;
  size: number;
  font: FontKey;
  bold: boolean;
  italic: boolean;
  fontName: string;
  ux: number;
  uy: number;
};

export type Block = Omit<TextEditObj, "id" | "text" | "color" | "bg"> & { key: string; color: string; bg: string };

/** Closest of our three faces for a PDF font name / pdf.js family. */
export function classifyFont(name: string, family = ""): { font: FontKey; bold: boolean; italic: boolean } {
  const n = name.replace(/^[A-Z]{6}\+/, "");
  const mono = /courier|mono|consol|menlo|inconsolata|code/i.test(n) || /monospace/i.test(family);
  const serif = !mono && (/times|georgia|garamond|cambria|serif|roman|minion|palatino|book ?antiqua|baskerville|tinos|caladea|bitter|gelasio|volkhov|merriweather|playfair|pt ?serif/i.test(n.replace(/sans/gi, "")) || (/^serif$/i.test(family) && !/sans/i.test(n)));
  return {
    font: mono ? "mono" : serif ? "serif" : "sans",
    bold: /bold|black|heavy|semibold|demi|extrabold|\bsb\b|,b$/i.test(n),
    italic: /italic|oblique|,i$|-it$/i.test(n),
  };
}

/**
 * BUG-1725: text drawn with character spacing (Tc) comes from pdf.js as "Q A - S p a c e d" (its
 * tracking-space rule adds a space after every glyph), so real word gaps are lost. `letterSpaced` spots
 * such runs; `respace` takes the real text (real space glyphs) from the page's showText operators.
 */
export function letterSpaced(str: string): boolean {
  const t = str.trim().split(/ +/);
  // BUG-1745: a kerned pair can stay together ("S U M M A RY")
  return t.length >= 4 && t.every((x) => [...x].length <= 2) && t.filter((x) => [...x].length === 1).length >= t.length * 0.75;
}

export function respace(str: string, shown: string[]): string {
  const letters = str.replace(/\s+/g, "");
  if (!letters) return str;
  for (const s of shown) {
    const chars = [...s];
    const keep: number[] = []; // index in s of every non-space char
    chars.forEach((c, i) => { if (!/\s/.test(c)) keep.push(i); });
    const flat = keep.map((i) => chars[i]).join("");
    const at = flat.indexOf(letters);
    if (at < 0) continue;
    const from = keep[at];
    const to = keep[at + [...letters].length - 1];
    return chars.slice(from, to + 1).join("").replace(/\s+/g, " ");
  }
  return str;
}

/** Text of every showText / showSpacedText operator (TJ gaps over 0.2 em count as a space). */
export function shownStrings(ol: { fnArray: number[]; argsArray: unknown[][] }, ops: { showText: number; showSpacedText: number }): string[] {
  const out: string[] = [];
  for (let i = 0; i < ol.fnArray.length; i++) {
    if (ol.fnArray[i] !== ops.showText && ol.fnArray[i] !== ops.showSpacedText) continue;
    const glyphs = (ol.argsArray[i]?.[0] ?? []) as Array<number | { unicode?: string; isSpace?: boolean } | null>;
    let t = "";
    for (const g of glyphs) {
      if (typeof g === "number") { if (g < -200 && !/\s$/.test(t)) t += " "; continue; }
      if (g) t += g.isSpace ? " " : g.unicode ?? "";
    }
    if (t.trim()) out.push(t);
  }
  return out;
}

/**
 * BUG-1761: the page's glyphs in drawing order, with a space wherever a word gap is: a space glyph, a TJ gap,
 * or a glyph-to-glyph gap (from the x positions: moveText / TJ step minus the glyph advance) much wider than the
 * typical letter gap of that text object. Chrome / Skia draws every glyph on its own, so this is the only
 * place where "K E Y AC H I E V E M E N T S" still shows the gap between KEY and ACHIEVEMENTS.
 */
export function glyphStream(
  ol: { fnArray: number[]; argsArray: unknown[][] },
  ops: { showText: number; showSpacedText: number; moveText: number; setFont: number; setTextMatrix: number; beginText: number; endText: number; setCharSpacing: number },
  /** glyph-space to text-space factor of a font (fontMatrix[0]; 0.001 except Type3 fonts) */
  fontScale: (id: string) => number = () => 0.001,
): string {
  let out = "";
  let size = 10, tc = 0, fm = 0.001;
  type G = { c: string; gap: number };
  let obj: G[] = [];
  let pending = 0; // advance of the glyphs since the last position change
  const flush = () => {
    if (!obj.length) return;
    const gaps = obj.map((g) => g.gap).filter((g) => Number.isFinite(g) && g > -size).sort((a, b) => a - b);
    const typical = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0;
    const wide = Math.max(typical + size * 0.2, typical * 2.5);
    let t = "";
    for (const g of obj) {
      t += g.c;
      if (/\s$/.test(t)) continue;
      if (Number.isFinite(g.gap) && g.gap > wide) t += " ";
    }
    out += (out && !/\s$/.test(out) ? " " : "") + t.replace(/\s+/g, " ").trim() + " ";
    obj = [];
  };
  for (let i = 0; i < ol.fnArray.length; i++) {
    const f = ol.fnArray[i], a = ol.argsArray[i] ?? [];
    if (f === ops.beginText || f === ops.endText || f === ops.setTextMatrix) { flush(); pending = 0; continue; }
    if (f === ops.setFont) { size = Math.abs(Number(a[1]) || size); fm = fontScale(String(a[0])) || 0.001; continue; }
    if (f === ops.setCharSpacing) { tc = Number(a[0]) || 0; continue; }
    if (f === ops.moveText) {
      const dx = Number(a[0]) || 0, dy = Number(a[1]) || 0;
      if (Math.abs(dy) > size * 0.5) { flush(); pending = 0; continue; }
      if (obj.length) obj[obj.length - 1].gap = dx - pending;
      pending = 0;
      continue;
    }
    if (f !== ops.showText && f !== ops.showSpacedText) continue;
    const glyphs = (a[0] ?? []) as Array<number | { unicode?: string; isSpace?: boolean; width?: number } | null>;
    for (const g of glyphs) {
      if (typeof g === "number") {
        const k = (-g / 1000) * size;
        if (obj.length) obj[obj.length - 1].gap = (Number.isFinite(obj[obj.length - 1].gap) ? obj[obj.length - 1].gap : 0) + k;
        pending += k;
        continue;
      }
      if (!g) continue;
      const adv = (g.width ?? 0) * fm * size + tc;
      // the glyph's own text wins: in some Type3 fonts a letter sits on code 32 and pdf.js flags it isSpace
      obj.push({ c: g.unicode ? g.unicode : g.isSpace ? " " : "", gap: NaN });
      pending += adv;
      if (obj.length > 1 && !Number.isFinite(obj[obj.length - 2].gap)) obj[obj.length - 2].gap = 0;
    }
  }
  flush();
  return out;
}

const NUMERIC = /^[\s\d.,:;()+\-−%$€£¥₹#/*]*(pkr|rs\.?|usd|eur)?[\s\d.,:;()+\-−%$€£¥₹#/*]*$/i;

/** Groups runs into lines (same baseline, small gaps, same style) and lines into blocks (paragraphs). */
export function groupRuns(runs: Run[], page: number): Block[] {
  const fin = (v: number) => Number.isFinite(v);
  const rs = runs.filter((r) => r.str.length && r.size > 0.5 && [r.x, r.w, r.base, r.asc, r.desc, r.size].every(fin)).sort((a, b) => a.base - b.base || a.x - b.x);
  type Line = { runs: Run[]; text: string; x0: number; x1: number; base: number; asc: number; desc: number; size: number; style: string };
  const lines: Line[] = [];
  const open: Line[] = [];
  for (const r of rs) {
    // pdf.js adds whitespace runs that bridge table columns: they never join or widen a line.
    if (!r.str.trim()) continue;
    const style = `${r.font}|${r.bold}|${r.italic}`;
    let into: Line | null = null;
    for (const l of open) {
      if (Math.abs(l.base - r.base) > Math.max(0.6, 0.22 * Math.min(l.size, r.size))) continue;
      if (Math.abs(l.size - r.size) > 0.2 * Math.max(l.size, r.size)) continue;
      // BUG-1702: Urdu / Arabic lines are often written with several fonts (e.g. LibreOffice: DejaVu
      // for letters, FreeSerif for ہ / ے) and out of visual order: such runs on one baseline are one line.
      const rtlJoin = RTL_RE.test(l.text) || RTL_RE.test(r.str);
      if (l.style !== style && !rtlJoin) continue;
      const gap = r.x - l.x1;
      if (gap > 0.9 * Math.max(l.size, r.size) || gap < -0.6 * r.size) continue;
      into = l;
      break;
    }
    if (into) {
      const gap = r.x - into.x1;
      if (gap > 0.18 * r.size && !/\s$/.test(into.text) && !/^\s/.test(r.str)) into.text += " ";
      into.text += r.str;
      into.runs.push(r);
      into.x1 = Math.max(into.x1, r.x + r.w);
      into.asc = Math.max(into.asc, r.asc);
      into.desc = Math.max(into.desc, r.desc);
    } else {
      const l: Line = { runs: [r], text: r.str, x0: r.x, x1: r.x + r.w, base: r.base, asc: r.asc, desc: r.desc, size: r.size, style };
      lines.push(l);
      open.push(l);
      // lines far above can't take new runs any more
      while (open.length > 40) open.shift();
    }
  }
  // Right-to-left lines: runs in visual right-to-left order (logical order for Urdu / Arabic), the
  // style of the longest run.
  for (const l of lines) {
    if (!RTL_RE.test(l.text)) continue;
    const rtlChars = (l.text.match(new RegExp(RTL_RE.source, "g")) || []).length;
    const latin = (l.text.match(/[A-Za-z]/g) || []).length;
    const sorted = rtlChars >= latin ? [...l.runs].sort((a, b) => b.x + b.w - (a.x + a.w)) : [...l.runs].sort((a, b) => a.x - b.x);
    let text = "";
    let prev: Run | null = null;
    for (const r of sorted) {
      if (prev) {
        const gap = rtlChars >= latin ? prev.x - (r.x + r.w) : r.x - (prev.x + prev.w);
        if (gap > 0.18 * r.size && !/\s$/.test(text) && !/^\s/.test(r.str)) text += " ";
      }
      text += r.str;
      prev = r;
    }
    l.text = text;
    const longest = [...l.runs].sort((a, b) => b.str.length - a.str.length)[0];
    l.style = `${longest.font}|${longest.bold}|${longest.italic}`;
  }
  const real = lines.filter((l) => l.text.trim());
  // Paragraphs: same style + size, same left edge, regular line step of 1.0-1.75 em.
  type B = { lines: Line[] };
  const blocks: B[] = [];
  const used = new Set<Line>();
  const byBase = [...real].sort((a, b) => a.base - b.base);
  for (const l of byBase) {
    if (used.has(l)) continue;
    const b: B = { lines: [l] };
    used.add(l);
    let last = l;
    for (;;) {
      const step = b.lines.length > 1 ? b.lines[1].base - b.lines[0].base : 0;
      const next = byBase.find(
        (m) =>
          !used.has(m) &&
          m.style === last.style &&
          Math.abs(m.size - last.size) < 0.06 * last.size &&
          Math.abs(m.x0 - l.x0) < Math.max(1.5, 0.2 * l.size) &&
          m.base - last.base >= 1.0 * last.size &&
          m.base - last.base <= 1.75 * last.size &&
          (!step || Math.abs(m.base - last.base - step) < 0.15 * last.size) &&
          RTL_RE.test(m.text) === RTL_RE.test(l.text) &&
          !NUMERIC.test(m.text.trim()) &&
          !NUMERIC.test(l.text.trim())
      );
      if (!next) break;
      b.lines.push(next);
      used.add(next);
      last = next;
    }
    blocks.push(b);
  }
  const minX = Math.min(...blocks.flatMap((b) => b.lines.map((l) => l.x0)));
  const maxX = Math.max(...blocks.flatMap((b) => b.lines.map((l) => l.x1)));
  return blocks.map((b, i) => {
    const ls = b.lines;
    const x0 = Math.min(...ls.map((l) => l.x0));
    const x1 = Math.max(...ls.map((l) => l.x1));
    const size = ls[0].size;
    const top = ls[0].base - ls[0].asc;
    const bottom = ls[ls.length - 1].base + ls[ls.length - 1].desc;
    // Arabic presentation forms (from PDFs with shaped text) -> base letters; drop NULs of unmapped glyphs.
    const text = ls.map((l) => l.text.replace(/\s+$/, "")).join("\n").normalize("NFKC").replace(/\u0000/g, "");
    const rtl = RTL_RE.test(text);
    const lefts = ls.map((l) => l.x0);
    const rights = ls.map((l) => l.x1);
    const spread = (v: number[]) => Math.max(...v) - Math.min(...v);
    let align: Align = "left";
    if (ls.length === 1) align = rtl || NUMERIC.test(text.trim()) ? "right" : "left";
    else if (spread(lefts) > 2 && spread(rights) <= 2) align = "right";
    else if (spread(lefts) > 2 && spread(ls.map((l) => (l.x0 + l.x1) / 2)) <= 2) align = "center";
    else if (rtl) align = "right";
    const [font, bold, italic] = ls[0].style.split("|");
    const step = ls.length > 1 ? (ls[ls.length - 1].base - ls[0].base) / (ls.length - 1) : size * 1.2;
    return {
      key: `${page}:${i}:${Math.round(x0)}:${Math.round(top)}`,
      kind: "textedit" as const,
      page,
      x: x0,
      y: top,
      w: Math.max(1, x1 - x0),
      h: Math.max(1, bottom - top),
      orig: text,
      lines: ls.map((l) => l.base),
      lineH: step,
      font: font as FontKey,
      bold: bold === "true",
      italic: italic === "true",
      size,
      color: "#000000",
      bg: "#ffffff",
      align,
      rtl,
      starts: ls.flatMap((l) => l.runs.filter((r) => r.str.trim()).map((r) => ({ x: r.ux, y: r.uy }))),
      minX,
      maxX,
    };
  });
}

// ---------------------------------------------------------------- browser side

type PdfDoc = import("pdfjs-dist").PDFDocumentProxy;

const cache = new WeakMap<PdfDoc, Map<number, Promise<Block[]>>>();

/** Text blocks of one page, with sampled text / background colours. Cached per document. */
export function detectBlocks(doc: PdfDoc, n: number): Promise<Block[]> {
  let m = cache.get(doc);
  if (!m) {
    m = new Map();
    cache.set(doc, m);
  }
  const hit = m.get(n);
  if (hit) return hit;
  const p = (async () => {
    const { loadPdfJs, renderPage } = await import("../pdfjs");
    const { Util, OPS } = await loadPdfJs();
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    const ol = await page.getOperatorList();
    const tc = await page.getTextContent();
    let shown: string[] | null = null;
    const runs: Run[] = [];
    for (const it of tc.items) {
      if (!("str" in it) || !it.str) continue;
      const tx = Util.transform(vp.transform, it.transform);
      const size = Math.hypot(tx[2], tx[3]);
      if (!size || Math.abs(tx[1]) > size * 0.05 || tx[0] < 0) continue;
      const st = tc.styles[it.fontName] as { ascent?: number; descent?: number; fontFamily?: string } | undefined;
      let name = it.fontName;
      try {
        const f = page.commonObjs.get(it.fontName) as { name?: string; bold?: boolean; black?: boolean; italic?: boolean } | undefined;
        name = f?.name || name;
        const c = classifyFont(name, st?.fontFamily);
        let str = it.str;
        if (letterSpaced(str)) str = respace(str, (shown ??= shownStrings(ol, OPS)));
        runs.push({
          str,
          x: tx[4],
          w: it.width * vp.scale,
          base: tx[5],
          asc: Math.max(0.5, Math.min(1.2, Number.isFinite(st?.ascent) ? st!.ascent! : 0.8)) * size,
          desc: Math.max(0.1, Math.min(0.5, Math.abs(Number.isFinite(st?.descent) ? st!.descent! : -0.2))) * size,
          size,
          font: c.font,
          bold: c.bold || Boolean(f?.bold || f?.black),
          italic: c.italic || Boolean(f?.italic),
          fontName: name,
          ux: it.transform[4],
          uy: it.transform[5],
        });
      } catch {
        /* font not resolved: skip the run */
      }
    }
    const blocks = groupRuns(runs, n);
    for (const b of blocks) b.pageW = vp.width; // BUG-1746
    if (blocks.length) {
      const scale = 2;
      const c = await renderPage(doc, n, scale);
      const ctx = c.getContext("2d")!;
      const img = ctx.getImageData(0, 0, c.width, c.height);
      for (const b of blocks) Object.assign(b, sampleColors(img, b, c.width / vp.width));
      c.width = c.height = 0;
    }
    page.cleanup();
    return blocks;
  })();
  m.set(n, p);
  p.catch(() => m!.delete(n));
  return p;
}

const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/** Background = most common colour on the box border; text = most common colour far from it. */
export function sampleColors(img: { data: Uint8ClampedArray; width: number; height: number }, b: { x: number; y: number; w: number; h: number }, k: number): { color: string; bg: string } {
  const W = img.width;
  const H = img.height;
  const px = (x: number, y: number) => {
    const i = (Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) * 4;
    return [img.data[i], img.data[i + 1], img.data[i + 2]];
  };
  const x0 = Math.floor(b.x * k) - 2;
  const y0 = Math.floor(b.y * k) - 2;
  const x1 = Math.ceil((b.x + b.w) * k) + 2;
  const y1 = Math.ceil((b.y + b.h) * k) + 2;
  const count = new Map<string, { n: number; c: number[] }>();
  const add = (c: number[]) => {
    const key = c.map((v) => v >> 3).join(",");
    const e = count.get(key);
    if (e) e.n++;
    else count.set(key, { n: 1, c });
  };
  for (let x = x0; x <= x1; x++) {
    add(px(x, y0));
    add(px(x, y1));
  }
  for (let y = y0; y <= y1; y++) {
    add(px(x0, y));
    add(px(x1, y));
  }
  const bg = [...count.values()].sort((a, c) => c.n - a.n)[0]?.c ?? [255, 255, 255];
  const inside: Array<{ c: number[]; d: number }> = [];
  for (let y = y0 + 3; y < y1 - 2; y++)
    for (let x = x0 + 3; x < x1 - 2; x++) {
      const c = px(x, y);
      inside.push({ c, d: Math.abs(c[0] - bg[0]) + Math.abs(c[1] - bg[1]) + Math.abs(c[2] - bg[2]) });
    }
  const max = inside.reduce((m, p) => Math.max(m, p.d), 0);
  let text = [0, 0, 0];
  if (max > 60) {
    const strong = inside.filter((p) => p.d >= max * 0.85);
    const t = new Map<string, { n: number; c: number[] }>();
    for (const p of strong) {
      const key = p.c.map((v) => v >> 4).join(",");
      const e = t.get(key);
      if (e) e.n++;
      else t.set(key, { n: 1, c: p.c });
    }
    text = [...t.values()].sort((a, c) => c.n - a.n)[0].c;
  }
  return { color: hex(text[0], text[1], text[2]), bg: hex(bg[0], bg[1], bg[2]) };
}
