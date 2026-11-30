/**
 * PDF operations with pdf-lib. Pure: bytes in, bytes out. They run inside the PDF Web Worker
 * (pdf.worker.ts) so big files never freeze the page; client.ts falls back to the main thread.
 */
import { PDFDocument, StandardFonts, degrees, rgb, type PDFPage, type PDFFont } from "pdf-lib";
import { zipFiles, type OutFile } from "./zip";
import { baseName } from "./ranges";

export { zipFiles, type OutFile };
export type OpResult = { file: OutFile; count: number };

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

export async function merge(inputs: Array<{ name: string; bytes: Uint8Array }>): Promise<OpResult> {
  if (inputs.length < 2) throw new PdfOpError("FILES", "Add at least 2 PDFs to merge.");
  const out = await PDFDocument.create();
  for (const f of inputs) {
    const src = await openPdf(f.bytes, f.name);
    const pages = await out.copyPages(src, src.getPageIndices());
    for (const p of pages) out.addPage(p);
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

export type NumberPos = "tl" | "tc" | "tr" | "bl" | "bc" | "br";
export type NumberFormat = "n" | "page-n" | "n-of-total" | "page-n-of-total";

export async function pageNumbers(
  input: { name: string; bytes: Uint8Array },
  o: { position: NumberPos; start: number; from: number; to: number; format: NumberFormat; size: number; margin: number; color: string; skipFirst?: boolean }
): Promise<OpResult> {
  const doc = await openPdf(input.bytes, input.name);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const total = pages.length;
  const from = Math.max(1, Math.min(total, o.from || 1));
  const to = Math.max(from, Math.min(total, o.to || total));
  const count = to - from + 1;
  const size = Math.max(6, Math.min(48, o.size || 11));
  const margin = Math.max(6, Math.min(120, o.margin || 28));
  for (let i = from; i <= to; i++) {
    const n = (o.start || 1) + (i - from);
    const last = (o.start || 1) + count - 1;
    const label =
      o.format === "page-n" ? `Page ${n}` : o.format === "n-of-total" ? `${n} / ${last}` : o.format === "page-n-of-total" ? `Page ${n} of ${last}` : String(n);
    const page = pages[i - 1];
    const [vw, vh] = visualSize(page);
    const tw = font.widthOfTextAtSize(label, size);
    const vx = o.position.endsWith("l") ? margin : o.position.endsWith("r") ? vw - margin - tw : (vw - tw) / 2;
    const vy = o.position.startsWith("t") ? vh - margin - size * 0.75 : margin;
    drawVisualText(page, label, vx, vy, { font, size, color: o.color || "#111111" });
  }
  return { file: pdfOut(`${baseName(input.name)}-numbered.pdf`, await save(doc)), count: 1 };
}

export type WmPos = "center" | "tl" | "tc" | "tr" | "ml" | "mr" | "bl" | "bc" | "br" | "tile";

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
  }
): Promise<OpResult> {
  const doc = await openPdf(input.bytes, input.name);
  const pages = doc.getPages();
  const total = pages.length;
  const from = Math.max(1, Math.min(total, o.from || 1));
  const to = Math.max(from, Math.min(total, o.to || total));
  const opacity = Math.max(0.05, Math.min(1, o.opacity));
  const angle = Math.max(-180, Math.min(180, o.angle || 0));
  // BUG-1673: text Helvetica cannot encode (Urdu, Arabic, Hindi, emoji-free Unicode) is shaped with
  // HarfBuzz and drawn with an embedded Noto font; plain Latin text keeps Helvetica (unchanged output).
  const rawText = (o.text || "").trim().slice(0, 120);
  const unicode = o.mode === "text" && /[^\u0000-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac]/.test(rawText);
  const font = o.mode === "text" && !unicode ? await doc.embedFont(o.bold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica) : null;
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
      } else if (uni) {
        const p = toUser(page, vx, vy);
        const c = hexColor(o.color || "#e5484d");
        uni.draw(page, { x: p.x, y: p.y, size, rgb: [c.red, c.green, c.blue], angle: box(page).r + angle, opacity });
      } else {
        const p = toUser(page, vx, vy);
        page.drawImage(img!, { x: p.x, y: p.y, width: w, height: h, opacity, rotate: degrees(box(page).r + angle) });
      }
    }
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

/** Images (already JPEG or PNG bytes, upright) -> one PDF, one image per page. */
export async function imagesToPdf(
  images: Array<{ name: string; bytes: Uint8Array; type: "jpg" | "png" }>,
  o: { size: PageSize; orientation: Orientation; margin: number }
): Promise<OpResult> {
  if (!images.length) throw new PdfOpError("FILES", "Add at least one image.");
  const doc = await PDFDocument.create();
  const margin = Math.max(0, Math.min(72, o.margin || 0));
  for (const im of images) {
    let img;
    try {
      img = im.type === "png" ? await doc.embedPng(im.bytes) : await doc.embedJpg(im.bytes);
    } catch {
      throw new PdfOpError("BAD_IMAGE", `"${im.name}" could not be read as an image.`);
    }
    const landscapeImg = img.width > img.height;
    let pw: number;
    let ph: number;
    if (o.size === "fit") {
      // 1 image px = 0.75 pt (96 dpi), capped to a sane page size.
      const k = Math.min(1, 1440 / Math.max(img.width * 0.75, img.height * 0.75));
      pw = img.width * 0.75 * k + margin * 2;
      ph = img.height * 0.75 * k + margin * 2;
    } else {
      const [a, b] = SIZES[o.size];
      const land = o.orientation === "landscape" || (o.orientation === "auto" && landscapeImg);
      [pw, ph] = land ? [b, a] : [a, b];
    }
    const page = doc.addPage([pw, ph]);
    const fit = Math.min((pw - margin * 2) / img.width, (ph - margin * 2) / img.height);
    const w = img.width * fit;
    const h = img.height * fit;
    page.drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
  }
  return { file: pdfOut(`${baseName(images[0].name)}${images.length > 1 ? "-images" : ""}.pdf`, await save(doc)), count: 1 };
}

/** Page count (used to validate before the UI loads pdf.js). */
export async function pageCount(bytes: Uint8Array, name: string): Promise<number> {
  return (await openPdf(bytes, name)).getPageCount();
}
