/**
 * PDF operations with pdf-lib. Pure: bytes in, bytes out. They run inside the PDF Web Worker
 * (pdf.worker.ts) so big files never freeze the page; client.ts falls back to the main thread.
 */
import { PDFDocument, StandardFonts, degrees, rgb, type PDFPage, type PDFFont } from "pdf-lib";
import { zipFiles, type OutFile } from "./zip";
import { baseName } from "./ranges";

export { zipFiles, type OutFile };
export type OpResult = { file: OutFile; count: number; note?: string };

export class PdfOpError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

const PDF = "application/pdf";

export async function openPdf(bytes: Uint8Array, name = "file"): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/encrypt/i.test(msg)) throw new PdfOpError("ENCRYPTED", `"${name}" is password-protected. Remove the password first, then try again.`);
    throw new PdfOpError("BAD_PDF", `"${name}" could not be read. It may be damaged or not a real PDF.`);
  }
}

async function save(doc: PDFDocument): Promise<Uint8Array> {
  doc.setProducer("ResumeBuilder PDF Tools");
  doc.setCreator("ResumeBuilder");
  return doc.save({ useObjectStreams: true });
}

function pdfOut(name: string, bytes: Uint8Array): OutFile {
  return { name, bytes, type: PDF };
}

function oneOrZip(files: OutFile[], zipName: string): OpResult {
  return { file: files.length === 1 ? files[0] : zipFiles(files, zipName), count: files.length };
}

// ---------------------------------------------------------------- Organize group

/** Merge; BUG-1688: `rotate` (clockwise, 90° steps) turns every page of that file. */
export async function merge(inputs: Array<{ name: string; bytes: Uint8Array; rotate?: number }>): Promise<OpResult> {
  if (inputs.length < 2) throw new PdfOpError("FILES", "Add at least 2 PDFs to merge.");
  const out = await PDFDocument.create();
  for (const f of inputs) {
    const src = await openPdf(f.bytes, f.name);
    const pages = await out.copyPages(src, src.getPageIndices());
    const turn = (((Math.round((f.rotate ?? 0) / 90) * 90) % 360) + 360) % 360;
    for (const p of pages) {
      if (turn) p.setRotation(degrees((p.getRotation().angle + turn) % 360));
      out.addPage(p);
    }
  }
  return { file: pdfOut(`${baseName(inputs[0].name)}-merged.pdf`, await save(out)), count: 1 };
}

/** New PDF with the given 0-based page indices, in that order. */
async function pick(src: PDFDocument, indices: number[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const pages = await out.copyPages(src, indices);
  for (const p of pages) out.addPage(p);
  return save(out);
}

/** Split: each 1-based range becomes its own PDF (ZIP when more than one). */
export async function split(input: { name: string; bytes: Uint8Array }, ranges: Array<[number, number]>, merged = false): Promise<OpResult> {
  const src = await openPdf(input.bytes, input.name);
  const base = baseName(input.name);
  const total = src.getPageCount();
  const clean = ranges.filter(([a, b]) => a >= 1 && b <= total && a <= b);
  if (!clean.length) throw new PdfOpError("RANGE", "No valid pages to split.");
  if (merged) {
    const idx = clean.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a - 1 + i));
    return { file: pdfOut(`${base}-pages.pdf`, await pick(src, idx)), count: 1 };
  }
  const files: OutFile[] = [];
  for (const [a, b] of clean) {
    const idx = Array.from({ length: b - a + 1 }, (_, i) => a - 1 + i);
    files.push(pdfOut(`${base}-${a === b ? a : `${a}-${b}`}.pdf`, await pick(src, idx)));
  }
  return oneOrZip(files, `${base}-split.zip`);
}

/**
 * BUG-1674: split into files of at most `maxBytes` each, keeping page order. Greedy: each file takes
 * as many pages as fit (checked by saving; shared fonts/images make the sum of single pages an
 * over-estimate, so the guess is refined up and down). A single page over the limit gets a file
 * of its own and is reported.
 */
