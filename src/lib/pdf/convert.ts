"use client";

/**
 * PDF to Word / PowerPoint / Excel, fully in the browser: pdf.js gives the text with positions,
 * office.ts writes the file. Best-effort layout (paragraphs, headings, bold, tables), not a pixel copy.
 */
import { buildDocx, buildPptx, buildXlsx, type Cell, type DocBlock, type DocRun, type Sheet, type SlideIn, type SlideText } from "./office";
import { pageSize, renderPage, type PdfDoc } from "./pdfjs";
import { baseName } from "./ranges";
import { lines, pageText, type TextItem } from "./text";
import type { OutFile } from "./zip";

type Progress = (note: string, p?: number) => void;
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;

async function jpeg(doc: PdfDoc, n: number, dpi: number, maxPx = 2600): Promise<{ bytes: Uint8Array; w: number; h: number }> {
  const size = await pageSize(doc, n);
  const scale = Math.min(dpi / 72, maxPx / Math.max(size.w, size.h));
  const c = await renderPage(doc, n, scale);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85));
  c.width = c.height = 0;
  if (!blob) throw new Error("Could not draw a page.");
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w: size.w, h: size.h };
}

function median(nums: number[]): number {
  if (!nums.length) return 11;
  const s = [...nums].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/**
 * BUG-1680: the Word font for a PDF font name (subset prefix and style removed; metric-compatible
 * free fonts mapped back to the Office font they stand in for).
 */
export function wordFont(name: string): string {
  const n = (name || "").replace(/^[A-Z]{6}\+/, "");
  const k = n.toLowerCase().replace(/[^a-z]/g, "");
  if (/carlito|calibri/.test(k)) return "Calibri";
  if (/caladea|cambria/.test(k)) return "Cambria";
  if (/arimo|liberationsans|helvetica|arial|nimbussans/.test(k)) return "Arial";
  if (/tinos|liberationserif|times|nimbusrom/.test(k)) return "Times New Roman";
  if (/cousine|liberationmono|courier|nimbusmono/.test(k)) return "Courier New";
  if (/georgia/.test(k)) return "Georgia";
  if (/verdana/.test(k)) return "Verdana";
  if (/segoe/.test(k)) return "Segoe UI";
  if (/^dejavu/.test(k)) return k.includes("serif") ? "DejaVu Serif" : k.includes("mono") ? "DejaVu Sans Mono" : "DejaVu Sans";
  if (/^free(sans|serif|mono)/.test(k)) return k.startsWith("freeserif") ? "FreeSerif" : k.startsWith("freemono") ? "FreeMono" : "FreeSans";
  if (/^noto/.test(k)) return n.split(/[-,]/)[0].replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\s+(Regular|Bold|Italic)$/, "");
  const fam = n.split(/[-,]/)[0].replace(/(MT|PS)+$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").trim();
  return !fam || /^(g_d|f\d|T\d|TT\d)/i.test(fam) ? "Arial" : fam;
}
const italicFont = (name: string) => /italic|oblique|-it\b|[a-z]It$/i.test(name || "");

/** Text of one line with spaces where the PDF had gaps. RTL lines are read right to left. */
function lineRuns(line: TextItem[]): { runs: DocRun[]; text: string; size: number; bold: boolean; left: number; right: number; top: number; rtl: boolean; segs: { x0: number; x1: number; runs: DocRun[]; text: string }[] } {
  const rtl = RTL.test(line.map((i) => i.str).join(""));
  const items = rtl ? [...line].sort((a, b) => b.x - a.x) : line;
  const runs: DocRun[] = [];
  let prev: TextItem | null = null;
  for (const it of items) {
    let t = it.str;
    if (prev) {
      const gap = rtl ? prev.x - (it.x + it.w) : it.x - (prev.x + prev.w);
      const last = runs[runs.length - 1]?.text ?? "";
      if (gap > it.size * 0.15 && !/\s$/.test(last) && !/^\s/.test(t)) t = ` ${t}`;
    }
    const lr = runs[runs.length - 1];
    const font = wordFont(it.font);
    const italic = italicFont(it.font);
    if (lr && Boolean(lr.bold) === it.bold && Math.abs((lr.size ?? 0) - it.size) < 0.6 && lr.font === font && Boolean(lr.italic) === italic) lr.text += t;
    else runs.push({ text: t, bold: it.bold, size: it.size, font, italic: italic || undefined });
    prev = it;
  }
  // pieces of the line split at wide gaps (table cells / tab stops)
  const segs: { x0: number; x1: number; runs: DocRun[]; text: string }[] = [];
  if (!rtl) {
    let cur: TextItem[] = [];
    const flush = () => {
      const t = cur.map((i) => i.str).join("").trim();
      if (t) {
        const sub = lineRuns0(cur);
        segs.push({ x0: Math.min(...cur.map((i) => i.x)), x1: Math.max(...cur.map((i) => i.x + i.w)), runs: sub, text: t });
      }
      cur = [];
    };
    for (const it of line) {
      const last = cur[cur.length - 1];
      if (last && it.x - (last.x + last.w) > Math.max(it.size, last.size) * 2) flush();
      if (it.str.trim() || cur.length) cur.push(it);
    }
    flush();
  }
  const text = runs.map((r) => r.text).join("");
  const weight = new Map<boolean, number>();
  for (const it of line) weight.set(it.bold, (weight.get(it.bold) ?? 0) + it.str.length);
  return {
    runs,
    text,
    size: Math.max(...line.map((i) => i.size)),
    bold: (weight.get(true) ?? 0) > (weight.get(false) ?? 0),
    left: Math.min(...line.map((i) => i.x)),
    right: Math.max(...line.map((i) => i.x + i.w)),
    top: Math.min(...line.map((i) => i.y)),
    rtl,
    segs,
  };
}

/**
 * BUG-1724: runs of one slide text box in LOGICAL order. pdf.js gives Urdu / Arabic pieces left to right
 * (visual order); inside an rtl="1" paragraph they must be written right to left, or PowerPoint /
 * LibreOffice show "ہے اردو کا ٹیسٹ ہ ی". Spaces come from the gaps in reading direction; neighbouring
 * pieces with the same style are one run (as in the Word output, BUG-1680).
 */
/** Colours sampled from anti-aliased glyph edges differ a little: within 48 (sum of RGB steps) is one colour. */
function nearColor(a: string, b: string): boolean {
  if (a === b) return true;
  const n = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16);
  return Math.abs(n(a, 0) - n(b, 0)) + Math.abs(n(a, 2) - n(b, 2)) + Math.abs(n(a, 4) - n(b, 4)) <= 48;
}

