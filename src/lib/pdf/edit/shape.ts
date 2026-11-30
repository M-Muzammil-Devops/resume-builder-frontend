/**
 * Shaped text for the PDF editor worker (BUG-1601 / Urdu glyph order).
 *
 * pdf-lib's own font embedder lays text out with fontkit and builds the ToUnicode map from each
 * glyph's code points. Arabic-script text is shaped into initial / medial / final forms that have no
 * code point of their own, so the map pointed them at the wrong letters ("ٹیسٹ" came back as
 * "ییسٹ" and word order was lost). This module shapes runs with HarfBuzz (wasm, loaded on demand
 * the first time a save needs it; fontkit is the fallback), embeds a subset Type0 font itself, maps
 * every glyph to the text of its cluster and wraps each drawn line in an /ActualText span, so text
 * copied or extracted from the saved PDF is the exact string that was typed.
 */
import fontkit from "@pdf-lib/fontkit";
import {
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFOperator,
  PDFOperatorNames as Op,
  PDFString,
  type PDFContext,
  type PDFDocument,
  type PDFPage,
  type PDFRef,
} from "pdf-lib";

type FkFont = ReturnType<typeof fontkit.create> extends Promise<infer F> ? F : ReturnType<typeof fontkit.create>;
type HbMod = typeof import("harfbuzzjs");

/** Keep in step with package.json (scripts/copy-pdf-worker.mjs copies it to public/hb/<version>/). */
export const HB_VERSION = "1.6.4";

let hbLoad: Promise<HbMod | null> | null = null;
/**
 * HarfBuzz, loaded once per worker from /hb/<version>/ (browser) or the package (Node tests).
 * Resolves null if the wasm cannot load (logged; the next save tries again). Latin text is then laid
 * out with fontkit; Arabic-script text is refused with a clear error instead (BUG-1709).
 */
export function loadHarfBuzz(): Promise<HbMod | null> {
  hbLoad ??= (async () => {
    try {
      const browser = typeof self !== "undefined" && typeof (self as { location?: Location }).location?.origin === "string" && !(globalThis as { process?: { versions?: { node?: string } } }).process?.versions?.node;
      const spec = browser ? new URL(`/hb/${HB_VERSION}/index.mjs`, self.location.origin).href : "harfbuzzjs";
      return (await import(/* turbopackIgnore: true */ /* webpackIgnore: true */ spec)) as HbMod;
    } catch (err) {
      console.warn("[pdf] HarfBuzz could not load; Urdu/Arabic text cannot be shaped.", err);
      hbLoad = null;
      return null;
    }
  })();
  return hbLoad;
}

/** Thrown when Arabic-script text would be saved without HarfBuzz (wrong joining / order otherwise). */
export class ShapingUnavailableError extends Error {
  code = "SHAPING_UNAVAILABLE";
  constructor() {
    super("Urdu / Arabic text could not be prepared because the text shaper did not load. Check your connection, reload the page and save again. Nothing was saved.");
  }
}

export type ShapedGlyph = { gid: number; cluster: number; ax: number; dx: number; dy: number; cid?: number };
export type ShapedRun = { font: ShapedFont; glyphs: ShapedGlyph[]; text: string; width: number };

const RTL_CH = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const RTL_G = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/g;

/** One embedded subset font (Type0 / Identity-H) for a document. */
export class ShapedFont {
  readonly fk: FkFont;
  readonly upem: number;
  readonly ref: PDFRef;
  private subset: ReturnType<FkFont["createSubset"]>;
  private newIds = new Map<number, number>();
  /** CID per (glyph, text): Arabic letters share base glyphs, so each use gets its own CID + ToUnicode entry. */
  private cids = new Map<string, number>();
  private cidGid: number[] = [0];
  private widths = new Map<number, number>();
  private uni = new Map<number, string>();
  private hbFont: InstanceType<HbMod["Font"]> | null = null;
  private keys = new WeakMap<PDFPage, PDFName>();