export async function splitBySize(input: { name: string; bytes: Uint8Array }, maxBytes: number): Promise<OpResult> {
  const src = await openPdf(input.bytes, input.name);
  const base = baseName(input.name);
  const total = src.getPageCount();
  if (!(maxBytes > 0)) throw new PdfOpError("RANGE", "Enter a size larger than 0.");
  if (input.bytes.length <= maxBytes) throw new PdfOpError("RANGE", "This file is already smaller than that size, so there is nothing to split.");
  const range = (a: number, n: number) => Array.from({ length: n }, (_, i) => a + i);
  // rough size of each page alone, for the first guess
  const single: number[] = [];
  for (let i = 0; i < total; i++) single.push((await pick(src, [i])).length);
  const files: OutFile[] = [];
  const over: number[] = [];
  let a = 0;
  while (a < total) {
    let n = 0;
    for (let sum = 0; a + n < total && sum + single[a + n] <= maxBytes; n++) sum += single[a + n];
    n = Math.max(1, n);
    let best = await pick(src, range(a, n));
    while (best.length > maxBytes && n > 1) best = await pick(src, range(a, --n));
    while (a + n < total) {
      const more = await pick(src, range(a, n + 1));
      if (more.length > maxBytes) break;
      best = more;
      n++;
    }
    if (best.length > maxBytes) over.push(a + 1);
    files.push(pdfOut(`${base}-part-${files.length + 1}.pdf`, best));
    a += n;
  }
  const res = await oneOrZip(files, `${base}-split.zip`);
  const mb = (maxBytes / 1024 / 1024).toFixed(maxBytes < 1024 * 1024 ? 2 : 1);
  return {
    ...res,
    note: `${files.length} file${files.length === 1 ? "" : "s"}, each up to ${mb} MB.${over.length ? ` Page${over.length === 1 ? "" : "s"} ${over.join(", ")} ${over.length === 1 ? "is" : "are"} larger than that on ${over.length === 1 ? "its" : "their"} own, so ${over.length === 1 ? "it has" : "they have"} a file of ${over.length === 1 ? "its" : "their"} own.` : ""}`,
  };
}

/** Extract 1-based pages into one PDF, or one PDF per page. */
export async function extract(input: { name: string; bytes: Uint8Array }, pages: number[], separate: boolean): Promise<OpResult> {
  const src = await openPdf(input.bytes, input.name);
  const total = src.getPageCount();
  const list = pages.filter((p) => p >= 1 && p <= total);
  if (!list.length) throw new PdfOpError("RANGE", "Select at least one page to extract.");
  const base = baseName(input.name);
  if (!separate) return { file: pdfOut(`${base}-extracted.pdf`, await pick(src, list.map((p) => p - 1))), count: 1 };
  const files: OutFile[] = [];
  for (const p of list) files.push(pdfOut(`${base}-page-${p}.pdf`, await pick(src, [p - 1])));
  return oneOrZip(files, `${base}-pages.zip`);
}

export async function removePages(input: { name: string; bytes: Uint8Array }, remove: number[]): Promise<OpResult> {
  const src = await openPdf(input.bytes, input.name);
  const total = src.getPageCount();
  const drop = new Set(remove.filter((p) => p >= 1 && p <= total));
  if (!drop.size) throw new PdfOpError("RANGE", "Select at least one page to remove.");
  if (drop.size >= total) throw new PdfOpError("RANGE", "You can't remove every page. Keep at least one.");
  for (const p of [...drop].sort((a, b) => b - a)) src.removePage(p - 1);
  return { file: pdfOut(`${baseName(input.name)}-edited.pdf`, await save(src)), count: 1 };
}