export function slideRuns<T extends { str: string; x: number; w: number; size: number; bold: boolean }>(
  seg: T[],
  rtl: boolean,
  style: (i: T) => { font: string; color: string }
): Array<{ text: string; size: number; bold: boolean; font: string; color: string }> {
  const items = rtl ? [...seg].sort((a, b) => b.x + b.w - (a.x + a.w)) : seg;
  // Urdu PDFs often draw a few letters (ہ / ے) from a fallback font (BUG-1702); in an RTL box the
  // letters use the complex-script face anyway, so the box keeps the font of its longest piece.
  const main = rtl && seg.length ? style([...seg].sort((a, b) => b.str.length - a.str.length)[0]).font : null;
  const runs: Array<{ text: string; size: number; bold: boolean; font: string; color: string }> = [];
  let prev: T | null = null;
  for (const it of items) {
    let t = it.str;
    if (prev) {
      const gap = rtl ? prev.x - (it.x + it.w) : it.x - (prev.x + prev.w);
      const last = runs[runs.length - 1]?.text ?? "";
      if (gap > Math.max(prev.size, it.size) * 0.15 && !/\s$/.test(last) && !/^\s/.test(t)) t = ` ${t}`;
    }
    const st = style(it);
    if (main && !/[A-Za-z]/.test(it.str)) st.font = main;
    const lr = runs[runs.length - 1];
    if (lr && lr.bold === it.bold && Math.abs(lr.size - it.size) < 0.6 && lr.font === st.font && nearColor(lr.color, st.color)) lr.text += t;
    else runs.push({ text: t, size: it.size, bold: it.bold, ...st });
    prev = it;
  }
  return runs;
}

/** Runs of a few items (one table cell): same rules as a line, no segments. */
function lineRuns0(items: TextItem[]): DocRun[] {
  const runs: DocRun[] = [];
  let prev: TextItem | null = null;
  for (const it of items) {
    let t = it.str;
    if (prev && it.x - (prev.x + prev.w) > it.size * 0.15 && !/\s$/.test(runs[runs.length - 1]?.text ?? "") && !/^\s/.test(t)) t = ` ${t}`;
    const font = wordFont(it.font);
    const italic = italicFont(it.font);
    const lr = runs[runs.length - 1];
    if (lr && Boolean(lr.bold) === it.bold && Math.abs((lr.size ?? 0) - it.size) < 0.6 && lr.font === font && Boolean(lr.italic) === italic) lr.text += t;
    else runs.push({ text: t, bold: it.bold, size: it.size, font, italic: italic || undefined });
    prev = it;
  }
  if (runs.length) {
    runs[0].text = runs[0].text.trimStart();
    runs[runs.length - 1].text = runs[runs.length - 1].text.trimEnd();
  }
  return runs;
}

/**
 * BUG-1680: finds a two-column layout: a vertical gutter in the middle of the page that most text
 * does not cross and that has text on both sides on many lines. Returns the items split into
 * full-width head / foot and the two columns, or null for a one-column page.
 */