  constructor(
    private doc: PDFDocument,
    private bytes: Uint8Array,
    readonly name: string,
    hb: HbMod | null
  ) {
    this.fk = fontkit.create(bytes) as FkFont;
    this.upem = this.fk.unitsPerEm || 1000;
    this.subset = this.fk.createSubset();
    this.ref = doc.context.nextRef();
    if (hb) {
      try {
        this.hbFont = new hb.Font(new hb.Face(new hb.Blob(bytes)));
      } catch {
        this.hbFont = null;
      }
    }
  }

  covers(text: string): boolean {
    for (const ch of text) {
      const cp = ch.codePointAt(0)!;
      if (cp <= 32 || cp === 0x200c || cp === 0x200d || cp === 0x200f || cp === 0x200e) continue;
      if (!this.fk.hasGlyphForCodePoint(cp)) return false;
    }
    return true;
  }

  /** Shapes one directional run. Glyphs come back in visual (left to right) order. */
  shape(text: string, rtl: boolean, hb: HbMod | null): ShapedRun {
    const glyphs: ShapedGlyph[] = [];
    if (hb && this.hbFont) {
      const buf = new hb.Buffer();
      buf.addText(text);
      buf.guessSegmentProperties();
      buf.setDirection(rtl ? hb.Direction.RTL : hb.Direction.LTR);
      hb.shape(this.hbFont, buf);
      const infos = buf.getGlyphInfos();
      const pos = buf.getGlyphPositions();
      for (let i = 0; i < infos.length; i++) glyphs.push({ gid: infos[i].codepoint, cluster: infos[i].cluster, ax: pos[i].xAdvance, dx: pos[i].xOffset, dy: pos[i].yOffset });
    } else {
      const run = this.fk.layout(text);
      let at = 0;
      for (let i = 0; i < run.glyphs.length; i++) {
        const g = run.glyphs[i];
        const p = run.positions[i];
        glyphs.push({ gid: g.id, cluster: at, ax: p.xAdvance, dx: p.xOffset, dy: p.yOffset });
        at += String.fromCodePoint(...(g.codePoints.length ? g.codePoints : [32])).length;
      }
    }
    // Cluster text for the ToUnicode map: logical order, first glyph of each cluster carries it.
    const starts = [...new Set(glyphs.map((g) => g.cluster))].sort((a, b) => a - b);
    const textOf = new Map<number, string>();
    for (let i = 0; i < starts.length; i++) textOf.set(starts[i], text.slice(starts[i], i + 1 < starts.length ? starts[i + 1] : text.length));
    const seen = new Set<number>();
    const logical = rtl ? [...glyphs].reverse() : glyphs;
    for (const g of logical) {
      const first = !seen.has(g.cluster);
      seen.add(g.cluster);
      g.cid = this.cid(g.gid, first ? textOf.get(g.cluster) || "" : "");
    }
    const width = glyphs.reduce((s, g) => s + g.ax, 0) / this.upem;
    return { font: this, glyphs, text, width };
  }

  /** Subset glyph id for an original glyph id (adds it to the subset). */
  use(gid: number): number {
    let id = this.newIds.get(gid);
    if (id === undefined) {
      id = this.subset.includeGlyph(gid);
      this.newIds.set(gid, id);
    }
    return id;
  }

  /** CID for a glyph carrying `text` in the ToUnicode map ("" = part of a cluster already named). */
  cid(gid: number, text: string): number {
    const key = `${gid}|${text}`;
    let c = this.cids.get(key);
    if (c === undefined) {
      c = this.cidGid.length;
      this.cidGid.push(this.use(gid));
      this.cids.set(key, c);
      this.widths.set(c, Math.round((this.fk.getGlyph(gid).advanceWidth * 1000) / this.upem));
      if (text) this.uni.set(c, text);
    }
    return c;
  }

