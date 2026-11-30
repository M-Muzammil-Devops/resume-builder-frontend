"use client";

/**
 * PDF to JPG > Extract images (BUG-1676): every embedded picture of the chosen pages, as JPG, at its
 * own resolution (not a page render). Uses pdf.js's decoded images (operator list), so all PDF image
 * filters pdf.js reads are supported. The same image used on several pages is saved once; masks and
 * images smaller than 16 px (bullets, rules) are skipped.
 */
import { loadPdfJs, type PdfDoc } from "./pdfjs";
import type { OutFile } from "./zip";

type Img = { width: number; height: number; data?: Uint8ClampedArray | Uint8Array; kind?: number; bitmap?: ImageBitmap };

function objGet(objs: { get(id: string, cb: (v: unknown) => void): void; has?(id: string): boolean }, id: string): Promise<Img | null> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), 10000);
    try {
      objs.get(id, (v) => {
        clearTimeout(t);
        resolve((v as Img) ?? null);
      });
    } catch {
      clearTimeout(t);
      resolve(null);
    }
  });
}

function toCanvas(img: Img): HTMLCanvasElement | null {
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, c.width, c.height);
  if (img.bitmap) {
    ctx.drawImage(img.bitmap, 0, 0);
    return c;
  }
  if (!img.data) return null;
  const n = img.width * img.height;
  const out = new ImageData(img.width, img.height);
  const d = img.data;
  if (img.kind === 1) {
    // 1 bit per pixel, rows padded to whole bytes
    const row = (img.width + 7) >> 3;
    for (let y = 0; y < img.height; y++)
      for (let x = 0; x < img.width; x++) {
        const v = (d[y * row + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0;
        const o = (y * img.width + x) * 4;
        out.data[o] = out.data[o + 1] = out.data[o + 2] = v;
        out.data[o + 3] = 255;
      }
  } else if (img.kind === 2) {
    for (let k = 0; k < n; k++) {
      out.data[k * 4] = d[k * 3];
      out.data[k * 4 + 1] = d[k * 3 + 1];
      out.data[k * 4 + 2] = d[k * 3 + 2];
      out.data[k * 4 + 3] = 255;
    }
  } else out.data.set(d.subarray(0, n * 4));
  // draw over white so transparent parts become white in the JPG
  const tmp = document.createElement("canvas");
  tmp.width = img.width;
  tmp.height = img.height;
  tmp.getContext("2d")?.putImageData(out, 0, 0);
  ctx.drawImage(tmp, 0, 0);
  return c;
}

export async function extractImages(doc: PdfDoc, pages: number[], base: string, progress: (note: string, p?: number) => void): Promise<OutFile[]> {
  const { OPS } = await loadPdfJs();
  const out: OutFile[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < pages.length; i++) {
    progress(`Looking for images on page ${pages[i]} (${i + 1} of ${pages.length})…`, i / pages.length);
    const page = await doc.getPage(pages[i]);
    const ops = await page.getOperatorList();
    let k = 0;
    for (let j = 0; j < ops.fnArray.length; j++) {
      const fn = ops.fnArray[j];
      if (fn !== OPS.paintImageXObject && fn !== OPS.paintInlineImageXObject) continue;
      const arg = ops.argsArray[j]?.[0];
      let img: Img | null = null;
      if (typeof arg === "string") {
        if (seen.has(arg) && arg.startsWith("g_")) continue;
        seen.add(arg);
        img = await objGet(arg.startsWith("g_") ? page.commonObjs : page.objs, arg);
      } else img = (arg as Img) ?? null;
      if (!img || img.width < 16 || img.height < 16) continue;
      const canvas = toCanvas(img);
      if (!canvas) continue;
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.92));
      canvas.width = canvas.height = 0;
      if (!blob) continue;
      out.push({ name: `${base}-p${pages[i]}-image-${++k}.jpg`, bytes: new Uint8Array(await blob.arrayBuffer()), type: "image/jpeg" });
    }
    page.cleanup();
  }
  return out;
}