/** Organize: new page order; src = 1-based source page or 0 for a blank page; rotate = extra degrees. */
export async function organize(input: { name: string; bytes: Uint8Array }, items: Array<{ src: number; rotate: number }>): Promise<OpResult> {
  const src = await openPdf(input.bytes, input.name);
  const total = src.getPageCount();
  if (!items.length) throw new PdfOpError("RANGE", "Keep at least one page.");
  const out = await PDFDocument.create();
  const used = items.filter((it) => it.src >= 1 && it.src <= total).map((it) => it.src - 1);
  const copied = await out.copyPages(src, used);
  let k = 0;
  let lastSize: [number, number] = [595.28, 841.89];
  for (const it of items) {
    let page: PDFPage;
    if (it.src >= 1 && it.src <= total) {
      page = out.addPage(copied[k++]);
      const { width, height } = page.getSize();
      lastSize = [width, height];
    } else {
      page = out.addPage(lastSize);
    }
    const extra = norm(it.rotate);
    if (extra) page.setRotation(degrees(norm(page.getRotation().angle + extra)));
  }
  return { file: pdfOut(`${baseName(input.name)}-organized.pdf`, await save(out)), count: 1 };
}

// ---------------------------------------------------------------- Edit group

const norm = (a: number) => (((Math.round(a / 90) * 90) % 360) + 360) % 360;

/** Rotate: per 1-based page extra degrees (pages not listed keep their rotation). */
export async function rotate(input: { name: string; bytes: Uint8Array }, perPage: Record<number, number>): Promise<OpResult> {
  const src = await openPdf(input.bytes, input.name);
  let changed = 0;
  src.getPages().forEach((page, i) => {
    const extra = norm(perPage[i + 1] ?? 0);
    if (!extra) return;
    page.setRotation(degrees(norm(page.getRotation().angle + extra)));
    changed++;
  });
  if (!changed) throw new PdfOpError("NOTHING", "Choose a rotation for at least one page.");
  return { file: pdfOut(`${baseName(input.name)}-rotated.pdf`, await save(src)), count: 1 };
}

/** Visible box of a page in user space. */
function box(page: PDFPage) {
  const b = page.getCropBox();
  return { x: b.x, y: b.y, w: b.width, h: b.height, r: norm(page.getRotation().angle) };
}

/** Visual size (as the reader sees the page, after /Rotate). */
function visualSize(page: PDFPage): [number, number] {
  const { w, h, r } = box(page);
  return r === 90 || r === 270 ? [h, w] : [w, h];
}

/** Visual point (origin bottom-left of what the reader sees) -> user-space point. */
function toUser(page: PDFPage, vx: number, vy: number): { x: number; y: number } {
  const { x, y, w, h, r } = box(page);
  if (r === 90) return { x: x + w - vy, y: y + vx };
  if (r === 180) return { x: x + w - vx, y: y + h - vy };
  if (r === 270) return { x: x + vy, y: y + h - vx };
  return { x: x + vx, y: y + vy };
}

function hexColor(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1], 16) : 0;
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

/**
 * Draws upright text whose visual baseline-left corner is (vx, vy), rotated `angle` degrees
 * counter-clockwise as seen by the reader.
 */
function drawVisualText(page: PDFPage, text: string, vx: number, vy: number, o: { font: PDFFont; size: number; color: string; opacity?: number; angle?: number }) {
  const p = toUser(page, vx, vy);
  page.drawText(text, {
    x: p.x,
    y: p.y,
    size: o.size,
    font: o.font,
    color: hexColor(o.color),
    opacity: o.opacity ?? 1,
    rotate: degrees(box(page).r + (o.angle ?? 0)),
  });
}

/** BUG-1669 / BUG-1671: text style shared by Page numbers and Watermark. */
export type FontFamily = "helvetica" | "times" | "courier";
export type TextStyle = { family?: FontFamily; bold?: boolean; italic?: boolean; underline?: boolean };

function stdFont(doc: PDFDocument, st: TextStyle): Promise<PDFFont> {
  const b = !!st.bold;
  const i = !!st.italic;
  const f = st.family || "helvetica";
  const name =
    f === "times"
      ? b && i ? StandardFonts.TimesRomanBoldItalic : b ? StandardFonts.TimesRomanBold : i ? StandardFonts.TimesRomanItalic : StandardFonts.TimesRoman
      : f === "courier"
        ? b && i ? StandardFonts.CourierBoldOblique : b ? StandardFonts.CourierBold : i ? StandardFonts.CourierOblique : StandardFonts.Courier
        : b && i ? StandardFonts.HelveticaBoldOblique : b ? StandardFonts.HelveticaBold : i ? StandardFonts.HelveticaOblique : StandardFonts.Helvetica;
  return doc.embedFont(name);
}

