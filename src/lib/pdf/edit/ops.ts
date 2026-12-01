/**
 * Editor engine (Edit PDF, Sign PDF, PDF Forms, Compare report): pdf-lib + fontkit, run in its own
 * Web Worker (edit.worker.ts). Fonts with Unicode / Urdu support are fetched from /fonts/pdf only
 * when the text needs them, and embedded as subsets.
 */
import fontkit from "@pdf-lib/fontkit";
import {
  BlendMode,
  LineCapStyle,
  PDFDocument,
  PDFArray,
  PDFDict,
  PDFNumber,
  PDFHexString,
  PDFName,
  PDFRef,
  PDFStream,
  TextRenderingMode,
  setTextRenderingMode,
  PDFString,
  PDFTextField,
  PDFCheckBox,
  PDFRadioGroup,
  PDFDropdown,
  PDFOptionList,
  StandardFonts,
  concatTransformationMatrix,
  degrees,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  type PDFFont,
  type PDFPage,
} from "pdf-lib";
import { openPdf, PdfOpError, type OpResult } from "../ops";
import { baseName } from "../ranges";
import { ATTACH_MAX, ROTATABLE, RTL_RE, safeLinkUrl, type Attachment, type Bookmark, type LinkObj, type DiffBox, type EditObj, type FieldObj, type FontKey, type FormFieldInfo, type FormValues, type TextEditObj, type TextObj, editAlign, editChanged, fitRight } from "./types";
import { SYMBOLS, squigglePath } from "./symbols";
import { drawShaped, loadHarfBuzz, paragraphRtl, shapeLine, shapedFonts, type ShapedFont } from "./shape";
import { removeText, sharedContentRefs, type Target } from "./content";
import { scrubDocument } from "./scrub";

export { PdfOpError };

const PDF = "application/pdf";

async function save(doc: PDFDocument): Promise<Uint8Array> {
  doc.setProducer("ResumeBuilder PDF Tools");
  doc.setCreator("ResumeBuilder");
  return doc.save({ useObjectStreams: true });
}

// ---------------------------------------------------------------- geometry

const norm = (a: number) => (((Math.round(a / 90) * 90) % 360) + 360) % 360;

function geo(page: PDFPage) {
  const b = page.getCropBox();
  const r = norm(page.getRotation().angle);
  const W = r === 90 || r === 270 ? b.height : b.width;
  const H = r === 90 || r === 270 ? b.width : b.height;
  return { X: b.x, Y: b.y, w: b.width, h: b.height, r, W, H };
}

/** Matrix: visual space (origin bottom-left as the reader sees it) -> user space. */
function visualMatrix(page: PDFPage): [number, number, number, number, number, number] {
  const { X, Y, w, h, r } = geo(page);
  if (r === 90) return [0, 1, -1, 0, X + w, Y];
  if (r === 180) return [-1, 0, 0, -1, X + w, Y + h];
  if (r === 270) return [0, -1, 1, 0, X, Y + h];
  return [1, 0, 0, 1, X, Y];
}

/** Visual top-left point -> user space. */
function toUser(page: PDFPage, x: number, yTop: number) {
  const [a, b, c, d, e, f] = visualMatrix(page);
  const vy = geo(page).H - yTop;
  return { x: a * x + c * vy + e, y: b * x + d * vy + f };
}

/** User-space point -> visual top-left point. */
function fromUser(page: PDFPage, ux: number, uy: number) {
  const { X, Y, w, h, r, H } = geo(page);
  let vx: number, vy: number;
  if (r === 90) [vx, vy] = [uy - Y, X + w - ux];
  else if (r === 180) [vx, vy] = [X + w - ux, Y + h - uy];
  else if (r === 270) [vx, vy] = [Y + h - uy, ux - X];
  else [vx, vy] = [ux - X, uy - Y];
  return { x: vx, y: H - vy };
}

function userRect(page: PDFPage, o: { x: number; y: number; w: number; h: number }) {
  const a = toUser(page, o.x, o.y);
  const b = toUser(page, o.x + o.w, o.y + o.h);
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
}

/** Wraps the page's existing content in q/Q so our drawing starts from a clean graphics state. */
function isolate(doc: PDFDocument, page: PDFPage) {
  const node = page.node;
  node.normalize();
  const contents = node.Contents();
  if (!contents || !("insert" in contents)) return;
  const q = doc.context.register(doc.context.stream("q\n"));
  const Q = doc.context.register(doc.context.stream("\nQ\n"));
  contents.insert(0, q);
  contents.push(Q);
}

function color(hex: string | null | undefined) {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex || "").trim());
  const n = m ? parseInt(m[1], 16) : 0;
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

function rgbOf(hex: string | null | undefined): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex || "").trim());
  const v = m ? parseInt(m[1], 16) : 0;
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

function dataUrlBytes(src: string): Uint8Array {
  const i = src.indexOf(",");
  const bin = atob(i >= 0 ? src.slice(i + 1) : src);
  const out = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) out[k] = bin.charCodeAt(k);
  return out;
}

// ---------------------------------------------------------------- fonts

const fontBytes = new Map<string, Promise<Uint8Array>>();
function fetchFont(file: string): Promise<Uint8Array> {
  let p = fontBytes.get(file);
  if (!p) {
    const base = typeof self !== "undefined" && self.location ? self.location.href : "http://localhost/";
    p = fetch(new URL(file.startsWith("/") ? file : `/fonts/pdf/${file}`, base).toString())
      .then((r) => {
        if (!r.ok) throw new Error("font");
        return r.arrayBuffer();
      })
      .then((b) => new Uint8Array(b))
      .catch(() => {
        fontBytes.delete(file);
        throw new PdfOpError("FONT", "A font could not be loaded. Check your connection and try again.");
      });
    fontBytes.set(file, p);
  }
  return p;
}

