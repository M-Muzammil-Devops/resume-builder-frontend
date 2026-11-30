/**
 * Edit Text (BUG-1601): removes the original text of edited lines from a page's content stream.
 *
 * The stream is tokenized with byte offsets. Show operators that draw glyphs inside an edited line are
 * rewritten glyph by glyph: glyphs inside the line become an equal TJ advance, the others stay, so
 * later text keeps its place. Every other byte of the decoded stream is kept as it was. Form
 * XObjects get a private edited copy; shared content streams are copied. When a glyph's width is
 * unknown the line is reported as not removed and the caller flattens that page (BUG-1707).
 */
import { Font as StdFont, FontNames, Encodings } from "@pdf-lib/standard-fonts";
import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFStream, decodePDFRawStream, type PDFDocument, type PDFPage } from "pdf-lib";

type M = [number, number, number, number, number, number];
const I: M = [1, 0, 0, 1, 0, 0];
const mul = (a: M, b: M): M => [
  a[0] * b[0] + a[1] * b[2],
  a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2],
  a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4],
  a[4] * b[1] + a[5] * b[3] + b[5],
];
const apply = (m: M, x: number, y: number) => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });

/** Edited line in page user space: bounding box plus the start points pdf.js reported for its runs. */
export type Target = { id: string; x0: number; y0: number; x1: number; y1: number; starts: Array<{ x: number; y: number }> };

// ---------------------------------------------------------------- tokenizer

type Tok =
  | { t: "num"; v: number; s: number; e: number }
  | { t: "str"; v: Uint8Array; s: number; e: number }
  | { t: "name"; v: string; s: number; e: number }
  | { t: "arr"; v: Tok[]; s: number; e: number }
  | { t: "other"; s: number; e: number }
  | { t: "op"; v: string; s: number; e: number };

const WS = new Set([0, 9, 10, 12, 13, 32]);
const DELIM = new Set([40, 41, 60, 62, 91, 93, 123, 125, 47, 37]);