  private cidToGid(): Uint8Array {
    const out = new Uint8Array(this.cidGid.length * 2);
    this.cidGid.forEach((g, i) => {
      out[i * 2] = g >> 8;
      out[i * 2 + 1] = g & 255;
    });
    return out;
  }

  key(page: PDFPage): PDFName {
    let k = this.keys.get(page);
    if (!k) {
      k = page.node.newFontDictionary(this.name, this.ref);
      this.keys.set(page, k);
    }
    return k;
  }

  /** Writes the font objects (call once, after all drawing). */
  async embed(): Promise<void> {
    const ctx: PDFContext = this.doc.context;
    const data = await new Promise<Uint8Array>((resolve, reject) => {
      const parts: Uint8Array[] = [];
      const s = this.subset.encodeStream();
      s.on("data", (b: Uint8Array) => parts.push(b));
      s.on("end", () => {
        const n = parts.reduce((a, p) => a + p.length, 0);
        const out = new Uint8Array(n);
        let o = 0;
        for (const p of parts) {
          out.set(p, o);
          o += p.length;
        }
        resolve(out);
      });
      (s as unknown as { on: (e: string, f: (e: unknown) => void) => void }).on("error", reject);
    });
    const cff = Boolean((this.subset as unknown as { cff?: unknown }).cff);
    const scale = 1000 / this.upem;
    const f = this.fk;
    const base = `${tag(this.name)}+${(f.postscriptName || this.name).replace(/[^A-Za-z0-9-]/g, "")}`;
    const file = ctx.register(ctx.flateStream(data, cff ? { Subtype: "CIDFontType0C" } : {}));
    const bb = f.bbox;
    const desc = ctx.register(
      ctx.obj({
        Type: "FontDescriptor",
        FontName: base,
        Flags: 4,
        FontBBox: [bb.minX * scale, bb.minY * scale, bb.maxX * scale, bb.maxY * scale].map(Math.round),
        ItalicAngle: f.italicAngle || 0,
        Ascent: Math.round(f.ascent * scale),
        Descent: Math.round(f.descent * scale),
        CapHeight: Math.round((f.capHeight || f.ascent) * scale),
        StemV: 0,
        [cff ? "FontFile3" : "FontFile2"]: file,
      })
    );
    const ids = [...this.widths.keys()].sort((a, b) => a - b);
    const W: Array<number | number[]> = [];
    for (const id of ids) {
      const last = W[W.length - 1];
      const prevStart = W[W.length - 2];
      if (Array.isArray(last) && typeof prevStart === "number" && prevStart + last.length === id) last.push(this.widths.get(id)!);
      else W.push(id, [this.widths.get(id)!]);
    }
    const cid = ctx.register(
      ctx.obj({
        Type: "Font",
        Subtype: cff ? "CIDFontType0" : "CIDFontType2",
        BaseFont: base,
        CIDSystemInfo: { Registry: PDFString.of("Adobe"), Ordering: PDFString.of("Identity"), Supplement: 0 },
        FontDescriptor: desc,
        W,
        ...(cff ? {} : { CIDToGIDMap: ctx.register(ctx.flateStream(this.cidToGid())) }),
      })
    );
    const toUni = ctx.register(ctx.flateStream(cmap(this.uni)));
    ctx.assign(this.ref, ctx.obj({ Type: "Font", Subtype: "Type0", BaseFont: base, Encoding: "Identity-H", DescendantFonts: [cid], ToUnicode: toUni }));
  }
}

function tag(seed: string): string {
  // (subset tag: six capital letters)
  let h = 2166136261;
  for (const c of seed + Math.random()) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  let s = "";
  for (let i = 0; i < 6; i++) {
    s += String.fromCharCode(65 + (Math.abs(h) % 26));
    h = Math.floor(Math.abs(h) / 26) + i * 7919;
  }
  return s;
}

const hex4 = (n: number) => n.toString(16).padStart(4, "0").toUpperCase();
function utf16hex(s: string): string {
  let o = "";
  for (let i = 0; i < s.length; i++) o += hex4(s.charCodeAt(i));
  return o;
}