/** Per-document font cache: standard fonts for plain Latin, Noto Sans / Noto Naskh Arabic otherwise. */
function fontBook(doc: PDFDocument) {
  const cache = new Map<string, Promise<PDFFont>>();
  const shaped = shapedFonts(doc, fetchFont);
  let kit = false;
  const custom = (file: string) => {
    if (!kit) {
      doc.registerFontkit(fontkit);
      kit = true;
    }
    let p = cache.get(file);
    if (!p) {
      p = fetchFont(file).then((b) => doc.embedFont(b, { subset: true }));
      cache.set(file, p);
    }
    return p;
  };
  const std = (name: StandardFonts) => {
    let p = cache.get(name);
    if (!p) {
      p = doc.embedFont(name);
      cache.set(name, p);
    }
    return p;
  };
  /** Font for one run of text. */
  const pick = async (text: string, key: FontKey, bold: boolean): Promise<PDFFont> => {
    if (RTL_RE.test(text)) return custom(bold ? "NotoNaskhArabic-Bold.ttf" : "NotoNaskhArabic-Regular.ttf");
    if (key === "serif" || key === "mono") {
      const f = await std(
        key === "serif" ? (bold ? StandardFonts.TimesRomanBold : StandardFonts.TimesRoman) : bold ? StandardFonts.CourierBold : StandardFonts.Courier
      );
      try {
        f.encodeText(text);
        return f;
      } catch {
        /* not WinAnsi: fall through to Noto Sans */
      }
    }
    return custom(bold ? "NotoSans-Bold.ttf" : "NotoSans-Regular.ttf");
  };
  /**
   * Shaped font for Arabic-script text and Edit Text. `face` "match" picks the closest face to the
   * original (Arimo = Arial metrics, Tinos = Times metrics), falling back to Noto when a glyph is missing.
   */
  const shapedFor = async (text: string, rtl: boolean, key: FontKey, bold: boolean, face: "noto" | "match"): Promise<ShapedFont> => {
    if (rtl || RTL_RE.test(text)) return shaped.get(bold ? "NotoNaskhArabic-Bold.ttf" : "NotoNaskhArabic-Regular.ttf");
    if (face === "match") {
      const file = key === "serif" ? (bold ? "/fonts/Tinos-Bold.ttf" : "/fonts/Tinos-Regular.ttf") : bold ? "/fonts/Arimo-Bold.ttf" : "/fonts/Arimo-Regular.ttf";
      const f = await shaped.get(file);
      if (f.covers(text)) return f;
    }
    return shaped.get(bold ? "NotoSans-Bold.ttf" : "NotoSans-Regular.ttf");
  };
  return Object.assign(pick, { shapedFor, embedShaped: () => shaped.embedAll() });
}

type Run = { text: string; rtl: boolean };