function columnsOf(items: TextItem[], W: number): { gutter: number; gap: number; head: TextItem[]; left: TextItem[]; right: TextItem[]; foot: TextItem[] } | null {
  const its = items.filter((i) => i.str.trim());
  const total = its.reduce((a, i) => a + i.str.length, 0);
  if (total < 200) return null;
  const ok: number[] = [];
  for (let g = W * 0.3; g <= W * 0.7; g += 2) {
    let cross = 0, left = 0, right = 0;
    const rows = new Map<number, number>();
    for (const i of its) {
      if (i.x < g - 3 && i.x + i.w > g + 3) cross += i.str.length;
      else if (i.x + i.w <= g + 3) {
        left += i.str.length;
        rows.set(Math.round(i.y / 4), (rows.get(Math.round(i.y / 4)) ?? 0) | 1);
      } else {
        right += i.str.length;
        rows.set(Math.round(i.y / 4), (rows.get(Math.round(i.y / 4)) ?? 0) | 2);
      }
    }
    const both = [...rows.values()].filter((v) => v === 3).length;
    if (cross <= total * 0.15 && left >= total * 0.25 && right >= total * 0.25 && both >= 5) ok.push(g);
  }
  if (!ok.length) return null;
  // the middle of the longest run of good gutter positions
  let best: number[] = [], run: number[] = [];
  for (const g of ok) {
    if (run.length && g - run[run.length - 1] > 2.5) run = [];
    run.push(g);
    if (run.length > best.length) best = [...run];
  }
  const gutter = best[Math.floor(best.length / 2)];
  const full = its.filter((i) => i.x < gutter - 3 && i.x + i.w > gutter + 3);
  const colItems = its.filter((i) => !full.includes(i));
  const top = Math.min(...colItems.map((i) => i.y));
  const bottom = Math.max(...colItems.map((i) => i.y));
  const leftItems = colItems.filter((i) => i.x + i.w <= gutter + 3);
  const rightItems = colItems.filter((i) => !leftItems.includes(i));
  const leftEdge = Math.max(...leftItems.map((i) => i.x + i.w));
  const rightStart = Math.min(...rightItems.map((i) => i.x));
  return {
    gutter: rightStart,
    gap: Math.max(12, rightStart - leftEdge),
    head: full.filter((i) => i.y < top),
    left: [...leftItems, ...full.filter((i) => i.y >= top && i.y <= bottom)],
    right: rightItems,
    foot: full.filter((i) => i.y > bottom),
  };
}

type LineInfo = ReturnType<typeof lineRuns>;

/**
 * BUG-1680: consecutive short lines whose pieces start at two or more clearly separate x positions
 * (at least 3 em apart) form a grid; it becomes a borderless Word table instead of loose paragraphs.
 */
function tableOf(rows: LineInfo[], size: { w: number }, margin: number, body: number): DocBlock | null {
  if (rows.length < 2) return null;
  const segs = rows.flatMap((r) => r.segs);
  if (!segs.length || segs.some((g) => g.text.length > 60)) return null;
  const xs = [...segs.map((g) => g.x0)].sort((a, b) => a - b);
  const anchors: number[] = [];
  for (const x of xs) if (!anchors.length || x - anchors[anchors.length - 1] > body * 3) anchors.push(x);
  if (anchors.length < 2 || anchors.length > 8) return null;
  const centred = rows.every((r) => Math.abs((r.left + r.right) / 2 - size.w / 2) < size.w * 0.05);
  if (centred) return null;
  const col = (x: number) => {
    let k = 0;
    anchors.forEach((a, i) => {
      if (x >= a - body * 0.5) k = i;
    });
    return k;
  };
  const right = Math.max(...segs.map((g) => g.x1));
  const widths = anchors.map((a, i) => (i + 1 < anchors.length ? anchors[i + 1] - a : Math.max(body * 4, right - a + body)));
  const out: DocRun[][][] = rows.map((r) => {
    const cells: DocRun[][] = anchors.map(() => []);
    for (const g of r.segs) {
      const c = cells[col(g.x0)];
      if (c.length) c.push({ text: " " });
      c.push(...g.runs.map((x) => ({ ...x, size: Math.abs((x.size ?? body) - body) > 0.8 ? x.size : undefined })));
    }
    return cells;
  });
  return { type: "table", rows: out, widths, indent: Math.max(0, anchors[0] - margin) || undefined };
}

/** Lines -> paragraphs and grids (tables). */
function paraBlocks(ls: LineInfo[], size: { w: number; h: number }, body: number, margin: number, rtlEdge?: number): DocBlock[] {
  const out: DocBlock[] = [];
  let i = 0;
  let flow: LineInfo[] = [];
  const cellish = (l: LineInfo) => !l.rtl && l.segs.length > 0 && l.segs.every((g) => g.text.length <= 60) && l.right - l.left < size.w * 0.75;
  while (i < ls.length) {
    if (cellish(ls[i])) {
      let j = i + 1;
      while (j < ls.length && cellish(ls[j]) && Math.abs(ls[j].size - ls[i].size) < 1.2 && ls[j].top - ls[j - 1].top < ls[j].size * 3) j++;
      const t = j - i >= 2 ? tableOf(ls.slice(i, j), size, margin, body) : null;
      if (t) {
        out.push(...paraBlocks0(flow, size, body, margin, rtlEdge), t);
        flow = [];
        i = j;
        continue;
      }
    }
    flow.push(ls[i++]);
  }
  out.push(...paraBlocks0(flow, size, body, margin, rtlEdge));
  return out;
}