class Lexer {
  i = 0;
  constructor(readonly b: Uint8Array) {}
  skip() {
    const b = this.b;
    while (this.i < b.length) {
      const c = b[this.i];
      if (WS.has(c)) this.i++;
      else if (c === 37) while (this.i < b.length && b[this.i] !== 10 && b[this.i] !== 13) this.i++;
      else break;
    }
  }
  next(): Tok | null {
    this.skip();
    const b = this.b;
    if (this.i >= b.length) return null;
    const s = this.i;
    const c = b[s];
    if (c === 40) return { t: "str", v: this.litStr(), s, e: this.i };
    if (c === 60 && b[s + 1] === 60) return this.dict(s);
    if (c === 60) return { t: "str", v: this.hexStr(), s, e: this.i };
    if (c === 91) {
      this.i++;
      const v: Tok[] = [];
      for (;;) {
        this.skip();
        if (this.i >= b.length) throw new Error("eof");
        if (b[this.i] === 93) {
          this.i++;
          break;
        }
        const t = this.next();
        if (!t) throw new Error("eof");
        v.push(t);
      }
      return { t: "arr", v, s, e: this.i };
    }
    if (c === 47) {
      this.i++;
      while (this.i < b.length && !WS.has(b[this.i]) && !DELIM.has(b[this.i])) this.i++;
      return { t: "name", v: latin(b.subarray(s + 1, this.i)), s, e: this.i };
    }
    if (c === 41 || c === 62 || c === 93 || c === 123 || c === 125) {
      this.i++;
      return { t: "other", s, e: this.i };
    }
    while (this.i < b.length && !WS.has(b[this.i]) && !DELIM.has(b[this.i])) this.i++;
    const word = latin(b.subarray(s, this.i));
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word)) return { t: "num", v: parseFloat(word), s, e: this.i };
    if (word === "true" || word === "false" || word === "null") return { t: "other", s, e: this.i };
    if (word === "BI") {
      this.inlineImage();
      return { t: "op", v: "BI", s, e: this.i };
    }
    return { t: "op", v: word, s, e: this.i };
  }
  dict(s: number): Tok {
    this.i += 2;
    let depth = 1;
    const b = this.b;
    while (this.i < b.length && depth) {
      if (b[this.i] === 60 && b[this.i + 1] === 60) {
        depth++;
        this.i += 2;
      } else if (b[this.i] === 62 && b[this.i + 1] === 62) {
        depth--;
        this.i += 2;
      } else if (b[this.i] === 40) this.litStr();
      else this.i++;
    }
    return { t: "other", s, e: this.i };
  }
  litStr(): Uint8Array {
    const b = this.b;
    const out: number[] = [];
    let depth = 0;
    this.i++;
    while (this.i < b.length) {
      const c = b[this.i++];
      if (c === 92) {
        const d = b[this.i++];
        if (d === 110) out.push(10);
        else if (d === 114) out.push(13);
        else if (d === 116) out.push(9);
        else if (d === 98) out.push(8);
        else if (d === 102) out.push(12);
        else if (d === 13) {
          if (b[this.i] === 10) this.i++;
        } else if (d === 10) {
          /* line continuation */
        } else if (d >= 48 && d <= 55) {
          let v = d - 48;
          for (let k = 0; k < 2 && b[this.i] >= 48 && b[this.i] <= 55; k++) v = v * 8 + (b[this.i++] - 48);
          out.push(v & 255);
        } else out.push(d);
      } else if (c === 40) {
        depth++;
        out.push(c);
      } else if (c === 41) {
        if (!depth) break;
        depth--;
        out.push(c);
      } else out.push(c);
    }
    return Uint8Array.from(out);
  }
  hexStr(): Uint8Array {
    const b = this.b;
    this.i++;
    let h = "";
    while (this.i < b.length && b[this.i] !== 62) {
      const c = b[this.i++];
      if (!WS.has(c)) h += String.fromCharCode(c);
    }
    this.i++;
    if (h.length % 2) h += "0";
    const out = new Uint8Array(h.length / 2);
    for (let k = 0; k < out.length; k++) out[k] = parseInt(h.substr(k * 2, 2), 16);
    return out;
  }
  inlineImage() {
    const b = this.b;
    // skip to "ID", then binary data up to whitespace + "EI" + whitespace/end
    while (this.i < b.length - 1 && !(b[this.i] === 73 && b[this.i + 1] === 68 && WS.has(b[this.i - 1]) && (WS.has(b[this.i + 2]) || this.i + 2 >= b.length))) this.i++;
    this.i += 3;
    while (this.i < b.length - 1 && !(WS.has(b[this.i - 1]) && b[this.i] === 69 && b[this.i + 1] === 73 && (this.i + 2 >= b.length || WS.has(b[this.i + 2])))) this.i++;
    this.i += 2;
  }
}

const latin = (u: Uint8Array) => {
  let s = "";
  for (let k = 0; k < u.length; k++) s += String.fromCharCode(u[k]);
  return s;
};

// ---------------------------------------------------------------- font widths

type Metrics = { twoByte: boolean; width: (code: number) => number };

const STD: Record<string, FontNames> = {
  Helvetica: FontNames.Helvetica,
  "Helvetica-Bold": FontNames.HelveticaBold,
  "Helvetica-Oblique": FontNames.HelveticaOblique,
  "Helvetica-BoldOblique": FontNames.HelveticaBoldOblique,
  "Times-Roman": FontNames.TimesRoman,
  "Times-Bold": FontNames.TimesRomanBold,
  "Times-Italic": FontNames.TimesRomanItalic,
  "Times-BoldItalic": FontNames.TimesRomanBoldItalic,
  Courier: FontNames.Courier,
  "Courier-Bold": FontNames.CourierBold,
  "Courier-Oblique": FontNames.CourierOblique,
  "Courier-BoldOblique": FontNames.CourierBoldOblique,
  Arial: FontNames.Helvetica,
  "Arial,Bold": FontNames.HelveticaBold,
  "Arial-BoldMT": FontNames.HelveticaBold,
  ArialMT: FontNames.Helvetica,
};