/** Splits a line into right-to-left (Arabic script) and left-to-right runs. Spaces join the run before them. */
export function bidiRuns(line: string): { runs: Run[]; rtl: boolean } {
  const runs: Run[] = [];
  let firstStrong: boolean | null = null;
  for (const ch of line) {
    const isRtl = RTL_RE.test(ch);
    const neutral = /[\s.,:;!?()\-"'،۔]/.test(ch);
    if (!neutral && firstStrong === null) firstStrong = isRtl;
    const last = runs[runs.length - 1];
    if (last && (neutral || last.rtl === isRtl)) last.text += ch;
    else runs.push({ text: ch, rtl: isRtl });
  }
  return { runs, rtl: Boolean(firstStrong) };
}

/** Baseline offset (in font sizes) from the top of a 1.3 line box, matching the editor's CSS. */
const BASELINE: Record<FontKey, number> = { sans: 1.04, serif: 0.99, mono: 0.92 };
export const LINE_HEIGHT = 1.3;

/** Word wrap for a box width (same rule as the editor: break on spaces, long words split). */
async function wrap(text: string, width: number, measure: (t: string, para: string) => Promise<number>): Promise<{ text: string; para: string }[]> {
  const out: { text: string; para: string }[] = [];
  for (const para of text.replace(/\r/g, "").split("\n")) {
    const words = para.split(/(\s+)/);
    let line = "";
    for (const wd of words) {
      const next = line + wd;
      if (!line || (await measure(next.trimEnd(), para)) <= width + 0.5) {
        line = next;
        continue;
      }
      out.push({ text: line.trimEnd(), para });
      line = wd.trimStart();
    }
    out.push({ text: line.trimEnd(), para });
  }
  return out;
}

async function drawText(page: PDFPage, o: TextObj, fonts: ReturnType<typeof fontBook>) {
  const { H } = geo(page);
  const size = Math.max(4, Math.min(200, o.size));
  const runWidth = async (r: Run) => (await fonts(r.text, o.font, o.bold)).widthOfTextAtSize(r.text, size);
  // BUG-1601/1640: lines with Arabic script, and every line of a right-to-left paragraph, are shaped
  // (HarfBuzz) with the paragraph's direction (first strong character, like the editor's CSS
  // `unicode-bidi: plaintext`); "start" (Auto) is the paragraph's start side, as in the editor (text-align: start).
  const shapedLine = (t: string, paraRtl: boolean) => shapeLine(t, (seg, rtl) => fonts.shapedFor(seg, rtl, o.font, o.bold, "noto"), paraRtl);
  const needsShaping = (t: string, para: string) => RTL_RE.test(t) || paragraphRtl(para);
  const measure = async (t: string, para: string) => {
    if (needsShaping(t, para)) return (await shapedLine(t, paragraphRtl(para))).width * size;
    let wsum = 0;
    for (const r of bidiRuns(t).runs) wsum += await runWidth(r);
    return wsum;
  };
  if (o.bg) page.drawRectangle({ x: o.x, y: H - o.y - o.h, width: o.w, height: o.h, color: color(o.bg), opacity: o.opacity ?? 1 });
  const lines = await wrap(o.text, o.w, measure);
  for (let i = 0; i < lines.length; i++) {
    const { text: line, para } = lines[i];
    if (!line) continue;
    const baselineY = o.y + (i * LINE_HEIGHT + BASELINE[o.font]) * size;
    if (needsShaping(line, para)) {
      const paraRtl = paragraphRtl(para);
      const sh = await shapedLine(line, paraRtl);
      const total = sh.width * size;
      const al = o.align === "start" ? (paraRtl ? "right" : "left") : o.align;
      const x0 = al === "center" ? o.x + (o.w - total) / 2 : al === "right" ? o.x + o.w - total : o.x;
      drawShaped(page, sh, x0, H - baselineY, size, rgbOf(o.color), Boolean(o.italic));
      if (o.underline) underlineAt(page, x0, H - baselineY, total, size, o.color, o.opacity ?? 1);
      continue;
    }
    const { runs, rtl } = bidiRuns(line);
    const ordered = rtl ? [...runs].reverse() : runs;
    const widths = await Promise.all(ordered.map(runWidth));
    const total = widths.reduce((a, b) => a + b, 0);
    const align = o.align === "start" ? "left" : o.align;
    let x = align === "center" ? o.x + (o.w - total) / 2 : align === "right" ? o.x + o.w - total : o.x;
    const baseline = o.y + (i * LINE_HEIGHT + BASELINE[o.font]) * size;
    for (let k = 0; k < ordered.length; k++) {
      const r = ordered[k];
      const font = await fonts(r.text, o.font, o.bold);
      // BUG-1661: italic = 12° slant (pdf-lib's ySkew shears x by y), works for every font
      page.drawText(r.text, { x, y: H - baseline, size, font, color: color(o.color), opacity: o.opacity ?? 1, ...(o.italic ? { ySkew: degrees(12) } : {}) });
      x += widths[k];
    }
    if (o.underline) underlineAt(page, x - total, H - baseline, total, size, o.color, o.opacity ?? 1);
  }
}

/** BUG-1661: underline below a line of text. */
function underlineAt(page: PDFPage, x: number, baseline: number, width: number, size: number, c: string, opacity: number) {
  const t = Math.max(0.5, size * 0.06);
  page.drawLine({ start: { x, y: baseline - size * 0.12 }, end: { x: x + width, y: baseline - size * 0.12 }, thickness: t, color: color(c), opacity });
}

/** BUG-1661: rotate what is drawn in between about the box centre (clockwise on screen). */
function withRotation(page: PDFPage, o: EditObj, H: number, draw: () => Promise<void>): Promise<void> {
  const deg = ((o.rotate ?? 0) % 360 + 360) % 360;
  if (!deg) return draw();
  const phi = (-deg * Math.PI) / 180; // screen clockwise = PDF (y-up) counter-clockwise negative
  const cx = o.x + o.w / 2;
  const cy = H - o.y - o.h / 2;
  const c = Math.cos(phi);
  const s = Math.sin(phi);
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(c, s, -s, c, cx - cx * c + cy * s, cy - cx * s - cy * c));
  return draw().finally(() => page.pushOperators(popGraphicsState()));
}

/**
 * Edit Text: whiteout (unless the original text was removed from the content stream), then the new
 * text on the original baselines, aligned like the original line.
 */
async function drawTextEdit(page: PDFPage, o: TextEditObj, fonts: ReturnType<typeof fontBook>, removed: boolean) {
  const { H } = geo(page);
  if (!removed) {
    const p = Math.max(0.6, o.size * 0.06);
    page.drawRectangle({ x: o.x - p, y: H - o.y - o.h - p, width: o.w + 2 * p, height: o.h + 2 * p, color: color(o.bg || "#ffffff"), opacity: 1 });
  }
  const size = Math.max(2, Math.min(300, o.size));
  const lines = o.text.replace(/\r/g, "").split("\n");
  const step = o.lineH || size * 1.2;
  // BUG-1726: shape with the block's own direction (an Urdu block stays right-to-left even when a
  // line starts with Latin, like the preview's dir="rtl"), and keep right-aligned lines on the
  // original right edge; when the new text is wider, the block shifts right just enough not to start
  // left of the page's text margin (the preview does the same).
  const shapedLines: Array<{ line: string; base: number; sh: Awaited<ReturnType<typeof shapeLine>> | null; wd: number }> = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/\s+$/, "");
    if (!line.trim()) continue;
    const base = o.lines[i] ?? (o.lines[o.lines.length - 1] ?? o.y + size) + step * (i - o.lines.length + 1);
    if (o.font === "mono" && !RTL_RE.test(line)) {
      const f = await fonts(line, "mono", o.bold);
      shapedLines.push({ line, base, sh: null, wd: f.widthOfTextAtSize(line, size) });
      continue;
    }
    const sh = await shapeLine(line, (seg, rtl) => fonts.shapedFor(seg, rtl, o.font, o.bold, "match"), o.rtl ? true : undefined);
    shapedLines.push({ line, base, sh, wd: sh.width * size });
  }
  const align = editAlign(o);
  const fit = align === "right" ? fitRight({ ...o, pageW: o.pageW ?? geo(page).W }, Math.max(0, ...shapedLines.map((l) => l.wd))) : { shift: 0, scale: 1 };
  const sz = size * fit.scale;
  for (const { line, base, sh, wd: wd0 } of shapedLines) {
    const wd = wd0 * fit.scale;
    const x = align === "right" ? o.x + o.w - wd + fit.shift : align === "center" ? o.x + (o.w - wd) / 2 : o.x;
    if (!sh) page.drawText(line, { x, y: H - base, size: sz, font: await fonts(line, "mono", o.bold), color: color(o.color) });
    else drawShaped(page, sh, x, H - base, sz, rgbOf(o.color), o.italic);
  }
}