/** Text Helvetica & co. cannot encode (WinAnsi): it is shaped with HarfBuzz and an embedded Noto font. */
const NEEDS_UNICODE = /[^\u0000-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac]/;

/** Underline from the visual point (vx, vy) along the text angle. */
function drawUnderline(page: PDFPage, vx: number, vy: number, width: number, o: { size: number; color: string; opacity?: number; angle?: number }) {
  const rad = ((o.angle ?? 0) * Math.PI) / 180;
  const off = o.size * 0.12;
  const ax = vx + off * Math.sin(rad);
  const ay = vy - off * Math.cos(rad);
  const a = toUser(page, ax, ay);
  const b = toUser(page, ax + width * Math.cos(rad), ay + width * Math.sin(rad));
  page.drawLine({ start: { x: a.x, y: a.y }, end: { x: b.x, y: b.y }, thickness: Math.max(0.5, o.size * 0.06), color: hexColor(o.color), opacity: o.opacity ?? 1 });
}

/**
 * BUG-1670 / BUG-1672: "below the content". Everything drawn on this page by pdf-lib (one content
 * stream it appends) is moved in front of the page's own content, so the page paints over it.
 */
function sendDrawingBehind(page: PDFPage) {
  const ref = (page as unknown as { contentStreamRef?: import("pdf-lib").PDFRef }).contentStreamRef;
  const contents = page.node.Contents();
  if (!ref || !contents || !("asArray" in contents)) return;
  const arr = contents as import("pdf-lib").PDFArray;
  const at = arr.asArray().findIndex((x) => x === ref);
  if (at <= 0) return;
  arr.remove(at);
  arr.insert(0, ref);
}

export type NumberPos = "tl" | "tc" | "tr" | "bl" | "bc" | "br";
export type NumberFormat = "n" | "page-n" | "n-of-total" | "page-n-of-total" | "custom";

/**
 * Label of a page number. Templates (BUG-1667, iLovePDF tokens): {n} = this number, {p} = last number,
 * {r} = how many pages are numbered, {rf} = last number counting from the start number (same as {p}).
 */
/**
 * Text of one page number. Custom template tokens (BUG-1737, as on iLovePDF): {n} = this page's number,
 * {p} = total pages of the document, {r} = pages numbered (the range), {rf} = last number printed
 * (the range counted from the start number).
 */
export function numberLabel(format: NumberFormat, n: number, last: number, template?: string, count?: number, total?: number): string {
  if (format === "custom") {
    const r = String(count ?? last);
    return (template || "{n}").slice(0, 80).replace(/\{rf\}/g, String(last)).replace(/\{r\}/g, r).replace(/\{n\}/g, String(n)).replace(/\{p\}/g, String(total ?? last));
  }
  return format === "page-n" ? `Page ${n}` : format === "n-of-total" ? `${n} / ${last}` : format === "page-n-of-total" ? `Page ${n} of ${last}` : String(n);
}