function metricsOf(doc: PDFDocument, fontDict: PDFDict | undefined): Metrics | null {
  if (!fontDict) return null;
  const lk = (d: PDFDict, k: string) => doc.context.lookup(d.get(PDFName.of(k)));
  const sub = (lk(fontDict, "Subtype") as PDFName | undefined)?.asString();
  if (sub === "/Type0") {
    const enc = (lk(fontDict, "Encoding") as PDFName | undefined)?.asString?.();
    if (enc !== "/Identity-H") return null;
    const desc = lk(fontDict, "DescendantFonts") as PDFArray | undefined;
    const cid = desc ? (doc.context.lookup(desc.get(0)) as PDFDict) : undefined;
    if (!cid) return null;
    const dw = (lk(cid, "DW") as PDFNumber | undefined)?.asNumber() ?? 1000;
    const map = new Map<number, number>();
    const W = lk(cid, "W") as PDFArray | undefined;
    if (W) {
      const arr = W.asArray().map((o) => doc.context.lookup(o));
      for (let k = 0; k < arr.length; ) {
        const a = (arr[k] as PDFNumber).asNumber();
        const nx = arr[k + 1];
        if (nx instanceof PDFArray) {
          nx.asArray().forEach((w, j) => map.set(a + j, (doc.context.lookup(w) as PDFNumber).asNumber()));
          k += 2;
        } else {
          const b = (nx as PDFNumber).asNumber();
          const w = (arr[k + 2] as PDFNumber).asNumber();
          for (let c = a; c <= b && c - a < 65536; c++) map.set(c, w);
          k += 3;
        }
      }
    }
    return { twoByte: true, width: (c) => map.get(c) ?? dw };
  }
  if (sub === "/Type3") {
    // BUG-1707: Type3 glyph widths are /Widths in glyph space, scaled by /FontMatrix.
    const widths = lk(fontDict, "Widths") as PDFArray | undefined;
    const fm = lk(fontDict, "FontMatrix") as PDFArray | undefined;
    if (!widths || !fm) return null;
    const sx = (doc.context.lookup(fm.get(0)) as PDFNumber).asNumber() * 1000;
    const first = (lk(fontDict, "FirstChar") as PDFNumber | undefined)?.asNumber() ?? 0;
    const ws = widths.asArray().map((o) => (doc.context.lookup(o) as PDFNumber).asNumber() * sx);
    return { twoByte: false, width: (c) => (c >= first && c - first < ws.length ? ws[c - first] : 0) };
  }
  const widths = lk(fontDict, "Widths") as PDFArray | undefined;
  if (widths) {
    const first = (lk(fontDict, "FirstChar") as PDFNumber | undefined)?.asNumber() ?? 0;
    const ws = widths.asArray().map((o) => (doc.context.lookup(o) as PDFNumber).asNumber());
    const fd = lk(fontDict, "FontDescriptor") as PDFDict | undefined;
    const missing = fd ? ((lk(fd, "MissingWidth") as PDFNumber | undefined)?.asNumber() ?? 0) : 0;
    return { twoByte: false, width: (c) => (c >= first && c - first < ws.length ? ws[c - first] : missing) };
  }
  // Standard 14 font without /Widths: AFM metrics, WinAnsi (or default) encoding only.
  const base = (lk(fontDict, "BaseFont") as PDFName | undefined)?.asString().slice(1) ?? "";
  const std = STD[base];
  const enc = lk(fontDict, "Encoding");
  if (!std || (enc && !(enc instanceof PDFName && enc.asString() === "/WinAnsiEncoding"))) return null;
  const f = StdFont.load(std);
  const names = winAnsiNames();
  return { twoByte: false, width: (c) => (names.has(c) ? (f.getWidthOfGlyph(names.get(c)!) ?? 0) : 0) };
}

let winAnsi: Map<number, string> | null = null;
function winAnsiNames(): Map<number, string> {
  if (!winAnsi) {
    winAnsi = new Map();
    const e = Encodings.WinAnsi;
    for (const cp of e.supportedCodePoints) {
      const { code, name } = e.encodeUnicodeCodePoint(cp);
      if (!winAnsi.has(code)) winAnsi.set(code, name);
    }
  }
  return winAnsi;
}

// ---------------------------------------------------------------- removal