// ---------------------------------------------------------------- Edit / Sign

async function drawObj(doc: PDFDocument, page: PDFPage, o: EditObj, fonts: ReturnType<typeof fontBook>) {
  if (o.rotate && ROTATABLE.has(o.kind)) return withRotation(page, o, geo(page).H, () => drawObjFlat(doc, page, o, fonts));
  return drawObjFlat(doc, page, o, fonts);
}

async function drawObjFlat(doc: PDFDocument, page: PDFPage, o: EditObj, fonts: ReturnType<typeof fontBook>) {
  const { H } = geo(page);
  const op = o.opacity ?? 1;
  const by = H - o.y - o.h;
  switch (o.kind) {
    case "text":
      return drawText(page, o, fonts);
    case "textedit":
      return drawTextEdit(page, o, fonts, false);
    case "image": {
      const bytes = dataUrlBytes(o.src);
      const img = o.mime === "image/png" ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
      page.drawImage(img, { x: o.x, y: by, width: o.w, height: o.h, opacity: op });
      return;
    }
    case "rect":
      page.drawRectangle({
        x: o.x,
        y: by,
        width: o.w,
        height: o.h,
        borderColor: o.strokeWidth > 0 ? color(o.stroke) : undefined,
        borderWidth: o.strokeWidth,
        color: o.fill ? color(o.fill) : undefined,
        opacity: op,
        borderOpacity: op,
      });
      return;
    case "ellipse":
      page.drawEllipse({
        x: o.x + o.w / 2,
        y: by + o.h / 2,
        xScale: Math.abs(o.w / 2),
        yScale: Math.abs(o.h / 2),
        borderColor: o.strokeWidth > 0 ? color(o.stroke) : undefined,
        borderWidth: o.strokeWidth,
        color: o.fill ? color(o.fill) : undefined,
        opacity: op,
        borderOpacity: op,
      });
      return;
    case "line":
    case "arrow": {
      const start = { x: o.x, y: H - o.y };
      const end = { x: o.x + o.w, y: H - o.y - o.h };
      page.drawLine({ start, end, thickness: o.strokeWidth, color: color(o.stroke), opacity: op, lineCap: LineCapStyle.Round });
      if (o.kind === "arrow") {
        const ang = Math.atan2(end.y - start.y, end.x - start.x);
        const len = Math.max(8, o.strokeWidth * 4);
        for (const s of [-1, 1]) {
          const a = ang + Math.PI - (s * Math.PI) / 7;
          page.drawLine({ start: end, end: { x: end.x + Math.cos(a) * len, y: end.y + Math.sin(a) * len }, thickness: o.strokeWidth, color: color(o.stroke), opacity: op, lineCap: LineCapStyle.Round });
        }
      }
      return;
    }
    case "pen": {
      const sx = o.bw ? o.w / o.bw : 1;
      const sy = o.bh ? o.h / o.bh : 1;
      let d = "";
      for (let i = 0; i + 1 < o.points.length; i += 2) d += `${i ? "L" : "M"}${(o.points[i] * sx).toFixed(2)} ${(o.points[i + 1] * sy).toFixed(2)} `;
      if (o.points.length === 2) d += `L${(o.points[0] * sx + 0.01).toFixed(2)} ${(o.points[1] * sy).toFixed(2)}`;
      page.drawSvgPath(d, {
        x: o.x,
        y: H - o.y,
        borderColor: color(o.stroke),
        borderWidth: o.strokeWidth,
        borderOpacity: o.marker ? 0.4 * op : op,
        borderLineCap: LineCapStyle.Round,
        ...(o.marker ? { blendMode: BlendMode.Multiply } : {}),
      });
      return;
    }
    case "squiggly": {
      const a = Math.max(0.8, o.h * 0.07);
      page.drawSvgPath(squigglePath(o.w, o.h - a, a), { x: o.x, y: H - o.y, borderColor: color(o.color), borderWidth: Math.max(0.6, o.h * 0.05), borderOpacity: op });
      return;
    }
    case "symbol": {
      const sym = SYMBOLS[o.symbol] ?? SYMBOLS.check;
      const sc = Math.min(o.w, o.h) / 24;
      const ox = o.x + (o.w - 24 * sc) / 2;
      const oy = o.y + (o.h - 24 * sc) / 2;
      page.drawSvgPath(sym.d, {
        x: ox,
        y: H - oy,
        scale: sc,
        ...(sym.fill ? { color: color(o.color), opacity: op } : { borderColor: color(o.color), borderWidth: 2.4 * sc, borderOpacity: op, borderLineCap: LineCapStyle.Round }),
      });
      return;
    }
    case "highlight":
      page.drawRectangle({ x: o.x, y: by, width: o.w, height: o.h, color: color(o.color), opacity: 0.4 * op, blendMode: BlendMode.Multiply });
      return;
    case "underline":
    case "strike": {
      const t = Math.max(0.8, o.h * 0.07);
      const yy = o.kind === "underline" ? by + t : by + o.h * 0.45;
      page.drawLine({ start: { x: o.x, y: yy }, end: { x: o.x + o.w, y: yy }, thickness: t, color: color(o.color), opacity: op });
      return;
    }
    case "whiteout":
      page.drawRectangle({ x: o.x, y: by, width: o.w, height: o.h, color: color(o.color || "#ffffff"), opacity: 1 });
      return;
    default:
      return;
  }
}