export async function pageNumbers(
  input: { name: string; bytes: Uint8Array },
  o: {
    position: NumberPos;
    start: number;
    from: number;
    to: number;
    format: NumberFormat;
    size: number;
    margin: number;
    color: string;
    /** first page of the range is a cover: no number on it, numbering starts on the next page */
    skipFirst?: boolean;
    /** BUG-1668: facing pages: left / right positions are mirrored on even pages (outer edge) */
    facing?: boolean;
    /** BUG-1667: text with {n} {p} {r} {rf} when format is "custom" */
    template?: string;
  } & TextStyle
): Promise<OpResult> {
  const doc = await openPdf(input.bytes, input.name);
  const pages = doc.getPages();
  const total = pages.length;
  const from0 = Math.max(1, Math.min(total, o.from || 1));
  const to = Math.max(from0, Math.min(total, o.to || total));
  const from = o.skipFirst && to > from0 ? from0 + 1 : from0;
  const count = to - from + 1;
  const size = Math.max(6, Math.min(48, o.size || 11));
  const margin = Math.max(6, Math.min(120, o.margin || 28));
  const color = o.color || "#111111";
  const start = o.start ?? 1;
  const last = start + count - 1;
  const labels = Array.from({ length: count }, (_, k) => numberLabel(o.format, start + k, last, o.template, count, total));
  const unicode = labels.some((l) => NEEDS_UNICODE.test(l));
  const font = unicode ? null : await stdFont(doc, o);
  const uni = unicode ? await unicodeShaper(doc, !!o.bold) : null;
  for (let i = from; i <= to; i++) {
    const label = labels[i - from];
    if (!label.trim()) continue;
    const page = pages[i - 1];
    const [vw, vh] = visualSize(page);
    const shaped = uni ? await uni.shape(label) : null;
    const tw = font ? font.widthOfTextAtSize(label, size) : shaped!.width * size;
    // facing pages: page 1 of a book is a right-hand page; even pages are left-hand pages
    const mirror = o.facing && i % 2 === 0;
    const side = o.position.endsWith("l") ? (mirror ? "r" : "l") : o.position.endsWith("r") ? (mirror ? "l" : "r") : "c";
    const vx = side === "l" ? margin : side === "r" ? vw - margin - tw : (vw - tw) / 2;
    const vy = o.position.startsWith("t") ? vh - margin - size * 0.75 : margin;
    if (font) drawVisualText(page, label, vx, vy, { font, size, color });
    else {
      const p = toUser(page, vx, vy);
      const c = hexColor(color);
      shaped!.draw(page, { x: p.x, y: p.y, size, rgb: [c.red, c.green, c.blue], angle: box(page).r, opacity: 1 });
    }
    if (o.underline) drawUnderline(page, vx, vy, tw, { size, color });
  }
  if (uni) await uni.embed();
  return { file: pdfOut(`${baseName(input.name)}-numbered.pdf`, await save(doc)), count: 1 };
}

export type WmPos = "center" | "tl" | "tc" | "tr" | "ml" | "mr" | "bl" | "bc" | "br" | "tile";

/** Shaped Unicode text for one document: shape many labels, embed the fonts once (lazy HarfBuzz). */
async function unicodeShaper(doc: PDFDocument, bold: boolean) {
  const sh = await import("./edit/shape");
  const fonts = sh.shapedFonts(doc, async (file) => {
    const r = await fetch(`/fonts/pdf/${file}`);
    if (!r.ok) throw new PdfOpError("FONT", "The font could not be loaded. Check your connection and try again.");
    return new Uint8Array(await r.arrayBuffer());
  });
  const naskh = bold ? "NotoNaskhArabic-Bold.ttf" : "NotoNaskhArabic-Regular.ttf";
  const sans = bold ? "NotoSans-Bold.ttf" : "NotoSans-Regular.ttf";
  return {
    async shape(text: string) {
      const line = await sh.shapeLine(text.replace(/\s+/g, " "), (seg, rtl) => fonts.get(rtl || /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.test(seg) ? naskh : sans));
      return {
        width: line.width,
        draw: (page: PDFPage, o: { x: number; y: number; size: number; rgb: [number, number, number]; angle: number; opacity: number }) => sh.drawShapedRotated(page, line, o),
      };
    },
    embed: () => fonts.embedAll(),
  };
}

