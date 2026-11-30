"use client";

/**
 * PDF to Word / PowerPoint / Excel, fully in the browser: pdf.js gives the text with positions,
 * office.ts writes the file. Best-effort layout (paragraphs, headings, bold, tables), not a pixel copy.
 */
import { buildDocx, buildPptx, buildXlsx, type Cell, type DocBlock, type DocRun, type Sheet } from "./office";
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

/** Text of one line with spaces where the PDF had gaps. RTL lines are read right to left. */
function lineRuns(line: TextItem[]): { runs: DocRun[]; text: string; size: number; bold: boolean; left: number; right: number; top: number; rtl: boolean } {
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
    if (lr && Boolean(lr.bold) === it.bold && Math.abs((lr.size ?? 0) - it.size) < 0.6) lr.text += t;
    else runs.push({ text: t, bold: it.bold, size: it.size });
    prev = it;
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
  };
}

export async function pdfToWord(doc: PdfDoc, name: string, o: { images: boolean }, progress: Progress): Promise<OutFile> {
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
            runs.push({ text: t, bold: heading ? undefined : r.bold, size: heading ? undefined : Math.abs((r.size ?? body) - body) > 0.8 ? r.size : undefined });
          });
        });
        const indent = !center && !l0.rtl ? Math.max(0, Math.round(l0.left - margin)) : 0;
        blocks.push({ type: "p", runs, heading, align: center ? "center" : undefined, indent: indent > 12 ? Math.min(indent, 200) : undefined });
      }
    }
    if (n < doc.numPages) blocks.push({ type: "break" });
  }
  progress("Writing the Word file…", 0.95);
  const bytes = buildDocx(blocks, { w: first.w, h: first.h, margin });
  return { name: `${baseName(name)}.docx`, bytes, type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
}

export async function pdfToPowerPoint(doc: PdfDoc, name: string, o: { dpi: number }, progress: Progress): Promise<OutFile> {
  const slides: Array<{ bytes: Uint8Array; w: number; h: number }> = [];
  for (let n = 1; n <= doc.numPages; n++) {
    progress(`Drawing slide ${n} of ${doc.numPages}…`, (n - 1) / doc.numPages);
    slides.push(await jpeg(doc, n, o.dpi));
  }
  progress("Writing the PowerPoint file…", 0.97);
  const first = slides[0];
  const bytes = buildPptx(slides, { w: first.w, h: first.h });
  return { name: `${baseName(name)}.pptx`, bytes, type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" };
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