/** BUG-1660: Link annotation (no border): a web / mail URL or a jump to another page. */
function addLink(doc: PDFDocument, page: PDFPage, o: LinkObj, pages: PDFPage[]) {
  const r = userRect(page, o);
  let action: Record<string, unknown> | null = null;
  let dest: unknown = null;
  const url = safeLinkUrl(o.url);
  if (url) action = { Type: "Action", S: "URI", URI: PDFString.of(url) };
  else if (o.toPage && pages[o.toPage - 1]) dest = [pages[o.toPage - 1].ref, PDFName.of("Fit")];
  if (!action && !dest) return;
  const annot = doc.context.obj({
    Type: "Annot",
    Subtype: "Link",
    Rect: [r.x, r.y, r.x + r.width, r.y + r.height],
    Border: [0, 0, 0],
    F: 4,
    ...(action ? { A: doc.context.obj(action as never) } : { Dest: doc.context.obj(dest as never) }),
  });
  page.node.addAnnot(doc.context.register(annot));
}

/** BUG-1660: bookmarks (outline items), added after any the file already has. */
function addBookmarks(doc: PDFDocument, list: Bookmark[]) {
  const pages = doc.getPages();
  const items = list.filter((b) => b.title.trim() && pages[b.page - 1]).slice(0, 200);
  if (!items.length) return;
  const ctx = doc.context;
  let outlinesRef = doc.catalog.get(PDFName.of("Outlines"));
  let outlines = outlinesRef ? ctx.lookup(outlinesRef, PDFDict) : undefined;
  if (!outlines) {
    outlines = ctx.obj({ Type: "Outlines" });
    outlinesRef = ctx.register(outlines);
    doc.catalog.set(PDFName.of("Outlines"), outlinesRef);
  }
  const refs = items.map(() => ctx.nextRef());
  let prev = outlines.get(PDFName.of("Last")) as PDFRef | undefined;
  items.forEach((b, i) => {
    const node = ctx.obj({
      Title: PDFHexString.fromText(b.title.trim().slice(0, 200)),
      Parent: outlinesRef,
      Dest: [pages[b.page - 1].ref, PDFName.of("Fit")],
    });
    if (prev) {
      node.set(PDFName.of("Prev"), prev);
      const prevNode = ctx.lookup(prev, PDFDict);
      prevNode.set(PDFName.of("Next"), refs[i]);
    }
    ctx.assign(refs[i], node);
    prev = refs[i];
  });
  if (!outlines.get(PDFName.of("First"))) outlines.set(PDFName.of("First"), refs[0]);
  outlines.set(PDFName.of("Last"), refs[refs.length - 1]);
  const count = outlines.get(PDFName.of("Count"));
  const was = count instanceof PDFNumber ? count.asNumber() : 0;
  outlines.set(PDFName.of("Count"), PDFNumber.of(Math.abs(was) + items.length));
  doc.catalog.set(PDFName.of("PageMode"), PDFName.of("UseOutlines"));
}

