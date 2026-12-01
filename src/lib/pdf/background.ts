"use client";

/**
 * BUG-1732: does a page paint its own opaque background (a filled rectangle or an image that covers
 * almost the whole page, like Chrome / LibreOffice exports and scans)? Then a watermark "below the
 * content" is hidden under it, and the Watermark tool warns before the run.
 */
import { loadPdfJs, type PdfDoc } from "./pdfjs";

const COVER = 0.9;

export async function paintsBackground(doc: PdfDoc, n: number): Promise<boolean> {
  const { OPS, Util } = await loadPdfJs();
  const page = await doc.getPage(n);
  const vp = page.getViewport({ scale: 1 });
  const area = vp.width * vp.height;
  const ol = await page.getOperatorList();
  const fills = new Set([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const covers = (pts: number[][]) => {
    const xs = pts.map((p) => Math.max(0, Math.min(vp.width, p[0])));
    const ys = pts.map((p) => Math.max(0, Math.min(vp.height, p[1])));
    return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)) >= area * COVER;
  };
  let ctm = [1, 0, 0, 1, 0, 0];
  const stack: number[][] = [];
  // only the start of the page matters: a background is painted before the content
  for (let i = 0; i < ol.fnArray.length && i < 400; i++) {
    const f = ol.fnArray[i];
    const a = ol.argsArray[i] as unknown[];
    if (f === OPS.save) stack.push(ctm);
    else if (f === OPS.restore) ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0];
    else if (f === OPS.transform) ctm = Util.transform(ctm, a as number[]);
    // BUG-1760: stop at the first glyph actually drawn, not at BT (ReportLab writes an empty BT … ET before its page fill)
    else if ((f === OPS.showText || f === OPS.showSpacedText) && ((a?.[0] as unknown[] | undefined)?.some((g) => g && typeof g === "object") ?? false)) break;
    else if (f === OPS.paintImageXObject || f === OPS.paintInlineImageXObject || f === OPS.paintImageMaskXObject) {
      const m = Util.transform(vp.transform, ctm);
      const p = (x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
      if (covers([p(0, 0), p(1, 0), p(0, 1), p(1, 1)])) return true;
    } else if (f === OPS.constructPath) {
      const paint = a[0] as number;
      const data = (a[1] as ArrayLike<number>[] | undefined)?.[0];
      if (!data || !fills.has(paint)) continue;
      const m = Util.transform(vp.transform, ctm);
      const pts: number[][] = [];
      for (let k = 0; k < data.length; ) {
        const op = data[k++];
        const take = op === 0 || op === 1 ? 2 : op === 2 ? 6 : op === 3 ? 4 : 0;
        if (op === 4) continue;
        if (!take) break;
        const x = data[k + take - 2], y = data[k + take - 1];
        pts.push([m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
        k += take;
      }
      if (pts.length >= 3 && covers(pts)) return true;
    }
  }
  return false;
}