/** Shaped Unicode watermark text (lazy: HarfBuzz + fontkit load only for non-Latin text). */
async function unicodeStamp(doc: PDFDocument, text: string, bold: boolean) {
  const sh = await import("./edit/shape");
  const fonts = sh.shapedFonts(doc, async (file) => {
    const r = await fetch(`/fonts/pdf/${file}`);
    if (!r.ok) throw new PdfOpError("FONT", "The watermark font could not be loaded. Check your connection and try again.");
    return new Uint8Array(await r.arrayBuffer());
  });
  const naskh = bold ? "NotoNaskhArabic-Bold.ttf" : "NotoNaskhArabic-Regular.ttf";
  const sans = bold ? "NotoSans-Bold.ttf" : "NotoSans-Regular.ttf";
  const line = await sh.shapeLine(text.replace(/\s+/g, " "), (seg, rtl) => fonts.get(rtl || /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.test(seg) ? naskh : sans));
  return {
    width: line.width,
    draw: (page: PDFPage, o: { x: number; y: number; size: number; rgb: [number, number, number]; angle: number; opacity: number }) => sh.drawShapedRotated(page, line, o),
    embed: () => fonts.embedAll(),
  };
}

export async function watermark(
  input: { name: string; bytes: Uint8Array },
  o: {
    mode: "text" | "image";
    text?: string;
    size?: number;
    color?: string;
    bold?: boolean;
    image?: { bytes: Uint8Array; type: "png" | "jpg" };
    scale?: number;
    opacity: number;
    angle: number;
    position: WmPos;
    from?: number;
    to?: number;
    /** BUG-1670: "below" puts the stamp under the page content */
    layer?: "over" | "below";
  } & TextStyle
): Promise<OpResult> {
  const doc = await openPdf(input.bytes, input.name);
  const pages = doc.getPages();
  const total = pages.length;
  const from = Math.max(1, Math.min(total, o.from || 1));
  const to = Math.max(from, Math.min(total, o.to || total));
  const opacity = Math.max(0.05, Math.min(1, o.opacity));
  const angle = Math.max(-360, Math.min(360, o.angle || 0));
  // BUG-1673: text Helvetica cannot encode (Urdu, Arabic, Hindi, emoji-free Unicode) is shaped with
  // HarfBuzz and drawn with an embedded Noto font; plain Latin text keeps Helvetica (unchanged output).
  const rawText = (o.text || "").trim().slice(0, 120);
  const unicode = o.mode === "text" && NEEDS_UNICODE.test(rawText);
  const font = o.mode === "text" && !unicode ? await stdFont(doc, o) : null;
  const uni = unicode ? await unicodeStamp(doc, rawText, !!o.bold) : null;
  const img = o.mode === "image" && o.image ? (o.image.type === "png" ? await doc.embedPng(o.image.bytes) : await doc.embedJpg(o.image.bytes)) : null;
  if (o.mode === "text" && !(o.text || "").trim()) throw new PdfOpError("NOTHING", "Type the watermark text.");
  if (o.mode === "image" && !img) throw new PdfOpError("NOTHING", "Choose a watermark image.");
  const text = (o.text || "").trim().slice(0, 120);
  const rad = (angle * Math.PI) / 180;

  for (let i = from; i <= to; i++) {
    const page = pages[i - 1];
    const [vw, vh] = visualSize(page);
    let w: number;
    let h: number;
    let size = 0;
    if (font || uni) {
      size = Math.max(8, Math.min(200, o.size || 48));
      w = font ? font.widthOfTextAtSize(text, size) : uni!.width * size;
      h = size * 0.72;
    } else {
      const s = Math.max(0.05, Math.min(1, o.scale ?? 0.4));
      const fit = Math.min((vw * s) / img!.width, (vh * s) / img!.height);
      w = img!.width * fit;
      h = img!.height * fit;
    }
    // Spots are the visual centre of the stamp; the stamp is rotated around that centre.
    const pad = 36;
    const cx = (k: string) => (k.endsWith("l") ? pad + w / 2 : k.endsWith("r") ? vw - pad - w / 2 : vw / 2);
    const cy = (k: string) => (k.startsWith("t") ? vh - pad - h / 2 : k.startsWith("b") ? pad + h / 2 : vh / 2);
    const spots: Array<[number, number]> = [];
    if (o.position === "tile") {
      const stepX = Math.max(w * Math.abs(Math.cos(rad)) + h * Math.abs(Math.sin(rad)), 60) + 70;
      const stepY = Math.max(w * Math.abs(Math.sin(rad)) + h * Math.abs(Math.cos(rad)), 40) + 70;
      for (let y = stepY / 2; y < vh + stepY / 2; y += stepY) for (let x = stepX / 2; x < vw + stepX / 2; x += stepX) spots.push([x, y]);
    } else {
      const k = o.position === "center" ? "mc" : o.position === "ml" ? "ml" : o.position === "mr" ? "mr" : o.position;
      spots.push([cx(k), cy(k)]);
    }
    for (const [sx, sy] of spots) {
      // Bottom-left corner of the (rotated) stamp, so that its centre lands on (sx, sy).
      const vx = sx - (w / 2) * Math.cos(rad) + (h / 2) * Math.sin(rad);
      const vy = sy - (w / 2) * Math.sin(rad) - (h / 2) * Math.cos(rad);
      if (font) {
        drawVisualText(page, text, vx, vy, { font, size, color: o.color || "#e5484d", opacity, angle });
        if (o.underline) drawUnderline(page, vx, vy, w, { size, color: o.color || "#e5484d", opacity, angle });
      } else if (uni) {
        const p = toUser(page, vx, vy);
        const c = hexColor(o.color || "#e5484d");
        uni.draw(page, { x: p.x, y: p.y, size, rgb: [c.red, c.green, c.blue], angle: box(page).r + angle, opacity });
        if (o.underline) drawUnderline(page, vx, vy, w, { size, color: o.color || "#e5484d", opacity, angle });
      } else {
        const p = toUser(page, vx, vy);
        page.drawImage(img!, { x: p.x, y: p.y, width: w, height: h, opacity, rotate: degrees(box(page).r + angle) });
      }
    }
    if (o.layer === "below") sendDrawingBehind(page);
  }
  if (uni) await uni.embed();
  return { file: pdfOut(`${baseName(input.name)}-watermarked.pdf`, await save(doc)), count: 1 };
}