/** BUG-1660: embedded file attachments (shown in the reader's attachments panel). */
async function addAttachments(doc: PDFDocument, list: Attachment[]) {
  let total = 0;
  for (const a of list.slice(0, ATTACH_MAX.files)) {
    total += a.bytes.length;
    if (total > ATTACH_MAX.bytes) throw new PdfOpError("ATTACH", `Attachments can be up to ${ATTACH_MAX.bytes / 1024 / 1024} MB in total.`);
    const name = a.name.replace(/[\/\\:*?"<>|\u0000-\u001f]+/g, "_").slice(0, 120) || "attachment";
    await doc.attach(a.bytes, name, { mimeType: /^[\w.+-]+\/[\w.+-]+$/.test(a.mime) ? a.mime : "application/octet-stream", creationDate: new Date(), modificationDate: new Date() });
  }
}

/** Comment: a real PDF sticky note (Text annotation) that readers can open. */
function addNote(doc: PDFDocument, page: PDFPage, o: Extract<EditObj, { kind: "note" }>) {
  const p = toUser(page, o.x, o.y);
  const c = color(o.color);
  const annot = doc.context.obj({
    Type: "Annot",
    Subtype: "Text",
    Rect: [p.x, p.y - 20, p.x + 20, p.y],
    Contents: PDFHexString.fromText(o.text || ""),
    T: PDFHexString.fromText("Comment"),
    Name: "Comment",
    C: [c.red, c.green, c.blue],
    F: 4,
    Open: false,
    M: PDFString.fromDate(new Date()),
  });
  page.node.addAnnot(doc.context.register(annot));
}

function addField(doc: PDFDocument, page: PDFPage, o: FieldObj, used: Set<string>, radios: Map<string, PDFRadioGroup>) {
  const form = doc.getForm();
  const clean = (t: string) => t.replace(/[.\s]+/g, "_").slice(0, 60);
  const r = userRect(page, o);
  const rotate = degrees(geo(page).r);
  // BUG-1683: radio options join one group per name (one choice); `name` is the option's value
  if (o.ftype === "radio") {
    const g = clean(o.group || "choice") || "choice";
    let group = radios.get(g);
    if (!group) {
      let name = g;
      for (let n = 2; used.has(name); n++) name = `${g}_${n}`;
      used.add(name);
      group = form.createRadioGroup(name);
      radios.set(g, group);
    }
    group.addOptionToPage(clean(o.name) || `option_${group.getOptions().length + 1}`, page, { ...r, rotate, borderWidth: 1 });
    return;
  }
  const base = clean(o.name || o.ftype) || "field";
  let name = base;
  for (let n = 2; used.has(name); n++) name = `${base}_${n}`;
  used.add(name);
  if (o.ftype === "signature") {
    // An empty signature field (/FT /Sig) the signer's app fills; pdf-lib has no API for it.
    const ctx = doc.context;
    const widget = ctx.obj({ Type: "Annot", Subtype: "Widget", FT: "Sig", T: PDFString.of(name), Rect: [r.x, r.y, r.x + r.width, r.y + r.height], F: 4, P: page.ref, Ff: o.required ? 2 : 0, MK: { BC: [0.2, 0.4, 0.8] }, Border: [0, 0, 1] });
    const ref = ctx.register(widget);
    const annots = page.node.Annots();
    if (annots) annots.push(ref);
    else page.node.set(PDFName.of("Annots"), ctx.obj([ref]));
    form.acroForm.addField(ref);
    page.drawRectangle({ ...r, borderColor: rgb(0.2, 0.4, 0.8), borderWidth: 0.8, borderDashArray: [3, 2] });
    return;
  }
  if (o.ftype === "dropdown") {
    const dd = form.createDropdown(name);
    dd.setOptions(o.options?.length ? o.options : ["Option 1"]);
    dd.addToPage(page, { ...r, rotate, borderWidth: 1 });
    if (o.required) dd.enableRequired();
    return;
  }
  if (o.ftype === "checkbox") {
    const cb = form.createCheckBox(name);
    cb.addToPage(page, { ...r, rotate, borderWidth: 1 });
    if (o.required) cb.enableRequired();
  } else {
    const tf = form.createTextField(name);
    // BUG-1723: a tall field (a drawn comment box) takes several lines
    if (o.h >= 40) tf.enableMultiline();
    tf.addToPage(page, { ...r, rotate, borderWidth: 1 });
    if (o.required) tf.enableRequired();
  }
}

/**
 * Deletes objects nothing points to any more (old content streams, replaced forms), so text that was
 * removed from a page cannot be recovered from the file bytes (BUG-1707).
 */
function collectGarbage(doc: PDFDocument) {
  const ctx = doc.context;
  const seen = new Set<string>();
  const todo: unknown[] = [ctx.trailerInfo.Root, ctx.trailerInfo.Info, ctx.trailerInfo.Encrypt, ctx.trailerInfo.ID];
  while (todo.length) {
    const o = todo.pop();
    if (!o) continue;
    if (o instanceof PDFRef) {
      const k = o.toString();
      if (seen.has(k)) continue;
      seen.add(k);
      todo.push(ctx.lookup(o));
    } else if (o instanceof PDFDict) todo.push(...o.values());
    else if (o instanceof PDFArray) todo.push(...o.asArray());
    else if (o instanceof PDFStream) todo.push(...o.dict.values());
  }
  for (const [ref] of ctx.enumerateIndirectObjects()) if (!seen.has(ref.toString())) ctx.delete(ref);
}

/** Flattens editor objects into the PDF (text, images, shapes, ink, markup, whiteout), adds comments and new fields. */
/** Urdu / Arabic save pre-check: can the text shaper load in this worker? (checked before a task is counted) */
export async function shaperReady(): Promise<boolean> {
  return Boolean(await loadHarfBuzz().catch(() => null));
}

export async function applyEdits(
  input: { name: string; bytes: Uint8Array },
  objs: EditObj[],
  o: { suffix: string; bookmarks?: Bookmark[]; attachments?: Attachment[] }
): Promise<OpResult & { leaks: number[]; scrubbed: string[] }> {
  const doc = await openPdf(input.bytes, input.name);
  const pages = doc.getPages();
  const fonts = fontBook(doc);
  const byPage = new Map<number, EditObj[]>();
  for (const ob of objs) {
    if (ob.page < 1 || ob.page > pages.length) continue;
    const list = byPage.get(ob.page) ?? [];
    list.push(ob);
    byPage.set(ob.page, list);
  }
  const used = new Set<string>(doc.getForm().getFields().map((f) => f.getName()));
  const radios = new Map<string, PDFRadioGroup>();
  let fieldsAdded = 0;
  const anyEdit = objs.some((x) => x.kind === "textedit");
  const shared = anyEdit ? sharedContentRefs(doc) : new Set<string>();
  const leaks: number[] = [];
  for (const [n, list] of byPage) {
    const page = pages[n - 1];
    const edits = list.filter(editChanged);
    // Edit Text: take the original text out of the content stream where that is safe (BUG-1601).
    const targets: Target[] = edits.map((x) => {
      const r = userRect(page, x);
      return { id: x.id, x0: r.x, y0: r.y, x1: r.x + r.width, y1: r.y + r.height, starts: x.starts };
    });
    let removed = new Set<string>();
    try {
      removed = removeText(doc, page, targets, shared);
    } catch {
      removed = new Set();
    }
    // BUG-1707: text that could not be taken out is covered now and the page is flattened by the caller.
    if (edits.some((x) => !removed.has(x.id))) leaks.push(n);
    const drawn = list.filter((x) => x.kind !== "note" && x.kind !== "field" && x.kind !== "textedit" && x.kind !== "link");
    if (drawn.length || edits.length) {
      isolate(doc, page);
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...visualMatrix(page)));
      for (const ob of edits) await drawTextEdit(page, ob, fonts, removed.has(ob.id));
      for (const ob of drawn) await drawObj(doc, page, ob, fonts);
      page.pushOperators(popGraphicsState());
    }
    for (const ob of list) {
      if (ob.kind === "note") addNote(doc, page, ob);
      if (ob.kind === "link") addLink(doc, page, ob, pages);
      if (ob.kind === "field") {
        addField(doc, page, ob, used, radios);
        fieldsAdded++;
      }
    }
  }
  if (fieldsAdded) {
    const f = await doc.embedFont(StandardFonts.Helvetica);
    doc.getForm().updateFieldAppearances(f);
  }
  if (o.bookmarks?.length) addBookmarks(doc, o.bookmarks);
  if (o.attachments?.length) await addAttachments(doc, o.attachments);
  await fonts.embedShaped();
  // BUG-1722: the old values also leave the title, XMP, bookmarks and comments
  const changedText = objs.filter(editChanged);
  const scrubbed = changedText.length ? scrubDocument(doc, changedText) : [];
  if (anyEdit) collectGarbage(doc);
  return { file: { name: `${baseName(input.name)}-${o.suffix}.pdf`, bytes: await save(doc), type: PDF }, count: 1, leaks: leaks.sort((a, b) => a - b), scrubbed };
}