type GState = { ctm: M; tc: number; tw: number; th: number; tl: number; font: PDFDict | null; fs: number; rise: number };
type Edit = { s: number; e: number; repl: string };
type Pt = { x: number; y: number };
type Ctx = {
  doc: PDFDocument;
  targets: Target[];
  /** glyph spans removed per target (for the coverage check) */
  hits: Map<string, Array<{ a: Pt; b: Pt }>>;
  /** targets that may still have text we could not measure */
  unsafe: Set<string>;
  metrics: Map<PDFDict, Metrics | null>;
  seq: { n: number };
};

const PAD = 1.5;
const inBox = (t: Target, p: Pt, slack: number) => p.x >= t.x0 - slack && p.x <= t.x1 + slack && p.y >= t.y0 - PAD && p.y <= t.y1 + PAD;
const onLine = (t: Target, p: Pt) => p.y >= t.y0 - PAD && p.y <= t.y1 + PAD;
const hex = (b: number[]) => `<${b.map((v) => v.toString(16).padStart(2, "0")).join("")}>`;

function decodeStream(st: unknown): Uint8Array | null {
  if (st instanceof PDFRawStream) return decodePDFRawStream(st).decode();
  if (st instanceof PDFStream) return (st as unknown as { getUnencodedContents(): Uint8Array }).getUnencodedContents();
  return null;
}