function cmap(map: Map<number, string>): string {
  const rows = [...map.entries()].filter(([, t]) => t).sort((a, b) => a[0] - b[0]);
  const chunks: string[] = [];
  for (let i = 0; i < rows.length; i += 100) {
    const part = rows.slice(i, i + 100);
    chunks.push(`${part.length} beginbfchar\n${part.map(([id, t]) => `<${hex4(id)}> <${utf16hex(t)}>`).join("\n")}\nendbfchar`);
  }
  return `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${chunks.join("\n")}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
}

// ---------------------------------------------------------------- bidi + drawing

type Seg = { text: string; rtl: boolean };

/** Not a letter, digit or mark: takes its direction from the text around it (UAX #9 neutrals). */
const NEUTRAL = /[^\p{L}\p{N}\p{M}]/u;

/** First strong character decides the paragraph direction (UAX #9 P2/P3, like CSS `unicode-bidi: plaintext`). */
export function paragraphRtl(text: string): boolean {
  for (const ch of text) {
    if (NEUTRAL.test(ch) || /[\p{N}\p{M}]/u.test(ch)) continue;
    return RTL_CH.test(ch);
  }
  return false;
}

/**
 * Splits a line into runs in VISUAL order (left to right), each with its direction. A small
 * Unicode Bidi Algorithm (UAX #9) for one paragraph without explicit embeddings: W1 (marks), W4
 * (separators between digits), W7 (digits after Latin), N1/N2 (neutrals), I1/I2 (levels) and
 * L2 (reordering). This matches the browser preview (`unicode-bidi: plaintext`), e.g. in a
 * left-to-right paragraph "Hello QA سلام 123" shows as "Hello QA 123 سلام".
 * `paraRtl` is the direction of the whole paragraph (a wrapped line keeps its paragraph's direction).
 */
export function bidiSegments(line: string, paraRtl?: boolean): { segs: Seg[]; rtl: boolean } {
  const chars = [...line];
  const rtl = paraRtl ?? paragraphRtl(line);
  type T = "L" | "R" | "EN" | "ON";
  const t: T[] = chars.map((ch) => (/\p{N}/u.test(ch) ? "EN" : RTL_CH.test(ch) && !/\p{M}/u.test(ch) ? "R" : /\p{L}/u.test(ch) ? "L" : "ON"));
  // W1: a combining mark takes the type of the character before it
  for (let i = 0; i < chars.length; i++) if (/\p{M}/u.test(chars[i])) t[i] = i ? t[i - 1] : rtl ? "R" : "L";
  // W4: one , or . between digits is a digit
  for (let i = 1; i + 1 < chars.length; i++) if (t[i] === "ON" && /[.,٫٬]/.test(chars[i]) && t[i - 1] === "EN" && t[i + 1] === "EN") t[i] = "EN";
  // W7: digits after Latin (or at the start of a left-to-right paragraph) are Latin
  let strong: "L" | "R" = rtl ? "R" : "L";
  for (let i = 0; i < chars.length; i++) {
    if (t[i] === "L" || t[i] === "R") strong = t[i] as "L" | "R";
    else if (t[i] === "EN" && strong === "L") t[i] = "L";
  }
  // N1/N2: neutrals between two of the same direction (digits count as R) take it, else the paragraph's
  const dir = (x: T) => (x === "L" ? "L" : "R");
  for (let i = 0; i < chars.length; ) {
    if (t[i] !== "ON") { i++; continue; }
    let j = i;
    while (j < chars.length && t[j] === "ON") j++;
    const before = i ? dir(t[i - 1]) : rtl ? "R" : "L";
    const after = j < chars.length ? dir(t[j]) : rtl ? "R" : "L";
    const d: T = before === after ? before : rtl ? "R" : "L";
    for (let k = i; k < j; k++) t[k] = d;
    i = j;
  }
  // I1/I2: levels
  const base = rtl ? 1 : 0;
  const lv = t.map((x) => (base === 0 ? (x === "R" ? 1 : x === "EN" ? 2 : 0) : x === "L" || x === "EN" ? 2 : 1));
  // runs of one level, then L2: reverse every sequence at level >= k, from the highest level down to 1
  type RunL = { text: string; lv: number };
  let runs: RunL[] = [];
  for (let i = 0; i < chars.length; i++) {
    const last = runs[runs.length - 1];
    if (last && last.lv === lv[i]) last.text += chars[i];
    else runs.push({ text: chars[i], lv: lv[i] });
  }
  const max = Math.max(0, ...runs.map((r) => r.lv));
  for (let k = max; k >= 1; k--) {
    const outR: RunL[] = [];
    for (let i = 0; i < runs.length; ) {
      if (runs[i].lv < k) { outR.push(runs[i++]); continue; }
      let j = i;
      while (j < runs.length && runs[j].lv >= k) j++;
      outR.push(...runs.slice(i, j).reverse());
      i = j;
    }
    runs = outR;
  }
  return { segs: runs.map((r) => ({ text: r.text, rtl: r.lv % 2 === 1 })), rtl };
}

export type FontPick = (text: string, rtl: boolean) => Promise<ShapedFont>;

/** Shapes a whole line into visually ordered runs (left to right). */
export async function shapeLine(line: string, pick: FontPick, paraRtl?: boolean): Promise<{ runs: ShapedRun[]; width: number; rtl: boolean }> {
  const hb = await loadHarfBuzz();
  if (!hb && RTL_CH.test(line)) throw new ShapingUnavailableError();
  const { segs, rtl } = bidiSegments(line, paraRtl);
  const runs: ShapedRun[] = [];
  for (const s of segs) {
    if (!s.text) continue;
    const font = await pick(s.text, s.rtl);
    // Like the browser's CSS font fallback (the Latin face comes first in the editor's font list):
    // spaces and ASCII punctuation inside a right-to-left run use the Latin font when it has them.
    const latin = s.rtl ? await pick("a", false) : null;
    const own = (ch: string) => /[\p{M}\u200c-\u200f]/u.test(ch) || (font.covers(ch) && !(latin && latin !== font && !RTL_CH.test(ch) && latin.covers(ch)));
    if ([...s.text].every(own)) {
      runs.push(font.shape(s.text, s.rtl, hb));
      continue;
    }
    // BUG-1640: characters the font lacks (e.g. "(", ")", "-", "?" in the Noto Naskh subset) come
    // from the fallback font, as the browser does, instead of an empty .notdef box.
    // (covers() treats a space as covered, so check the Latin face first for those.)
    const parts: { text: string; own: boolean }[] = [];
    for (const ch of s.text) {
      const mine = own(ch);
      const last = parts[parts.length - 1];
      if (last && last.own === mine) last.text += ch;
      else parts.push({ text: ch, own: mine });
    }
    const shapedParts: ShapedRun[] = [];
    for (const pt of parts) shapedParts.push((pt.own ? font : await pick(pt.text.replace(RTL_G, ""), false)).shape(pt.text, s.rtl, hb));
    runs.push(...(s.rtl ? shapedParts.reverse() : shapedParts));
  }
  // bidiSegments returns the runs in visual order already
  return { runs, width: runs.reduce((a, r) => a + r.width, 0), rtl };
}

const n = (v: number) => PDFNumber.of(Math.round(v * 1000) / 1000);

/**
 * Draws shaped runs with their left edge at (x, baseline) in the current user space (the caller has
 * already set up the visual matrix). `italic` adds a 12° slant for fonts without an italic face.
 */
export function drawShaped(
  page: PDFPage,
  shaped: { runs: ShapedRun[] },
  x: number,
  baseline: number,
  size: number,
  rgbColor: [number, number, number],
  italic = false
) {
  const ops: PDFOperator[] = [];
  ops.push(PDFOperator.of(Op.BeginText));
  ops.push(PDFOperator.of(Op.NonStrokingColorRgb, rgbColor.map((c) => n(c))));
  const slant = italic ? Math.tan((12 * Math.PI) / 180) : 0;
  let pen = x;
  for (const r of shaped.runs) {
    const k = size / r.font.upem;
    ops.push(PDFOperator.of(Op.SetFontAndSize, [r.font.key(page), n(size)]));
    const placed: Array<{ g: ShapedGlyph; x: number; y: number }> = [];
    for (const g of r.glyphs) {
      placed.push({ g, x: pen + g.dx * k, y: baseline + g.dy * k });
      pen += g.ax * k;
    }
    for (const p of placed) {
      ops.push(PDFOperator.of(Op.SetTextMatrix, [n(1), n(0), n(slant), n(1), n(p.x), n(p.y)]));
      ops.push(PDFOperator.of(Op.ShowText, [PDFHexString.of(hex4(p.g.cid ?? r.font.cid(p.g.gid, "")))]));
    }
  }
  ops.push(PDFOperator.of(Op.EndText));
  page.pushOperators(...ops);
}

/**
 * Shaped text with a rotation (degrees, counter-clockwise) around its baseline-left corner (x, y)
 * and an opacity: used by Watermark (BUG-1673) for Urdu / Arabic and other non-Latin text.
 */
export function drawShapedRotated(
  page: PDFPage,
  shaped: { runs: ShapedRun[] },
  o: { x: number; y: number; size: number; rgb: [number, number, number]; angle: number; opacity: number }
) {
  const rad = (o.angle * Math.PI) / 180;
  const c = Math.cos(rad);
  const sn = Math.sin(rad);
  const ops: PDFOperator[] = [PDFOperator.of(Op.PushGraphicsState)];
  if (o.opacity < 1) {
    const gs = page.doc.context.obj({ Type: "ExtGState", ca: o.opacity, CA: o.opacity });
    const name = page.node.newExtGState("RbWm", page.doc.context.register(gs));
    ops.push(PDFOperator.of(Op.SetGraphicsStateParams, [name]));
  }
  ops.push(PDFOperator.of(Op.ConcatTransformationMatrix, [n(c), n(sn), n(-sn), n(c), n(o.x), n(o.y)]));
  ops.push(PDFOperator.of(Op.BeginText));
  ops.push(PDFOperator.of(Op.NonStrokingColorRgb, o.rgb.map((v) => n(v))));
  let pen = 0;
  for (const r of shaped.runs) {
    const k = o.size / r.font.upem;
    ops.push(PDFOperator.of(Op.SetFontAndSize, [r.font.key(page), n(o.size)]));
    for (const g of r.glyphs) {
      ops.push(PDFOperator.of(Op.SetTextMatrix, [n(1), n(0), n(0), n(1), n(pen + g.dx * k), n(g.dy * k)]));
      ops.push(PDFOperator.of(Op.ShowText, [PDFHexString.of(hex4(g.cid ?? r.font.cid(g.gid, "")))]));
      pen += g.ax * k;
    }
  }
  ops.push(PDFOperator.of(Op.EndText), PDFOperator.of(Op.PopGraphicsState));
  page.pushOperators(...ops);
}

/** Per-document cache of shaped fonts, embedded at the end with `embedAll`. */
export function shapedFonts(doc: PDFDocument, fetchBytes: (path: string) => Promise<Uint8Array>) {
  const cache = new Map<string, Promise<ShapedFont>>();
  const get = (path: string) => {
    let p = cache.get(path);
    if (!p) {
      p = Promise.all([fetchBytes(path), loadHarfBuzz()]).then(([b, hb]) => new ShapedFont(doc, b, path.replace(/^.*\/|\.[a-z]+$/gi, ""), hb));
      cache.set(path, p);
    }
    return p;
  };
  return {
    get,
    async embedAll() {
      for (const p of cache.values()) await (await p).embed();
    },
    used: () => cache.size > 0,
  };
}