/** Lines -> paragraphs (joined lines), headings by size, centring and indents. */
function paraBlocks0(ls: LineInfo[], size: { w: number; h: number }, body: number, margin: number, rtlEdge?: number): DocBlock[] {
  const blocks: DocBlock[] = [];
  type Para = { lines: typeof ls; lastBottom: number };
  let cur: Para | null = null;
  const paras: Para[] = [];
  ls.forEach((l) => {
    const y = l.top;
    const prev: (typeof ls)[number] | undefined = cur?.lines[cur.lines.length - 1];
    const gap = cur ? y - cur.lastBottom : Infinity;
    const bullet = /^\s*([•●▪◦■\-–*]|\d+[.)])\s/.test(l.text);
    const same = prev && Math.abs(prev.size - l.size) < 0.8 && prev.bold === l.bold && !bullet && gap < l.size * 0.9 && !/[.:!?؟۔]\s*$/.test(prev.text.trim());
    const cont = prev && Math.abs(prev.size - l.size) < 0.8 && prev.bold === l.bold && !bullet && gap < l.size * 0.6;
    if (cur && (same || cont)) {
      cur.lines.push(l);
      cur.lastBottom = y + l.size;
    } else {
      cur = { lines: [l], lastBottom: y + l.size };
      paras.push(cur);
    }
  });
  for (const p of paras) {
    const l0 = p.lines[0];
    const sz = Math.max(...p.lines.map((l) => l.size));
    const text = p.lines.map((l) => l.text.trim()).join(" ");
    const heading: 1 | 2 | 3 | undefined = sz >= body * 1.5 ? 1 : sz >= body * 1.2 ? 2 : l0.bold && p.lines.length === 1 && text.length < 80 && p.lines.every((l) => l.bold) ? 3 : undefined;
    const center = p.lines.every((l) => Math.abs((l.left + l.right) / 2 - size.w / 2) < size.w * 0.05 && l.left > size.w * 0.18);
    const runs: DocRun[] = [];
    p.lines.forEach((l, i) => {
      l.runs.forEach((r, j) => {
        const t = i > 0 && j === 0 ? ` ${r.text.trimStart()}` : r.text;
        runs.push({ text: t, bold: heading ? undefined : r.bold, italic: r.italic, font: r.font, size: heading ? undefined : Math.abs((r.size ?? body) - body) > 0.8 ? r.size : undefined });
      });
    });
    const left = Math.max(0, Math.round(Math.min(...p.lines.map((l) => l.left)) - margin));
    const rightGap = rtlEdge ? Math.max(0, Math.round(rtlEdge - Math.max(...p.lines.map((l) => l.right)))) : 0;
    const cap = (v: number) => (v > 12 ? Math.min(v, 200) : undefined);
    // a single line like "Developer, Acme      2021 - Present": the last piece stays at the right edge (right tab)
    const segs = p.lines.length === 1 ? l0.segs : [];
    if (!center && rtlEdge && segs.length === 2 && rtlEdge - segs[1].x1 < size.w * 0.12 && segs[1].x0 > size.w * 0.5 && segs[1].x0 - segs[0].x1 > body * 3) {
      const keep = (r: DocRun) => ({ ...r, bold: heading ? undefined : r.bold, size: heading ? undefined : Math.abs((r.size ?? body) - body) > 0.8 ? r.size : undefined });
      blocks.push({ type: "p", runs: [...segs[0].runs.map(keep), { text: "\t" }, ...segs[1].runs.map(keep)], heading, indent: cap(left), tabRight: rtlEdge - margin });
      continue;
    }
    if (center) blocks.push({ type: "p", runs, heading, align: "center" });
    else if (!l0.rtl) blocks.push({ type: "p", runs, heading, indent: cap(left) });
    // RTL: right-aligned (normal) keeps its distance from the right edge; a line sitting at the left stays left
    else if (rtlEdge && left + 12 < rightGap) blocks.push({ type: "p", runs, heading, align: "left", indent: cap(left) });
    else blocks.push({ type: "p", runs, heading, indentRight: cap(rightGap) });
  }
  return blocks;
}