/**
 * BUG-1707: replaces pages with an image of themselves (rendered by the caller from the edited file,
 * where the old text is already covered). Every text, form and font of the old page content is
 * dropped and the file is garbage-collected, so the old text cannot be extracted. The new text of
 * the edits is put back as invisible text on top, so it can still be searched and copied.
 */
export async function flattenPages(
  input: { name: string; bytes: Uint8Array },
  list: Array<{ page: number; jpg: Uint8Array; texts: TextEditObj[] }>
): Promise<OpResult> {
  const doc = await openPdf(input.bytes, input.name);
  const pages = doc.getPages();
  const fonts = fontBook(doc);
  for (const it of list) {
    const page = pages[it.page - 1];
    if (!page) continue;
    const { W, H } = geo(page);
    page.node.set(PDFName.of("Contents"), doc.context.obj([]));
    page.node.set(PDFName.of("Resources"), doc.context.obj({}));
    const img = await doc.embedJpg(it.jpg);
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...visualMatrix(page)));
    page.drawImage(img, { x: 0, y: 0, width: W, height: H });
    page.pushOperators(setTextRenderingMode(TextRenderingMode.Invisible));
    for (const t of it.texts) await drawTextEdit(page, t, fonts, true);
    page.pushOperators(popGraphicsState());
  }
  await fonts.embedShaped();
  collectGarbage(doc);
  return { file: { name: input.name, bytes: await save(doc), type: PDF }, count: 1 };
}

// ---------------------------------------------------------------- Forms

/** Lists the AcroForm fields with their widget boxes (for the fill-in overlay). */
export async function formInfo(input: { name: string; bytes: Uint8Array }): Promise<{ fields: FormFieldInfo[]; xfa: boolean; pages: number }> {
  const doc = await openPdf(input.bytes, input.name);
  const pages = doc.getPages();
  const refIndex = new Map(pages.map((p, i) => [p.ref.toString(), i]));
  let form;
  try {
    form = doc.getForm();
  } catch {
    return { fields: [], xfa: false, pages: pages.length };
  }
  const xfa = Boolean(form.acroForm.dict.get(PDFName.of("XFA")));
  const fields: FormFieldInfo[] = [];
  for (const f of form.getFields()) {
    let type: FormFieldInfo["type"] = "other";
    let value: string | boolean = "";
    let options: string[] = [];
    let multiline = false;
    try {
      if (f instanceof PDFTextField) {
        type = "text";
        value = f.getText() ?? "";
        multiline = f.isMultiline();
      } else if (f instanceof PDFCheckBox) {
        type = "checkbox";
        value = f.isChecked();
      } else if (f instanceof PDFRadioGroup) {
        type = "radio";
        value = f.getSelected() ?? "";
        options = f.getOptions();
      } else if (f instanceof PDFDropdown) {
        type = "dropdown";
        value = f.getSelected()[0] ?? "";
        options = f.getOptions();
      } else if (f instanceof PDFOptionList) {
        type = "list";
        value = f.getSelected()[0] ?? "";
        options = f.getOptions();
      }
    } catch {
      type = "other";
    }
    const widgets: FormFieldInfo["widgets"] = [];
    const ws = f.acroField.getWidgets();
    ws.forEach((wd, i) => {
      let idx = -1;
      const P = wd.P();
      if (P) idx = refIndex.get(P.toString()) ?? -1;
      if (idx < 0) {
        const ref = f.acroField.ref;
        idx = pages.findIndex((p) => {
          const annots = p.node.Annots();
          return annots ? annots.asArray().some((a) => a.toString() === ref.toString()) : false;
        });
      }
      if (idx < 0) idx = 0;
      const page = pages[idx];
      const r = wd.getRectangle();
      const a = fromUser(page, r.x, r.y);
      const b = fromUser(page, r.x + r.width, r.y + r.height);
      const opt = type === "radio" ? (wd.getOnValue()?.decodeText?.() ?? options[i]) : undefined;
      widgets.push({ page: idx + 1, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y), option: opt });
    });
    fields.push({ name: f.getName(), type, value, options, multiline, readOnly: f.isReadOnly(), widgets });
  }
  return { fields, xfa, pages: pages.length };
}

