/**
 * BUG-1722 (privacy): Edit Text takes the old value off the page, but PDFs often repeat it in the document
 * properties (Info /Title, /Subject…), the XMP metadata, bookmark titles and comment text. After the page
 * edits, the same replacements are made there: whole old lines -> new lines, then old words -> new words
 * (lines with the same word count are aligned word by word). An old word that has no replacement is
 * removed. XMP that still mentions an old value is dropped (the Info dictionary keeps the properties).
 */
import { PDFArray, PDFDict, PDFHexString, PDFName, PDFRawStream, PDFRef, PDFStream, PDFString, decodePDFRawStream, type PDFDocument, type PDFObject } from "pdf-lib";

export type EditPair = { orig: string; text: string };
type Map_ = { lines: [string, string][]; words: Map<string, string>; gone: string[] };

const norm = (t: string) => t.normalize("NFKC").replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "");
const words = (t: string) => norm(t).split(/\s+/).filter(Boolean);
const meaningful = (w: string) => [...w].length >= 2 && /[\p{L}\p{N}]/u.test(w);
// Words too common to remove on their own (they are still replaced when a whole old line matches).
const STOP = new Set("the and for with from this that are was were has have had not but you your our his her its one two three four five six seven eight nine ten all any new old page date name total amount number item items section chapter part".split(" "));
const removable = (w: string) => /\p{N}/u.test(w) || ([...w].length >= 3 && !STOP.has(w.toLowerCase()));
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wordRe = (w: string) => new RegExp(`(?<![\\p{L}\\p{N}])${esc(w)}(?![\\p{L}\\p{N}])`, "gu");

export function editMap(edits: EditPair[]): Map_ {
  const lines: [string, string][] = [];
  const wmap = new Map<string, string>();
  const newWords = new Set(edits.flatMap((e) => words(e.text)));
  for (const e of edits) {
    if (e.orig === e.text) continue;
    const ol = norm(e.orig).split("\n").map((l) => l.replace(/\s+/g, " ").trim());
    const nl = norm(e.text).split("\n").map((l) => l.replace(/\s+/g, " ").trim());
    const whole = [ol.join(" "), nl.join(" ")] as [string, string];
    if (whole[0] && whole[0] !== whole[1]) lines.push(whole);
    ol.forEach((l, i) => { const n = nl[i] ?? ""; if (l && l !== n) lines.push([l, n]); });
    ol.forEach((l, i) => {
      const a = words(l), b = words(nl[i] ?? "");
      if (a.length === b.length) a.forEach((w, k) => { if (w !== b[k] && meaningful(w) && !wmap.has(w)) wmap.set(w, b[k]); });
    });
  }
  const gone = [...new Set(edits.flatMap((e) => words(e.orig)))].filter((w) => meaningful(w) && !newWords.has(w) && (wmap.has(w) || removable(w)));
  lines.sort((a, b) => b[0].length - a[0].length);
  return { lines, words: wmap, gone };
}

/** The string with old values replaced; `left` = old words that had no replacement (removed). */
export function scrubText(s: string, m: Map_): { out: string; changed: boolean } {
  let out = norm(s);
  const before = out;
  // one pass each (a replacement is never matched again): whole old lines first, then old words
  const lines = new Map(m.lines.filter(([o]) => o.length >= 2));
  if (lines.size) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${[...lines.keys()].map(esc).join("|")})(?![\\p{L}\\p{N}])`, "gu");
    out = out.replace(re, (x) => lines.get(x) ?? x);
  }
  if (m.gone.length) {
    const gone = [...m.gone].sort((a, b) => b.length - a.length);
    const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${gone.map(esc).join("|")})(?![\\p{L}\\p{N}])`, "gu");
    // whole tokens only, so "Khan" never matches inside "Khanzada"
    out = out.replace(re, (x) => m.words.get(x) ?? "");
  }
  if (out !== before) out = out.replace(/[ \t]{2,}/g, " ").trim();
  return { out, changed: out !== before };
}

function mentions(s: string, m: Map_): boolean {
  const t = norm(s);
  return m.lines.some(([o]) => o.length >= 2 && t.includes(o)) || m.gone.some((w) => wordRe(w).test(t));
}