export async function pdfToWord(doc: PdfDoc, name: string, o: { images: boolean }, progress: Progress): Promise<OutFile & { note?: string }> {
  const pages: TextItem[][] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    progress(`Reading page ${n} of ${doc.numPages}…`, (n - 1) / doc.numPages / 1.3);
    pages.push(await pageText(doc, n, true));
  }
  const body = median(pages.flat().filter((i) => i.str.trim()).map((i) => i.size));
  const first = await pageSize(doc, 1);
  const lefts = pages.flat().map((i) => i.x).filter((x) => x > 5);
  const margin = Math.max(36, Math.min(72, lefts.length ? Math.min(...lefts) : 54));
  const blocks: DocBlock[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const size = await pageSize(doc, n);
    const ls = lines(pages[n - 1]).map(lineRuns).filter((l) => l.text.trim());
    if (!ls.length) {
      if (o.images) {
        progress(`Adding page ${n} as an image (no text found)…`);
        const img = await jpeg(doc, n, 150);
        const maxW = first.w - margin * 2;
        const maxH = first.h - margin * 2;
        const k = Math.min(maxW / img.w, maxH / img.h);
        blocks.push({ type: "img", bytes: img.bytes, w: img.w * k, h: img.h * k });
      }
    } else {
      const col = columnsOf(pages[n - 1], size.w);
      if (!col) blocks.push(...paraBlocks(ls, size, body, margin, size.w - margin));
      else {
        // BUG-1680: two-column page -> a Word section with two real columns (header / footer lines stay full width)
        const L = (items: TextItem[]) => lines(items).map(lineRuns).filter((l) => l.text.trim());
        blocks.push(...paraBlocks(L(col.head), size, body, margin), { type: "section", cols: 1 });
        blocks.push(...paraBlocks(L(col.left), size, body, margin), { type: "colbreak" });
        blocks.push(...paraBlocks(L(col.right), size, body, col.gutter), { type: "section", cols: 2, gap: col.gap });
        blocks.push(...paraBlocks(L(col.foot), size, body, margin));
      }
    }
    if (n < doc.numPages) blocks.push({ type: "break" });
  }
  progress("Writing the Word file…", 0.95);
  // BUG-1680: the document font = the font with the most characters; other fonts are set per run
  const chars = new Map<string, number>();
  for (const it of pages.flat()) if (!RTL.test(it.str)) chars.set(wordFont(it.font), (chars.get(wordFont(it.font)) ?? 0) + it.str.trim().length);
  const font = [...chars].sort((a, b) => b[1] - a[1])[0]?.[0] || "Calibri";
  const bytes = buildDocx(blocks, { w: first.w, h: first.h, margin, font });
  // BUG-1744: same note as PDF to PowerPoint when some lines' letters cannot be read back (Chrome Urdu PDFs)
  const lossy = pages.reduce((t, p) => t + lines(p).filter((l) => l.some((i) => i.lossy)).length, 0);
  return {
    name: `${baseName(name)}.docx`, bytes, type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ...(lossy ? { note: `${lossy} line${lossy === 1 ? "" : "s"} of text could not be read from this PDF, so ${lossy === 1 ? "it is" : "they are"} missing or incomplete in the Word file.` } : {}),
  };
}

/** BUG-1762 / 1790: a lone pictographic symbol (★ ✓ 🚀 …, 1-3 of them with joiners / variation selectors). */
const PICTO = /^(?:[\p{Extended_Pictographic}\u2605\u2606\u2713\u2714\u2716\u2717\u2718][\uFE0E\uFE0F\u200D]*){1,3}$/u;
const fontFamily = (name: string) => (/courier|mono|consol/i.test(name) ? "Courier New" : /times|serif|georgia|garamond|cambria|book/i.test(name) && !/sans/i.test(name) ? "Times New Roman" : "Arial");
const hex2 = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");

/**
 * BUG-1679: editable slides. The page is drawn twice: with text (to read each line's colour) and
 * without (the slide background picture). Every line of text becomes a real text box on top, split
 * where a wide gap shows separate columns / table cells.
 */
