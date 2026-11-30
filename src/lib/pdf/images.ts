"use client";

/** Image prep for JPG to PDF: JPEG/PNG pass through; others (WebP, GIF, BMP, HEIC where supported) and
 * rotated phone photos (EXIF orientation) are redrawn upright as JPEG on a canvas. */

/** EXIF orientation of a JPEG (1 = normal), read from the first 64 KB. */
export function jpegOrientation(bytes: Uint8Array): number {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return 1;
  const view = new DataView(bytes.buffer, bytes.byteOffset, Math.min(bytes.byteLength, 65536));
  let off = 2;
  while (off + 4 < view.byteLength) {
    if (view.getUint8(off) !== 0xff) return 1;
    const marker = view.getUint8(off + 1);
    const len = view.getUint16(off + 2);
    if (marker === 0xe1 && off + 10 < view.byteLength && view.getUint32(off + 4) === 0x45786966) {
      const tiff = off + 10;
      const little = view.getUint16(tiff) === 0x4949;
      const ifd = tiff + view.getUint32(tiff + 4, little);
      if (ifd + 2 > view.byteLength) return 1;
      const n = view.getUint16(ifd, little);
      for (let i = 0; i < n; i++) {
        const e = ifd + 2 + i * 12;
        if (e + 10 > view.byteLength) return 1;
        if (view.getUint16(e, little) === 0x0112) return view.getUint16(e + 8, little) || 1;
      }
      return 1;
    }
    if (marker === 0xda) return 1;
    off += 2 + len;
  }
  return 1;
}

const isPng = (b: Uint8Array) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
const isJpg = (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

async function redraw(file: Blob): Promise<Uint8Array> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const max = 4000;
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Canvas is not available in this browser.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error("Could not convert the image.");
  return new Uint8Array(await blob.arrayBuffer());
}

/** -> bytes pdf-lib can embed, upright. */
export async function prepareImage(file: File): Promise<{ bytes: Uint8Array; type: "jpg" | "png" }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (isPng(bytes)) return { bytes, type: "png" };
  if (isJpg(bytes) && jpegOrientation(bytes) === 1) return { bytes, type: "jpg" };
  try {
    return { bytes: await redraw(file), type: "jpg" };
  } catch {
    throw new Error(`"${file.name}" is not an image this browser can read. Use JPG or PNG.`);
  }
}