/**
 * Crop: margins (points) as the reader sees the page. `pages` = 1-based list, empty = all pages.
 * Sets CropBox and MediaBox so every viewer shows the same area.
 */
export async function crop(
  input: { name: string; bytes: Uint8Array },
  m: { top: number; right: number; bottom: number; left: number; unit?: "pct" | "pt" },
  pages: number[]
): Promise<OpResult> {
  const doc = await openPdf(input.bytes, input.name);
  const all = doc.getPages();
  const targets = pages.length ? pages.filter((p) => p >= 1 && p <= all.length) : all.map((_, i) => i + 1);
  if (!targets.length) throw new PdfOpError("RANGE", "Select at least one page to crop.");
  for (const n of targets) {
    const page = all[n - 1];
    const { x, y, w, h, r } = box(page);
    const [vw, vh] = r === 90 || r === 270 ? [h, w] : [w, h];
    const conv = (v: number, side: number) => Math.max(0, m.unit === "pct" ? (side * v) / 100 : v);
    const v = { top: conv(m.top, vh), right: conv(m.right, vw), bottom: conv(m.bottom, vh), left: conv(m.left, vw) };
    // Visual sides -> user-space sides.
    const u =
      r === 90
        ? { left: v.bottom, right: v.top, bottom: v.left, top: v.right }
        : r === 180
          ? { left: v.right, right: v.left, bottom: v.top, top: v.bottom }
          : r === 270
            ? { left: v.top, right: v.bottom, bottom: v.right, top: v.left }
            : { left: v.left, right: v.right, bottom: v.bottom, top: v.top };
    const nw = w - u.left - u.right;
    const nh = h - u.bottom - u.top;
    if (nw < 36 || nh < 36) throw new PdfOpError("RANGE", `The crop is too big for page ${n}. Use smaller margins.`);
    page.setMediaBox(x + u.left, y + u.bottom, nw, nh);
    page.setCropBox(x + u.left, y + u.bottom, nw, nh);
  }
  return { file: pdfOut(`${baseName(input.name)}-cropped.pdf`, await save(doc)), count: 1 };
}