async function editableSlide(doc: PdfDoc, n: number, dpi: number, styles: Map<string, boolean> = new Map()): Promise<SlideIn> {
  const size = await pageSize(doc, n);
  const scale = Math.min(dpi / 72, 2600 / Math.max(size.w, size.h));
  const full = await renderPage(doc, n, scale);
  const bg = await renderPage(doc, n, scale, undefined, { noText: true });
  const a = full.getContext("2d")!.getImageData(0, 0, full.width, full.height).data;
  const b = bg.getContext("2d")!.getImageData(0, 0, bg.width, bg.height).data;
  const W = full.width, H = full.height;
  const px = (v: number, max: number) => Math.max(0, Math.min(max, Math.round(v * scale)));
  const dist = (k: number, c: number[]) => Math.abs(a[k] - c[0]) + Math.abs(a[k + 1] - c[1]) + Math.abs(a[k + 2] - c[2]);
  /** Most common colour on a ring just outside a box (the background behind the text). */
  const ringColor = (x0: number, y0: number, x1: number, y1: number): number[] => {
    // bucket by colour, then the mean of the real pixels of the biggest bucket (exact white stays #ffffff)
    const count = new Map<number, number[]>();
    const X0 = px(x0, W - 1) - 2, X1 = px(x1, W - 1) + 2, Y0 = px(y0, H - 1) - 2, Y1 = px(y1, H - 1) + 2;
    const add = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= W || y >= H) return;
      const k = (y * W + x) * 4;
      const q = ((a[k] >> 3) << 10) | ((a[k + 1] >> 3) << 5) | (a[k + 2] >> 3);
      const c = count.get(q) ?? [0, 0, 0, 0];
      c[0]++; c[1] += a[k]; c[2] += a[k + 1]; c[3] += a[k + 2];
      count.set(q, c);
    };
    for (let x = X0; x <= X1; x++) { add(x, Y0); add(x, Y1); }
    for (let y = Y0; y <= Y1; y++) { add(X0, y); add(X1, y); }
    const c = [...count.values()].sort((m, n) => n[0] - m[0])[0];
    return c ? [c[1] / c[0], c[2] / c[0], c[3] / c[0]].map(Math.round) : [255, 255, 255];
  };
  /** BUG-1744: does the no-text background still show this box's text (Type3 fonts are drawn as paths)? */
  const stillThere = (x0: number, y0: number, x1: number, y1: number) => {
    let diff = 0, ink = 0;
    const ring = ringColor(x0, y0, x1, y1);
    for (let y = px(y0, H - 1); y < px(y1, H); y++)
      for (let x = px(x0, W - 1); x < px(x1, W); x++) {
        const k = (y * W + x) * 4;
        if (Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2]) > 60) diff++;
        if (dist(k, ring) > 60) ink++;
      }
    return ink > 0 && diff < ink * 0.3;
  };
  /** Text colour: the pixel most unlike the background behind it (the no-text render, or the ring colour). */
  const colorAt = (x0: number, y0: number, x1: number, y1: number, ring: number[] | null) => {
    let best = -1;
    let col = "000000";
    for (let y = px(y0, H - 1); y < px(y1, H); y++)
      for (let x = px(x0, W - 1); x < px(x1, W); x++) {
        const k = (y * W + x) * 4;
        const d = ring ? dist(k, ring) : Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2]);
        if (d > best) {
          best = d;
          col = hex2(a[k]) + hex2(a[k + 1]) + hex2(a[k + 2]);
        }
      }
    return col;
  };
  const bgCtx = bg.getContext("2d")!;
  const patches: Array<{ x: number; y: number; w: number; h: number; c: number[] }> = [];
  const symbols: TextItem[] = [];
  const texts: SlideText[] = [];
  let lossy = 0;
  const pageItems = await pageText(doc, n, true);
  // BUG-1762: Type3 text (drawn as paths) has no weight in its font name ("Raleway-Thin" for every weight), so the
  // weight comes from the ink: the mean horizontal stroke width (ink pixels per ink run in each pixel row) divided by
  // the font size. That does not depend on letter spacing (spaced headings) or on the size (name vs body text).
  const strokeOf = (i: TextItem, ring: number[]) => {
    let ink = 0, runs = 0;
    for (let y = px(i.y, H - 1); y < px(i.y + i.h, H); y++) {
      let inRun = false;
      for (let x = px(i.x, W - 1); x < px(i.x + i.w, W); x++) {
        const on = dist((y * W + x) * 4, ring) > 160;
        if (on) { ink++; if (!inRun) runs++; }
        inRun = on;
      }
    }
    return runs ? ink / runs / (i.size * scale) : 0;
  };
  const weight = new Map<TextItem, number>();
  for (const i of pageItems) {
    // BUG-1791: Arabic-script strokes (joined letters, dots) do not compare with Latin ones: no estimate there
    if (i.bold || i.lossy || i.str.trim().length < 2 || RTL.test(i.str) || !stillThere(i.x, i.y, i.x + i.w, i.y + i.h)) continue;
    weight.set(i, strokeOf(i, ringColor(i.x, i.y, i.x + i.w, i.y + i.h)));
  }
  if (weight.size >= 4) {
    // regular weight = the stroke of the body text (weighted by characters: most of a page is regular body text)
    const byChars = [...weight].flatMap(([i, w]) => Array(Math.min(200, i.str.length)).fill(w) as number[]).sort((p, q) => p - q);
    const regular = byChars[Math.floor(byChars.length / 2)];
    // BUG-1792: one decision per style group (font, size, colour): the group's mean stroke vs the body text
    // (regular 0.8-1.1, medium / semibold 1.28+, bold 1.6+)
    const groups = new Map<string, TextItem[]>();
    for (const i of weight.keys()) {
      const ring = ringColor(i.x, i.y, i.x + i.w, i.y + i.h);
      const key = `${i.font}|${Math.round(i.size * 2)}|${colorAt(i.x, i.y, i.x + i.w, i.y + i.h, ring)}`;
      groups.set(key, [...(groups.get(key) ?? []), i]);
    }
    // BUG-1793: the decision is kept for the whole document (the first page with that style decides)
    for (const [key, g] of groups) {
      const mean = g.reduce((t, i) => t + (weight.get(i) ?? 0), 0) / g.length;
      if (!styles.has(key)) styles.set(key, regular > 0 && mean >= regular * 1.2);
      if (styles.get(key)) for (const i of g) i.bold = true;
    }
    if (typeof window !== "undefined" && (window as { __rbBoldDebug?: unknown }).__rbBoldDebug !== undefined)
      ((window as { __rbBoldDebug?: unknown[] | null }).__rbBoldDebug ??= []).push({ page: n, items: [...weight].map(([i, w]) => [i.str.slice(0, 30), +(w / regular).toFixed(2), i.bold]) });
  }
  for (const line of lines(pageItems)) {
    let seg: TextItem[] = [];
    const flush = () => {
      if (!seg.length) return;
      const x0 = seg[0].x;
      const x1 = Math.max(...seg.map((i) => i.x + i.w));
      const y0 = Math.min(...seg.map((i) => i.y));
      const h = Math.max(...seg.map((i) => i.h));
      const all = seg.map((i) => i.str).join("");
      // text that cannot be read back (unmapped glyphs) stays in the picture
      if (seg.some((i) => i.lossy) || !all.trim()) {
        if (seg.some((i) => i.lossy)) lossy++;
        seg = [];
        return;
      }
      const rtl = (all.match(new RegExp(RTL.source, "g")) || []).length >= Math.max(1, (all.match(/[A-Za-z]/g) || []).length);
      const baked = stillThere(x0, y0, x1, y0 + h);
      const ring = baked ? ringColor(x0, y0, x1, y0 + h) : null;
      // BUG-1762: one patch per text item (its own glyph box), not the whole line box
      // (leading / trailing blanks are left out: an unreadable symbol glyph such as a ★ badge reads back as a space)
      if (ring)
        for (const i of seg) {
          const ch = [...i.str], lead = ch.length - [...i.str.trimStart()].length, trail = ch.length - [...i.str.trimEnd()].length;
          if (lead + trail >= ch.length) continue;
          const cw = i.w / ch.length;
          patches.push({ x: i.x + lead * cw, y: i.y, w: i.w - (lead + trail) * cw, h: i.h, c: ring });
        }
      texts.push({ x: x0, y: y0, w: x1 - x0, h, rtl, runs: slideRuns(seg, rtl, (i) => ({ font: fontFamily(i.font), color: colorAt(i.x, i.y, i.x + i.w, i.y + i.h, ring) })) });
      seg = [];
    };
    for (const it of line) {
      // BUG-1762: a lone symbol (★ badge, icon glyph) stays in the picture with the shape around it
      // BUG-1790: only emoji / pictographs standing on their own; never punctuation (':' '،' '؛' '۔' '؟') and never on
      // a line with Arabic-script text (the punctuation and the letters stay one text box)
      if (PICTO.test(it.str.trim()) && !line.some((x) => RTL.test(x.str))) { symbols.push(it); flush(); continue; }
      const prev = seg[seg.length - 1];
      if (prev && it.x - (prev.x + prev.w) > Math.max(prev.size, it.size) * 1.5) flush();
      seg.push(it);
    }
    flush();
  }
  // BUG-1744: paint the text out of the background where pdf.js could not leave it out
  // BUG-1762: only the glyph ink inside each text box is painted (plus 1 px for anti-aliasing), so vector shapes
  // next to or under the text (star badges, icons, rules) stay whole.
  if (patches.length || symbols.length) {
    const img = bgCtx.getImageData(0, 0, W, H);
    const o = img.data;
    for (const p of patches) {
      const X0 = px(p.x, W - 1), X1 = px(p.x + p.w, W), Y0 = px(p.y, H - 1), Y1 = px(p.y + p.h, H);
      const bw = X1 - X0 + 2, bh = Y1 - Y0 + 2;
      if (bw <= 2 || bh <= 2) continue;
      const mask = new Uint8Array(bw * bh);
      for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) if (dist((y * W + x) * 4, p.c) > 40) mask[(y - Y0 + 1) * bw + (x - X0 + 1)] = 1;
      for (let y = Y0 - 1; y <= Y1; y++)
        for (let x = X0 - 1; x <= X1; x++) {
          if (x < 0 || y < 0 || x >= W || y >= H) continue;
          const my = y - Y0 + 1, mx = x - X0 + 1;
          let hit = false;
          for (let dy = -1; dy <= 1 && !hit; dy++) for (let dx = -1; dx <= 1 && !hit; dx++) { const yy = my + dy, xx = mx + dx; if (yy >= 0 && xx >= 0 && yy < bh && xx < bw && mask[yy * bw + xx]) hit = true; }
          if (!hit) continue;
          const k = (y * W + x) * 4;
          o[k] = p.c[0]; o[k + 1] = p.c[1]; o[k + 2] = p.c[2];
        }
    }
    // lone symbols: their box comes from the full render (the no-text render leaves a hole there)
    for (const i of symbols) {
      const pad = Math.max(1, i.h * 0.15);
      for (let y = px(i.y - pad, H - 1); y < px(i.y + i.h + pad, H); y++)
        for (let x = px(i.x - pad, W - 1); x < px(i.x + i.w + pad, W); x++) {
          const k = (y * W + x) * 4;
          o[k] = a[k]; o[k + 1] = a[k + 1]; o[k + 2] = a[k + 2];
        }
    }
    bgCtx.putImageData(img, 0, 0);
  }
  const blob = await new Promise<Blob | null>((r) => bg.toBlob(r, "image/jpeg", 0.85));
  full.width = full.height = bg.width = bg.height = 0;
  if (!blob) throw new Error("Could not draw a page.");
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w: size.w, h: size.h, texts, lossy };
}