/** Fills fields, adds new ones and (optionally) flattens the form. */
export async function fillForm(
  input: { name: string; bytes: Uint8Array },
  values: FormValues,
  added: FieldObj[],
  o: { flatten: boolean }
): Promise<OpResult> {
  const doc = await openPdf(input.bytes, input.name);
  const form = doc.getForm();
  let needUnicode = false;
  let needRtl = false;
  for (const [name, v] of Object.entries(values)) {
    let f;
    try {
      f = form.getField(name);
    } catch {
      continue;
    }
    try {
      if (f instanceof PDFTextField && typeof v === "string") {
        f.setText(v);
        if (RTL_RE.test(v)) needRtl = true;
        else if (/[^\u0000-\u00ff]/.test(v)) needUnicode = true;
      } else if (f instanceof PDFCheckBox && typeof v === "boolean") {
        if (v) f.check();
        else f.uncheck();
      } else if ((f instanceof PDFRadioGroup || f instanceof PDFDropdown || f instanceof PDFOptionList) && typeof v === "string" && v) {
        f.select(v);
      }
    } catch {
      /* a value the field refuses (e.g. over max length) is skipped */
    }
  }
  const pages = doc.getPages();
  const used = new Set(form.getFields().map((f) => f.getName()));
  const radios = new Map<string, PDFRadioGroup>();
  for (const fo of added) if (fo.page >= 1 && fo.page <= pages.length) addField(doc, pages[fo.page - 1], fo, used, radios);
  let font: PDFFont;
  if (needRtl || needUnicode) {
    doc.registerFontkit(fontkit);
    font = await doc.embedFont(await fetchFont(needRtl ? "NotoNaskhArabic-Regular.ttf" : "NotoSans-Regular.ttf"), { subset: false });
  } else font = await doc.embedFont(StandardFonts.Helvetica);
  form.updateFieldAppearances(font);
  if (o.flatten) form.flatten();
  return { file: { name: `${baseName(input.name)}-${o.flatten ? "filled-flat" : "filled"}.pdf`, bytes: await save(doc), type: PDF }, count: 1 };
}

// ---------------------------------------------------------------- Compare report

/** Side-by-side report: each page of A next to the same page of B, with removed (red) / added (green) boxes. */
export async function compareReport(
  a: { name: string; bytes: Uint8Array },
  b: { name: string; bytes: Uint8Array },
  boxesA: DiffBox[],
  boxesB: DiffBox[]
): Promise<OpResult> {
  const da = await openPdf(a.bytes, a.name);
  const db = await openPdf(b.bytes, b.name);
  const out = await PDFDocument.create();
  const font = await out.embedFont(StandardFonts.HelveticaBold);
  const n = Math.max(da.getPageCount(), db.getPageCount());
  const gap = 24;
  const top = 30;
  const embed = async (src: PDFDocument, i: number) => {
    if (i >= src.getPageCount()) return null;
    const p = src.getPage(i);
    const cb = p.getCropBox();
    const g = geo(p);
    const e = await out.embedPage(p, { left: cb.x, bottom: cb.y, right: cb.x + cb.width, top: cb.y + cb.height });
    return { e, g };
  };
  for (let i = 0; i < n; i++) {
    const A = await embed(da, i);
    const B = await embed(db, i);
    const wa = A?.g.W ?? B?.g.W ?? 595;
    const ha = A?.g.H ?? B?.g.H ?? 842;
    const wb = B?.g.W ?? wa;
    const hb = B?.g.H ?? ha;
    const H = Math.max(ha, hb);
    const page = out.addPage([wa + wb + gap * 3, H + top + gap]);
    const place = (it: typeof A, ox: number, label: string, boxes: DiffBox[], c: ReturnType<typeof rgb>) => {
      page.drawText(label, { x: ox, y: H + gap + 8, size: 11, font, color: rgb(0.2, 0.25, 0.35) });
      if (!it) {
        page.drawText("No page", { x: ox + 20, y: H / 2, size: 14, font, color: rgb(0.6, 0.6, 0.6) });
        return;
      }
      const oy = gap + (H - it.g.H);
      const { r, w, h } = it.g;
      const pos = r === 90 ? { x: ox, y: oy + w } : r === 180 ? { x: ox + w, y: oy + h } : r === 270 ? { x: ox + h, y: oy } : { x: ox, y: oy };
      page.drawRectangle({ x: ox, y: oy, width: it.g.W, height: it.g.H, color: rgb(1, 1, 1), borderColor: rgb(0.8, 0.82, 0.86), borderWidth: 0.6 });
      page.drawPage(it.e, { ...pos, rotate: degrees(-r) });
      for (const bx of boxes) {
        if (bx.page !== i + 1) continue;
        page.drawRectangle({ x: ox + bx.x, y: oy + it.g.H - bx.y - bx.h, width: bx.w, height: bx.h, color: c, opacity: 0.32, blendMode: BlendMode.Multiply });
      }
    };
    place(A, gap, `Original · page ${i + 1}`, boxesA, rgb(0.95, 0.25, 0.25));
    place(B, gap * 2 + wa, `Changed · page ${i + 1}`, boxesB, rgb(0.15, 0.75, 0.35));
  }
  return { file: { name: `${baseName(b.name)}-compare.pdf`, bytes: await save(out), type: PDF }, count: 1 };
}