function splice(src: Uint8Array, edits: Edit[]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  let at = 0;
  for (const s of [...edits].sort((x, y) => x.s - y.s)) {
    parts.push(src.subarray(at, s.s), enc.encode(s.repl));
    at = s.e;
  }
  parts.push(src.subarray(at));
  const out = new Uint8Array(parts.reduce((x, p) => x + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const sub = (doc: PDFDocument, d: PDFDict | undefined, k: string) => (d ? (doc.context.lookup(d.get(PDFName.of(k))) as PDFDict | undefined) : undefined);

/**
 * Scans one content stream (page or Form XObject) and returns the byte edits that take the glyphs
 * inside the targets out. Text inside Form XObjects is handled by drawing a private, edited copy of
 * the form (new resource name), so other pages / other uses of the same form are untouched.
 * `res` is the resources dictionary; `addXObject` registers a new form for this stream.
 */
type Names = { replaced: Set<string>; plain: Map<string, number> };
const names = (): Names => ({ replaced: new Set(), plain: new Map() });
/** Drops XObject names whose every use was replaced by an edited copy (so the old form is unreachable). */
function dropReplaced(doc: PDFDocument, res: PDFDict | null, n: Names) {
  const xo = res ? sub(doc, res, "XObject") : undefined;
  if (!xo) return;
  for (const k of n.replaced) if (!n.plain.get(k)) xo.delete(PDFName.of(k));
}

function scan(c: Ctx, bytes: Uint8Array, res: PDFDict | undefined, state: { gs: GState }, addXObject: (st: PDFRawStream) => string, depth: number, used: Names): Edit[] {
  const { doc, targets } = c;
  const edits: Edit[] = [];
  const fonts = sub(doc, res, "Font");
  const xobjs = sub(doc, res, "XObject");
  const stack: GState[] = [];
  let tm: M = I;
  let tlm: M = I;
  let lost = false; // text position unknown (after a show op with unknown widths)
  // marked content: /ActualText of a span whose glyphs were removed is removed too (BUG-1707)
  const marks: Array<{ dict: Tok | null; hit: boolean }> = [];
  const lx = new Lexer(bytes);
  let ops: Tok[] = [];
  const metricOf = (f: PDFDict | null) => {
    if (!f) return null;
    if (!c.metrics.has(f)) {
      let m: Metrics | null = null;
      try {
        m = metricsOf(doc, f);
      } catch {
        m = null;
      }
      c.metrics.set(f, m);
    }
    return c.metrics.get(f)!;
  };
  for (let t = lx.next(); t; t = lx.next()) {
    if (t.t !== "op") {
      ops.push(t);
      continue;
    }
    const a = ops;
    ops = [];
    const gs = state.gs;
    const num = (k: number) => (a[k] && a[k].t === "num" ? (a[k] as { v: number }).v : 0);
    const op = t.v;
    switch (op) {
      case "q":
        stack.push({ ...gs });
        break;
      case "Q":
        state.gs = stack.pop() ?? gs;
        break;
      case "cm":
        gs.ctm = mul([num(0), num(1), num(2), num(3), num(4), num(5)], gs.ctm);
        break;
      case "BT":
        tm = tlm = I;
        lost = false;
        break;
      case "Tc":
        gs.tc = num(0);
        break;
      case "Tw":
        gs.tw = num(0);
        break;
      case "Tz":
        gs.th = num(0) / 100;
        break;
      case "TL":
        gs.tl = num(0);
        break;
      case "Ts":
        gs.rise = num(0);
        break;
      case "Tf": {
        const nm = a[0]?.t === "name" ? a[0].v : null;
        gs.font = nm && fonts ? ((doc.context.lookup(fonts.get(PDFName.of(nm))) as PDFDict | undefined) ?? null) : null;
        gs.fs = num(1);
        break;
      }
      case "Td":
      case "TD":
        if (op === "TD") gs.tl = -num(1);
        tlm = mul([1, 0, 0, 1, num(0), num(1)], tlm);
        tm = tlm;
        lost = false;
        break;
      case "Tm":
        tlm = tm = [num(0), num(1), num(2), num(3), num(4), num(5)];
        lost = false;
        break;
      case "T*":
        tlm = mul([1, 0, 0, 1, 0, -gs.tl], tlm);
        tm = tlm;
        lost = false;
        break;
      case "BMC":
        marks.push({ dict: null, hit: false });
        break;
      case "BDC": {
        const d = a[1] && a[1].t === "other" && /\/ActualText\b/.test(latin(bytes.subarray(a[1].s, a[1].e))) ? a[1] : null;
        marks.push({ dict: d, hit: false });
        break;
      }
      case "EMC": {
        const mk = marks.pop();
        if (mk?.dict && mk.hit) edits.push({ s: mk.dict.s, e: mk.dict.e, repl: "<<>>" });
        break;
      }
      case "Do": {
        const nm = a[0]?.t === "name" ? a[0].v : null;
        if (!nm || !xobjs || depth > 8) break;
        used.plain.set(nm, (used.plain.get(nm) ?? 0) + 1);
        const ref = xobjs.get(PDFName.of(nm));
        const st = doc.context.lookup(ref);
        if (!(st instanceof PDFRawStream) || (st.dict.get(PDFName.of("Subtype")) as PDFName | undefined)?.asString() !== "/Form") break;
        const mx = st.dict.lookup(PDFName.of("Matrix"));
        const fm: M = mx instanceof PDFArray && mx.size() === 6 ? (mx.asArray().map((v) => (doc.context.lookup(v) as PDFNumber).asNumber()) as M) : I;
        const inner = { gs: { ...gs, ctm: mul(fm, gs.ctm) } };
        const fres = (st.dict.lookup(PDFName.of("Resources")) as PDFDict | undefined) ?? res;
        const fbytes = decodeStream(st);
        if (!fbytes) break;
        // a private resources copy for the edited form, filled only if something nested changes
        let fresCopy: PDFDict | null = null;
        const addInner = (x: PDFRawStream) => {
          fresCopy ??= fres ? fres.clone(doc.context) : doc.context.obj({});
          const xo0 = sub(doc, fresCopy, "XObject");
          const xo = xo0 ? xo0.clone(doc.context) : doc.context.obj({});
          const name = `RbE${++c.seq.n}`;
          xo.set(PDFName.of(name), doc.context.register(x));
          fresCopy.set(PDFName.of("XObject"), xo);
          return name;
        };
        const innerNames = names();
        const fed = scan(c, fbytes, fres, inner, addInner, depth + 1, innerNames);
        if (!fed.length) break;
        if (fresCopy) dropReplaced(doc, fresCopy, innerNames);
        used.plain.set(nm, (used.plain.get(nm) ?? 1) - 1);
        used.replaced.add(nm);
        const out = doc.context.flateStream(splice(fbytes, fed));
        for (const [k, v] of st.dict.entries()) {
          const key = k.asString();
          if (key === "/Length" || key === "/Filter" || key === "/DecodeParms") continue;
          out.dict.set(k, v);
        }
        if (fresCopy) out.dict.set(PDFName.of("Resources"), fresCopy);
        const name = addXObject(out);
        edits.push({ s: a[0].s, e: t.e, repl: `/${name} Do` });
        break;
      }
      case "Tj":
      case "TJ":
      case "'":
      case '"': {
        let prefix = "";
        if (op === '"') {
          gs.tw = num(0);
          gs.tc = num(1);
          prefix = `${fmt(gs.tw)} Tw ${fmt(gs.tc)} Tc `;
        }
        if (op === "'" || op === '"') {
          tlm = mul([1, 0, 0, 1, 0, -gs.tl], tlm);
          tm = tlm;
          lost = false;
          prefix += "T* ";
        }
        const m = metricOf(gs.font);
        const trm = mul(tm, gs.ctm);
        const start = apply(trm, 0, gs.rise);
        const items: Tok[] = op === "TJ" ? (a[0]?.t === "arr" ? a[0].v : []) : a.filter((x) => x.t === "str");
        if (!m || !gs.fs || lost) {
          // Unknown widths: we cannot tell which glyphs are where. Any target on this baseline that the
          // text could reach is unsafe (handled by the caller: flatten).
          for (const tg of targets) if (onLine(tg, start) && start.x <= tg.x1 + PAD) c.unsafe.add(tg.id);
          if (!m || !gs.fs) lost = true;
          break;
        }
        type P = { num: number } | { bytes: number[]; adv: number; hit: Target | null };
        const pieces: P[] = [];
        let pos = 0;
        let any = false;
        for (const it of items) {
          if (it.t === "num") {
            pieces.push({ num: it.v });
            pos -= (it.v / 1000) * gs.fs;
          } else if (it.t === "str") {
            const s = it.v;
            const step = m.twoByte ? 2 : 1;
            for (let k = 0; k + step - 1 < s.length; k += step) {
              const code = m.twoByte ? (s[k] << 8) | s[k + 1] : s[k];
              const w = (m.width(code) / 1000) * gs.fs;
              const adv = w + gs.tc + (!m.twoByte && code === 32 ? gs.tw : 0);
              const mid = apply(trm, (pos + w / 2) * gs.th, gs.rise);
              let hit: Target | null = null;
              if (code !== 32 || w > 0) for (const tg of targets) if (inBox(tg, mid, 0.3)) hit = tg;
              if (hit) {
                any = true;
                for (const mk of marks) mk.hit = true;
                const list = c.hits.get(hit.id) ?? [];
                list.push({ a: apply(trm, pos * gs.th, gs.rise), b: apply(trm, (pos + w) * gs.th, gs.rise) });
                c.hits.set(hit.id, list);
              }
              pieces.push({ bytes: Array.from(s.subarray(k, k + step)), adv, hit });
              pos += adv;
            }
          }
        }
        tm = mul([1, 0, 0, 1, pos * gs.th, 0], tm);
        if (!any) break;
        const out: string[] = [];
        let buf: number[] = [];
        const flush = () => {
          if (buf.length) out.push(hex(buf));
          buf = [];
        };
        for (const p of pieces) {
          if ("num" in p) {
            flush();
            out.push(fmt(p.num));
          } else if (p.hit) {
            flush();
            out.push(fmt(-(p.adv / gs.fs) * 1000));
          } else buf.push(...p.bytes);
        }
        flush();
        const s0 = a.find((x) => x.t === "arr" || x.t === "str" || x.t === "num")?.s ?? t.s;
        edits.push({ s: s0, e: t.e, repl: `${prefix}[${out.join(" ")}] TJ` });
        break;
      }
      default:
        break;
    }
  }
  return edits;
}

/**
 * Removes the text of `targets` from the page: every glyph whose centre lies inside a target box is
 * taken out of its show operator (replaced by an equal advance, so the rest of the line keeps its
 * place), including text in Form XObjects, Type3 fonts and operators that run past the edited line.
 * Content streams shared with other pages are copied first. Returns the ids of the targets that are
 * fully gone; for any other target the caller must flatten (BUG-1707), never just cover it.
 */
export function removeText(doc: PDFDocument, page: PDFPage, targets: Target[], sharedRefs: Set<string>): Set<string> {
  const done = new Set<string>();
  if (!targets.length) return done;
  const node = page.node;
  const raw = node.get(PDFName.of("Contents"));
  const refs: PDFRef[] = raw instanceof PDFRef && doc.context.lookup(raw) instanceof PDFStream ? [raw] : raw instanceof PDFRef ? ((doc.context.lookup(raw) as PDFArray)?.asArray?.() as PDFRef[]) ?? [] : raw instanceof PDFArray ? (raw.asArray() as PDFRef[]) : [];
  if (!refs.length || refs.some((r) => !(r instanceof PDFRef))) return done;
  const c: Ctx = { doc, targets, hits: new Map(), unsafe: new Set(), metrics: new Map(), seq: { n: Date.now() % 100000 } };
  const res = node.Resources();
  let resCopy: PDFDict | null = null;
  const addXObject = (x: PDFRawStream) => {
    resCopy ??= res ? res.clone(doc.context) : doc.context.obj({});
    const xo0 = sub(doc, resCopy, "XObject");
    const xo = xo0 ? xo0.clone(doc.context) : doc.context.obj({});
    const name = `RbE${++c.seq.n}`;
    xo.set(PDFName.of(name), doc.context.register(x));
    resCopy.set(PDFName.of("XObject"), xo);
    return name;
  };
  const state = { gs: { ctm: I, tc: 0, tw: 0, th: 1, tl: 0, font: null, fs: 0, rise: 0 } as GState };
  const newRefs: PDFRef[] = [];
  const used = names();
  let changed = false;
  try {
    for (const ref of refs) {
      const bytes = decodeStream(doc.context.lookup(ref));
      if (!bytes) return done;
      const ed = scan(c, bytes, res, state, addXObject, 0, used);
      if (!ed.length) {
        newRefs.push(ref);
        continue;
      }
      changed = true;
      const st = doc.context.flateStream(splice(bytes, ed));
      if (sharedRefs.has(ref.toString())) newRefs.push(doc.context.register(st));
      else {
        doc.context.assign(ref, st);
        newRefs.push(ref);
      }
    }
  } catch {
    return done;
  }
  if (changed) {
    if (newRefs.some((r, k) => r !== refs[k])) node.set(PDFName.of("Contents"), doc.context.obj(newRefs));
    if (resCopy) {
      dropReplaced(doc, resCopy, used);
      node.set(PDFName.of("Resources"), resCopy);
    }
  }
  // A target is gone when nothing unmeasured could reach it and every pdf.js run start is covered.
  for (const tg of targets) {
    if (c.unsafe.has(tg.id)) continue;
    const mine = c.hits.get(tg.id) ?? [];
    if (!mine.length) continue;
    const covered = tg.starts.every((p) =>
      mine.some((s) => p.x >= Math.min(s.a.x, s.b.x) - 1.5 && p.x <= Math.max(s.a.x, s.b.x) + 1.5 && Math.abs(p.y - s.a.y) < 2)
    );
    if (covered) done.add(tg.id);
  }
  return done;
}

const fmt = (v: number) => (Math.round(v * 1000) / 1000).toString();

/** Content stream refs used by more than one page (never rewritten). */
export function sharedContentRefs(doc: PDFDocument): Set<string> {
  const seen = new Map<string, number>();
  for (const p of doc.getPages()) {
    const raw = p.node.get(PDFName.of("Contents"));
    const list = raw instanceof PDFArray ? raw.asArray() : raw ? [raw] : [];
    const arr = list.length === 1 && list[0] instanceof PDFRef && doc.context.lookup(list[0]) instanceof PDFArray ? (doc.context.lookup(list[0]) as PDFArray).asArray() : list;
    for (const r of arr) if (r instanceof PDFRef) seen.set(r.toString(), (seen.get(r.toString()) ?? 0) + 1);
  }
  return new Set([...seen].filter(([, c]) => c > 1).map(([k]) => k));
}
