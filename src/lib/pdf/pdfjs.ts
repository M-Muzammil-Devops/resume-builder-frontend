"use client";

/**
 * pdf.js (rendering only: thumbnails, previews, PDF to JPG). Loaded on demand by PDF tool pages.
 * The worker file is copied to /public/pdfjs by scripts/copy-pdf-worker.mjs (prebuild/predev),
 * named with the library version so a cached old worker never meets a new library.
 */
type PdfJs = typeof import("pdfjs-dist");
export type PdfDoc = import("pdfjs-dist").PDFDocumentProxy;

let lib: Promise<PdfJs> | null = null;

export function loadPdfJs(): Promise<PdfJs> {
  lib ??= import("pdfjs-dist").then((m) => {
    m.GlobalWorkerOptions.workerSrc = `/pdfjs/pdf.worker.${m.version}.min.mjs`;
    return m;
  });
  return lib;
}

/** Frees a document and its worker-side data (pdf.js 6: through its loading task). */
export function closeDoc(doc: PdfDoc | null | undefined): void {
  if (doc) void doc.loadingTask.destroy().catch(() => undefined);
}

/** Opens a PDF for rendering. The bytes are copied (pdf.js takes ownership of what it gets). */
export async function openForRender(bytes: Uint8Array, password?: string): Promise<PdfDoc> {
  const pdfjs = await loadPdfJs();
  // BUG-1503: pdf.js >= 6.5.438 (GHSA-hq66-cqwq-w95j fixed; its eval code path is gone). isEvalSupported:false
  // is kept explicitly so an older build could never compile PDF functions with eval; enableXfa stays off.
  const params: Parameters<PdfJs["getDocument"]>[0] & { isEvalSupported?: boolean } = {
    data: bytes.slice(),
    password,
    disableAutoFetch: true,
    disableStream: true,
    enableXfa: false,
    isEvalSupported: false,
    // Font names (bold / serif detection for Edit Text and Compare) are only exported with this on.
    fontExtraProperties: true,
    useSystemFonts: true,
  };
  const task = pdfjs.getDocument(params);
  try {
    return await task.promise;
  } catch (err) {
    const name = (err as { name?: string })?.name;
    if (name === "PasswordException") {
      // BUG-1686: the tool asks for the password (pdf.js code 2 = wrong password)
      if (password && (err as { code?: number }).code === 2) throw Object.assign(new Error("That password is not right. Try again."), { code: "WRONG_PASSWORD" });
      throw Object.assign(new Error("This PDF is password-protected."), { code: "ENCRYPTED" });
    }
    throw Object.assign(new Error("This file could not be read. It may be damaged or not a real PDF."), { code: "BAD_PDF" });
  }
}

/** Max canvas pixels (iOS Safari refuses canvases above ~16.7M px). */
const MAX_PIXELS = 14_000_000;

/** Renders one 1-based page to a canvas at `scale` (capped to MAX_PIXELS). */
export async function renderPage(doc: PdfDoc, pageNo: number, scale: number, canvas?: HTMLCanvasElement, o?: { annotations?: boolean; noText?: boolean }): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(pageNo);
  let viewport = page.getViewport({ scale });
  const px = viewport.width * viewport.height;
  if (px > MAX_PIXELS) viewport = page.getViewport({ scale: scale * Math.sqrt(MAX_PIXELS / px) });
  const c = canvas ?? document.createElement("canvas");
  c.width = Math.max(1, Math.floor(viewport.width));
  c.height = Math.max(1, Math.floor(viewport.height));
  const ctx = c.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Canvas is not available in this browser.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, c.width, c.height);
  // PDF to PowerPoint (BUG-1679): a background without the text (pdf.js draws font glyphs with fillText).
  if (o?.noText) {
    ctx.fillText = () => undefined;
    ctx.strokeText = () => undefined;
  }
  // annotationMode 0 = DISABLE (pdf.js AnnotationMode), used when a page is flattened and keeps its annotations
  await page.render({ canvasContext: ctx, viewport, canvas: c, ...(o?.annotations === false ? { annotationMode: 0 } : {}) }).promise;
  page.cleanup();
  return c;
}

/** Small JPEG thumbnail (object URL) of a page, `width` CSS px wide. */
export async function pageThumb(doc: PdfDoc, pageNo: number, width = 150): Promise<{ url: string; w: number; h: number }> {
  const page = await doc.getPage(pageNo);
  const base = page.getViewport({ scale: 1 });
  const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
  const scale = (width * dpr) / base.width;
  const canvas = await renderPage(doc, pageNo, scale);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.72));
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error("Could not draw the page.");
  return { url: URL.createObjectURL(blob), w: base.width, h: base.height };
}

/** Page size in points as the reader sees it (rotation applied). */
export async function pageSize(doc: PdfDoc, pageNo: number): Promise<{ w: number; h: number }> {
  const page = await doc.getPage(pageNo);
  const v = page.getViewport({ scale: 1 });
  return { w: v.width, h: v.height };
}
