"use client";

/**
 * BUG-1707: after an Edit Text save, checks that the original text is really gone. Pages where it
 * is not (the worker could not take it out, or the saved file still extracts old words inside an
 * edited box) are rendered to an image here and flattened by the worker, so hidden old text never
 * stays in the file. The caller tells the user which pages were flattened.
 */
import { closeDoc, openForRender, renderPage } from "../pdfjs";
import { pageText } from "../text";
import { letterSpaced } from "./textblocks";
import type { TextEditObj } from "./types";

const clean = (t: string) => t.normalize("NFKC").replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "");
const tokens = (t: string) => clean(t).split(/\s+/).filter((w) => w.length >= 2);

/**
 * BUG-1721: old words of an edit that are still in the box. Whole tokens only (Khan is not leaked by
 * "Khanzada", "QA" not by "QA-edited"), and the new text's own tokens are taken out first (as counts),
 * so a word kept or repeated in the new text never counts as a leak.
 */
export function leakedOldWords(orig: string, text: string, inside: string[]): string[] {
  const now = tokens(text);
  const nowSet = new Set(now);
  const old = tokens(orig).filter((w) => !nowSet.has(w));
  if (!old.length) return [];
  const left = new Map<string, number>();
  for (const w of inside.flatMap((s) => tokens(s))) left.set(w, (left.get(w) ?? 0) + 1);
  for (const w of now) if (left.get(w)) left.set(w, left.get(w)! - 1);
  // BUG-1725: letter-spaced text extracts as "Z u b a i r": compare letters only, new words taken out first.
  let spaced = inside.filter(letterSpaced).map((x) => clean(x).replace(/\s+/g, "")).join("\u0000");
  for (const w of now) spaced = spaced.replace(w.replace(/\s+/g, ""), "\u0000");
  return [...new Set(old.filter((w) => (left.get(w) ?? 0) > 0 || (spaced && spaced.includes(w))))];
}

/** Pages whose saved text still contains old words of an edited box. */
export async function pagesWithOldText(bytes: Uint8Array, edits: TextEditObj[]): Promise<number[]> {
  const doc = await openForRender(bytes);
  try {
    const bad = new Set<number>();
    for (const page of [...new Set(edits.map((e) => e.page))]) {
      const items = await pageText(doc, page);
      for (const e of edits.filter((x) => x.page === page)) {
        const inside = items
          .filter((it) => {
            const cx = it.x + it.w / 2;
            const cy = it.y + it.h / 2;
            return cx >= e.x - 1 && cx <= e.x + e.w + 1 && cy >= e.y - 1 && cy <= e.y + e.h + 1;
          })
          .map((it) => it.str);
        if (leakedOldWords(e.orig, e.text, inside).length) bad.add(page);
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