const textOf = (v: PDFObject | undefined): string | null => (v instanceof PDFString || v instanceof PDFHexString ? v.decodeText() : null);

/** Scrubs Info, XMP, outline titles and annotation text. Returns what was changed (for the user note). */
export function scrubDocument(doc: PDFDocument, edits: EditPair[]): string[] {
  const m = editMap(edits);
  if (!m.lines.length && !m.gone.length) return [];
  const ctx = doc.context;
  const done: string[] = [];
  const fix = (d: PDFDict, key: string): boolean => {
    const t = textOf(d.lookup(PDFName.of(key)));
    if (t == null) return false;
    const r = scrubText(t, m);
    if (!r.changed) return false;
    d.set(PDFName.of(key), PDFHexString.fromText(r.out));
    return true;
  };
  // document properties
  const info = ctx.lookup(ctx.trailerInfo.Info);
  if (info instanceof PDFDict) {
    // BUG-1741: every text property, custom ones (e.g. /Company) too; Producer / Creator name software, dates are dates
    const skip = new Set(["Producer", "Creator", "CreationDate", "ModDate", "Trapped"]);
    const keys = info.keys().map((k) => k.decodeText()).filter((k) => !skip.has(k));
    const changed = keys.filter((k) => fix(info, k));
    if (changed.includes("Title")) done.push("the document title");
    if (changed.some((k) => k !== "Title")) done.push("the document properties");
  }
  // XMP metadata (often compressed): dropped when it still mentions an old value
  const cat = doc.catalog;
  const meta = cat.lookup(PDFName.of("Metadata"));
  if (meta instanceof PDFStream) {
    let xmp = "";
    try {
      const raw = meta instanceof PDFRawStream ? decodePDFRawStream(meta).decode() : meta.getContents();
      xmp = new TextDecoder().decode(raw);
    } catch { xmp = ""; }
    if (!xmp || mentions(xmp.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"), m)) {
      cat.delete(PDFName.of("Metadata"));
      done.push("the XMP metadata (removed)");
    }
  }
  // bookmarks
  let marks = 0;
  const seen = new Set<string>();
  const walk = (ref: PDFObject | undefined, depth: number) => {
    let cur = ref;
    while (cur instanceof PDFRef && !seen.has(cur.toString()) && depth < 50 && seen.size < 10000) {
      seen.add(cur.toString());
      const it = ctx.lookup(cur);
      if (!(it instanceof PDFDict)) break;
      if (fix(it, "Title")) marks++;
      walk(it.get(PDFName.of("First")), depth + 1);
      cur = it.get(PDFName.of("Next"));
    }
  };
  const outlines = cat.lookup(PDFName.of("Outlines"));
  if (outlines instanceof PDFDict) walk(outlines.get(PDFName.of("First")), 0);
  if (marks) done.push(marks === 1 ? "1 bookmark" : `${marks} bookmarks`);
  // comments / annotation text (not form widgets: their values are the form's data)
  let notes = 0;
  for (const page of doc.getPages()) {
    const annots = page.node.lookup(PDFName.of("Annots"));
    if (!(annots instanceof PDFArray)) continue;
    for (let i = 0; i < annots.size(); i++) {
      const a = annots.lookup(i);
      if (!(a instanceof PDFDict) || a.lookup(PDFName.of("Subtype")) === PDFName.of("Widget")) continue;
      const c = [fix(a, "Contents"), fix(a, "T"), fix(a, "Subj")].some(Boolean);
      const popup = a.lookup(PDFName.of("RC"));
      const rc = Boolean(popup && textOf(popup) != null && mentions(textOf(popup)!, m));
      if (rc) a.delete(PDFName.of("RC"));
      // BUG-1740: the saved appearance (e.g. a FreeText box) still draws the old text: drop it, readers draw
      // the comment again from its (new) text.
      if (c || rc) a.delete(PDFName.of("AP"));
      if (c || rc) notes++;
    }
  }
  if (notes) done.push(notes === 1 ? "1 comment" : `${notes} comments`);
  return done;
}
