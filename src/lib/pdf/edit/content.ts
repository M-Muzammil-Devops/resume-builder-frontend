/**
 * Edit Text (BUG-1601): removes the original text of edited lines from a page's content stream.
 *
 * The stream is tokenized with byte offsets and only the text-showing operators of an edited line are
 * replaced (by a glyph-less TJ that advances the text position by the same amount, so later text on
 * that line keeps its place). Every other byte of the decoded stream is kept as it was, so untouched
 * text stays byte-identical. A line is only removed when every show operator that starts inside it
 * also ends inside it and its font widths are known; otherwise it falls back to a whiteout box.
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
  if (sub === "/Type3") return null;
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

type GState = { ctm: M; tc: number; tw: number; th: number; tl: number; font: string | null; fs: number; rise: number };

type Show = { s: number; e: number; start: { x: number; y: number }; end: { x: number; y: number }; repl: string | null; target?: Target };

/**
 * Removes the text of `targets` from the page content. Returns the ids of targets that were removed;
 * the rest need a whiteout. The page content is only rewritten when at least one target is removed.
 */
export function removeText(doc: PDFDocument, page: PDFPage, targets: Target[], sharedRefs: Set<string>): Set<string> {
  const done = new Set<string>();
  if (!targets.length) return done;
  const node = page.node;
  const raw = node.get(PDFName.of("Contents"));
  const refs: PDFRef[] = raw instanceof PDFRef && doc.context.lookup(raw) instanceof PDFStream ? [raw] : raw instanceof PDFRef ? ((doc.context.lookup(raw) as PDFArray)?.asArray?.() as PDFRef[]) ?? [] : raw instanceof PDFArray ? (raw.asArray() as PDFRef[]) : [];
  if (!refs.length || refs.some((r) => !(r instanceof PDFRef) || sharedRefs.has(r.toString()))) return done;
  const res = node.Resources();
  const fontsDict = res ? (doc.context.lookup(res.get(PDFName.of("Font"))) as PDFDict | undefined) : undefined;
  const metrics = new Map<string, Metrics | null>();
  const metricOf = (name: string) => {
    if (!metrics.has(name)) {
      let m: Metrics | null = null;
      try {
        m = metricsOf(doc, fontsDict ? (doc.context.lookup(fontsDict.get(PDFName.of(name))) as PDFDict | undefined) : undefined);
      } catch {
        m = null;
      }
      metrics.set(name, m);
    }
    return metrics.get(name)!;
  };

  const decoded: Uint8Array[] = [];
  const shows: Array<Show[]> = [];
  const bad = new Set<string>();
  let gs: GState = { ctm: I, tc: 0, tw: 0, th: 1, tl: 0, font: null, fs: 0, rise: 0 };
  const stack: GState[] = [];
  let tm: M = I;
  let tlm: M = I;
  const pad = 1.5;
  const inBox = (t: Target, p: { x: number; y: number }, slack: number) => p.x >= t.x0 - slack && p.x <= t.x1 + slack && p.y >= t.y0 - pad && p.y <= t.y1 + pad;
  try {
    for (const ref of refs) {
      const st = doc.context.lookup(ref);
      if (!(st instanceof PDFRawStream)) return done;
      const bytes = decodePDFRawStream(st).decode();
      decoded.push(bytes);
      const list: Show[] = [];
      shows.push(list);
      const lx = new Lexer(bytes);
      let ops: Tok[] = [];
      for (let t = lx.next(); t; t = lx.next()) {
        if (t.t !== "op") {
          ops.push(t);
          continue;
        }
        const a = ops;
        ops = [];
        const num = (k: number) => (a[k] && a[k].t === "num" ? (a[k] as { v: number }).v : 0);
        const op = t.v;
        switch (op) {
          case "q":
            stack.push({ ...gs });
            break;
          case "Q":
            gs = stack.pop() ?? gs;
            break;
          case "cm":
            gs.ctm = mul([num(0), num(1), num(2), num(3), num(4), num(5)], gs.ctm);
            break;
          case "BT":
            tm = tlm = I;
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
          case "Tf":
            gs.font = a[0]?.t === "name" ? a[0].v : null;
            gs.fs = num(1);
            break;
          case "Td":
          case "TD":
            if (op === "TD") gs.tl = -num(1);
            tlm = mul([1, 0, 0, 1, num(0), num(1)], tlm);
            tm = tlm;
            break;
          case "Tm":
            tlm = tm = [num(0), num(1), num(2), num(3), num(4), num(5)];
            break;
          case "T*":
            tlm = mul([1, 0, 0, 1, 0, -gs.tl], tlm);
            tm = tlm;
            break;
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
              prefix += "T* ";
            }
            const m = gs.font ? metricOf(gs.font) : null;
            const start = apply(mul(tm, gs.ctm), 0, gs.rise);
            const items: Tok[] = op === "TJ" ? (a[0]?.t === "arr" ? a[0].v : []) : a.filter((x) => x.t === "str");
            // advance in text space units (before Th), and the same advance as a TJ number
            let adv = 0;
            let known = Boolean(m) && gs.fs !== 0;
            for (const it of items) {
              if (it.t === "num") adv -= (it.v / 1000) * gs.fs;
              else if (it.t === "str" && m) {
                const s = it.v;
                if (m.twoByte) {
                  for (let k = 0; k + 1 < s.length; k += 2) adv += (m.width((s[k] << 8) | s[k + 1]) / 1000) * gs.fs + gs.tc;
                } else for (let k = 0; k < s.length; k++) adv += (m.width(s[k]) / 1000) * gs.fs + gs.tc + (s[k] === 32 ? gs.tw : 0);
              }
            }
            if (!m) known = false;
            tm = mul([1, 0, 0, 1, adv * gs.th, 0], tm);
            const end = apply(mul(tm, gs.ctm), 0, gs.rise);
            const s0 = op === "TJ" || op === "Tj" ? (a[0]?.s ?? t.s) : (a[0]?.s ?? t.s);
            const show: Show = { s: s0, e: t.e, start, end, repl: null };
            const tj = gs.fs ? -(adv / gs.fs) * 1000 : 0;
            show.repl = known ? `${prefix}[${fmt(tj)}] TJ` : null;
            for (const tg of targets) {
              const sIn = inBox(tg, start, 1.2);
              const eIn = inBox(tg, end, 1.2 + Math.abs(gs.fs) * 0.4);
              const hit = sIn || tg.starts.some((p) => Math.abs(p.x - start.x) < 1.2 && Math.abs(p.y - start.y) < 1.2);
              if (hit && (!eIn || !known)) bad.add(tg.id);
              else if (hit) show.target = tg;
              else if (!sIn && eIn && Math.hypot(end.x - start.x, end.y - start.y) > 0.5 && !inBox(tg, start, 1e9)) {
                /* other line ending here: different baseline, ignore */
              } else if (!sIn && eIn && start.x < tg.x0 - 1.2 && Math.abs(start.y - (tg.y0 + tg.y1) / 2) < (tg.y1 - tg.y0) / 2 + pad) bad.add(tg.id);
            }
            list.push(show);
            break;
          }
          default:
            break;
        }
      }
    }
  } catch {
    return done;
  }

  // A target is removed only when every pdf.js run start of it is covered by one of its show ops.
  for (const tg of targets) {
    if (bad.has(tg.id)) continue;
    const mine = shows.flat().filter((s) => s.target === tg);
    if (!mine.length) continue;
    const covered = tg.starts.every((p) => mine.some((s) => p.x >= Math.min(s.start.x, s.end.x) - 1.2 && p.x <= Math.max(s.start.x, s.end.x) + 1.2 && Math.abs(p.y - s.start.y) < 1.5));
    if (covered) done.add(tg.id);
  }
  if (!done.size) return done;

  refs.forEach((ref, k) => {
    const edits = shows[k].filter((s) => s.target && done.has(s.target.id) && s.repl);
    if (!edits.length) return;
    const src = decoded[k];
    const enc = new TextEncoder();
    const parts: Uint8Array[] = [];
    let at = 0;
    for (const s of edits.sort((x, y) => x.s - y.s)) {
      parts.push(src.subarray(at, s.s), enc.encode(s.repl!));
      at = s.e;
    }
    parts.push(src.subarray(at));
    const total = parts.reduce((x, p) => x + p.length, 0);
    const out = new Uint8Array(total);
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    doc.context.assign(ref, doc.context.flateStream(out));
  });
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
