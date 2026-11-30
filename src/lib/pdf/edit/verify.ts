"use client";

/**
 * BUG-1707: after an Edit Text save, checks that the original text is really gone. Pages where it
 * is not (the worker could not take it out, or the saved file still extracts old words inside an
 * edited box) are rendered to an image here and flattened by the worker, so hidden old text never
 * stays in the file. The caller tells the user which pages were flattened.
 */
import { closeDoc, openForRender, renderPage } from "../pdfjs";
import { pageText } from "../text";
import type { TextEditObj } from "./types";

const clean = (t: string) => t.normalize("NFKC").replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "");
const tokens = (t: string) => clean(t).split(/\s+/).filter((w) => w.length >= 2);

/** Pages whose saved text still contains old words of an edited box. */
export async function pagesWithOldText(bytes: Uint8Array, edits: TextEditObj[]): Promise<number[]> {
  const doc = await openForRender(bytes);
  try {
    const bad = new Set<number>();
    for (const page of [...new Set(edits.map((e) => e.page))]) {
      const items = await pageText(doc, page);
      for (const e of edits.filter((x) => x.page === page)) {
        const now = new Set(tokens(e.text));
        const old = tokens(e.orig).filter((w) => !now.has(w));
        if (!old.length) continue;
        const inside = items
          .filter((it) => {
            const cx = it.x + it.w / 2;
            const cy = it.y + it.h / 2;
            return cx >= e.x - 1 && cx <= e.x + e.w + 1 && cy >= e.y - 1 && cy <= e.y + e.h + 1;
          })
          .map((it) => clean(it.str))
          .join(" ");
        if (old.some((w) => inside.includes(w))) bad.add(page);
      }
    }
    return [...bad].sort((a, b) => a - b);
  } finally {
    closeDoc(doc);
  }
}

/** Renders pages of the saved file to JPEG (about 180 dpi), annotations left out (they stay live). */
export async function renderForFlatten(bytes: Uint8Array, pages: number[]): Promise<Array<{ page: number; jpg: Uint8Array }>> {
  const doc = await openForRender(bytes);
  try {
    const out: Array<{ page: number; jpg: Uint8Array }> = [];
    for (const n of pages) {
      const canvas = await renderPage(doc, n, 2.5, undefined, { annotations: false });
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
      if (!blob) throw new Error("This browser could not render the page.");
      out.push({ page: n, jpg: new Uint8Array(await blob.arrayBuffer()) });
      canvas.width = canvas.height = 0;
    }
    return out;
  } finally {
    closeDoc(doc);
  }
}