// ---------------------------------------------------------------- Convert group

export type PageSize = "fit" | "a4" | "letter";
export type Orientation = "auto" | "portrait" | "landscape";
const SIZES: Record<Exclude<PageSize, "fit">, [number, number]> = { a4: [595.28, 841.89], letter: [612, 792] };

/**
 * Images (already JPEG or PNG bytes, upright) -> one PDF, one image per page. BUG-1691: each image
 * can be turned (`rotate`, clockwise 0 / 90 / 180 / 270), and `separate` gives one PDF per image (ZIP).
 */
export async function imagesToPdf(
  images: Array<{ name: string; bytes: Uint8Array; type: "jpg" | "png"; rotate?: number }>,
  o: { size: PageSize; orientation: Orientation; margin: number; separate?: boolean }
): Promise<OpResult> {
  if (!images.length) throw new PdfOpError("FILES", "Add at least one image.");
  if (o.separate && images.length > 1) {
    const outs: OutFile[] = [];
    for (const im of images) outs.push((await imagesToPdf([im], { ...o, separate: false })).file);
    return oneOrZip(outs, `${baseName(images[0].name)}-images.zip`);
  }
  const doc = await PDFDocument.create();
  const margin = Math.max(0, Math.min(72, o.margin || 0));
  for (const im of images) {
    let img;
    try {
      img = im.type === "png" ? await doc.embedPng(im.bytes) : await doc.embedJpg(im.bytes);
    } catch {
      throw new PdfOpError("BAD_IMAGE", `"${im.name}" could not be read as an image.`);
    }
    const rot = ((((Math.round((im.rotate ?? 0) / 90) * 90) % 360) + 360) % 360) as 0 | 90 | 180 | 270;
    const side = rot === 90 || rot === 270;
    // size of the image as it will be seen (turned)
    const iw = side ? img.height : img.width;
    const ih = side ? img.width : img.height;
    const landscapeImg = iw > ih;
    let pw: number;
    let ph: number;
    if (o.size === "fit") {
      // 1 image px = 0.75 pt (96 dpi), capped to a sane page size.
      const k = Math.min(1, 1440 / Math.max(iw * 0.75, ih * 0.75));
      pw = iw * 0.75 * k + margin * 2;
      ph = ih * 0.75 * k + margin * 2;
    } else {
      const [a, b] = SIZES[o.size];
      const land = o.orientation === "landscape" || (o.orientation === "auto" && landscapeImg);
      [pw, ph] = land ? [b, a] : [a, b];
    }
    const page = doc.addPage([pw, ph]);
    const fit = Math.min((pw - margin * 2) / iw, (ph - margin * 2) / ih);
    const w = img.width * fit;
    const h = img.height * fit;
    const cx = pw / 2;
    const cy = ph / 2;
    // pdf-lib turns counter-clockwise around (x, y): place the corner so the turned image is centred
    if (rot === 0) page.drawImage(img, { x: cx - w / 2, y: cy - h / 2, width: w, height: h });
    else if (rot === 90) page.drawImage(img, { x: cx - h / 2, y: cy + w / 2, width: w, height: h, rotate: degrees(-90) });
    else if (rot === 180) page.drawImage(img, { x: cx + w / 2, y: cy + h / 2, width: w, height: h, rotate: degrees(180) });
    else page.drawImage(img, { x: cx + h / 2, y: cy - w / 2, width: w, height: h, rotate: degrees(90) });
  }
  return { file: pdfOut(`${baseName(images[0].name)}${images.length > 1 ? "-images" : ""}.pdf`, await save(doc)), count: 1 };
}

/** Page count (used to validate before the UI loads pdf.js). */
export async function pageCount(bytes: Uint8Array, name: string): Promise<number> {
  return (await openPdf(bytes, name)).getPageCount();
}