export async function pdfToPowerPoint(doc: PdfDoc, name: string, o: { dpi: number; editable?: boolean }, progress: Progress): Promise<OutFile & { note?: string }> {
  const slides: SlideIn[] = [];
  const styles = new Map<string, boolean>(); // BUG-1793: one weight per font / size / colour across the document
  for (let n = 1; n <= doc.numPages; n++) {
    progress(`Drawing slide ${n} of ${doc.numPages}…`, (n - 1) / doc.numPages);
    slides.push(o.editable === false ? await jpeg(doc, n, o.dpi) : await editableSlide(doc, n, o.dpi, styles));
  }
  progress("Writing the PowerPoint file…", 0.97);
  const first = slides[0];
  const bytes = buildPptx(slides, { w: first.w, h: first.h });
  const lossy = slides.reduce((t, sl) => t + (sl.lossy ?? 0), 0);
  return {
    name: `${baseName(name)}.pptx`,
    bytes,
    type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    // BUG-1744: lines whose letters cannot be read back stay as part of the slide picture
    ...(lossy ? { note: `${lossy} line${lossy === 1 ? "" : "s"} of text could not be read from this PDF, so ${lossy === 1 ? "it stays" : "they stay"} in the slide picture (not editable).` } : {}),
  };
}

/** "1,234.50", "(12)", "-3", "45%" -> number; anything else stays text. */
export function toCell(t: string): Cell {
  const s = t.trim();
  if (!s) return null;
  const m = /^\(?([-+]?)[$€£₨]?\s?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\)?(%?)$/.exec(s);
  if (!m || s.length > 20) return s;
  let v = Number(`${m[1]}${m[2].replace(/,/g, "")}${m[3] ?? ""}`);
  if (s.startsWith("(") && s.endsWith(")")) v = -v;
  if (m[4]) v = v / 100;
  return Number.isFinite(v) ? v : s;
}

/** Splits items that contain wide runs of spaces ("Name    Age") into separate cells. */
function splitItems(items: TextItem[]): TextItem[] {
  const out: TextItem[] = [];
  for (const it of items) {
    if (!/\S\s{2,}\S/.test(it.str)) {
      out.push(it);
      continue;
    }
    const per = it.w / Math.max(1, it.str.length);
    const re = /\S+(?:\s\S+)*/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(it.str))) out.push({ ...it, str: m[0], x: it.x + m.index * per, w: m[0].length * per });
  }
  return out;
}

/** Rows and columns from text positions on one page. */
function pageTable(items: TextItem[]): { rows: Cell[][]; header: number } {
  const ls = lines(splitItems(items.filter((i) => i.str.trim())));
  if (!ls.length) return { rows: [], header: -1 };
  const avg = median(ls.flat().map((i) => i.size)) || 10;
  // Column anchors: starts of items, clustered; only lines with 2+ items vote.
  const starts = ls
    .filter((l) => l.length > 1)
    .flat()
    .map((i) => i.x)
    .sort((a, b) => a - b);
  const anchors: number[] = [];
  for (const x of starts) if (!anchors.length || x - anchors[anchors.length - 1] > avg * 1.2) anchors.push(x);
  const col = (x: number) => {
    let c = 0;
    for (let i = 0; i < anchors.length; i++) if (anchors[i] <= x + avg * 0.6) c = i;
    return c;
  };
  const rows: Cell[][] = [];
  for (const l of ls) {
    const row: string[] = [];
    for (const it of l) {
      const c = anchors.length ? col(it.x) : 0;
      row[c] = row[c] ? `${row[c]} ${it.str.trim()}` : it.str.trim();
    }
    rows.push(Array.from({ length: row.length }, (_, i) => toCell(row[i] ?? "")));
  }
  const header = rows.findIndex((r) => r.filter((c) => c !== null).length > 1);
  return { rows, header };
}

export async function pdfToExcel(doc: PdfDoc, name: string, o: { oneSheet: boolean }, progress: Progress): Promise<OutFile> {
  const sheets: Sheet[] = [];
  const all: Cell[][] = [];
  const bold = new Set<number>();
  for (let n = 1; n <= doc.numPages; n++) {
    progress(`Finding tables on page ${n} of ${doc.numPages}…`, (n - 1) / doc.numPages);
    const { rows, header } = pageTable(await pageText(doc, n));
    if (o.oneSheet) {
      if (rows.length) {
        if (all.length) all.push([]);
        if (header >= 0) bold.add(all.length + header);
        all.push(...rows);
      }
    } else sheets.push({ name: `Page ${n}`, rows: rows.length ? rows : [["(no text on this page)"]], boldRows: header >= 0 ? new Set([header]) : undefined });
  }
  if (o.oneSheet) sheets.push({ name: "Tables", rows: all.length ? all : [["(no text found)"]], boldRows: bold });
  progress("Writing the Excel file…", 0.97);
  return { name: `${baseName(name)}.xlsx`, bytes: buildXlsx(sheets), type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
}
