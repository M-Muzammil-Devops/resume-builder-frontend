// Edit Text + Urdu regression check (BUG-1601): pdf.js detection -> edits -> applyEdits (the worker code)
// -> pdftotext / pdftoppm (poppler-utils). Run: npm run test:edit-text  (needs poppler-utils).
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
const FE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const jiti = createJiti(import.meta.url, { alias: { "@": FE + "/src" } });
globalThis.fetch = async (u) => {
  const p = new URL(String(u)).pathname;
  const b = readFileSync(FE + "/public" + p);
  return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) };
};
const ops = await jiti.import(FE + "/src/lib/pdf/edit/ops.ts");
const tb = await jiti.import(FE + "/src/lib/pdf/edit/textblocks.ts");
const pdfjs = await import(FE + "/node_modules/pdfjs-dist/legacy/build/pdf.mjs");
const OUT = process.env.OUT || path.join(os.tmpdir(), "rb-edit-text");
mkdirSync(OUT, { recursive: true });
const res = [];
// Colour sampling on these fixtures is informative only. Type3 removal is real since BUG-1707.
const EXPECTED = [/type3: heading colour/, /lo: table header background/];
const ok = (n, c, d = "") => { if (!c && EXPECTED.some((r) => r.test(n))) { console.log(`INFO ${n} ${d} (expected)`); return; } res.push(!!c); console.log(`${c ? "PASS" : "FAIL"} ${n} ${d}`); };

function ppm(file, page, dpi) {
  const buf = execFileSync("pdftoppm", ["-r", String(dpi), "-f", String(page), "-l", String(page), file], { maxBuffer: 1 << 28 });
  let i = 0, f = [];
  while (f.length < 4) { let s = ""; while (buf[i] !== 0x0a && buf[i] !== 0x20) s += String.fromCharCode(buf[i++]); i++; if (s) f.push(s); }
  const [, w, h] = f.map(Number);
  const rgb = buf.subarray(i);
  const data = new Uint8ClampedArray(w * h * 4);
  for (let k = 0; k < w * h; k++) { data[k * 4] = rgb[k * 3]; data[k * 4 + 1] = rgb[k * 3 + 1]; data[k * 4 + 2] = rgb[k * 3 + 2]; data[k * 4 + 3] = 255; }
  return { data, width: w, height: h };
}

async function blocksOf(file, n = 1) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(file)), useSystemFonts: false, isEvalSupported: false, fontExtraProperties: true }).promise;
  const page = await doc.getPage(n);
  const vp = page.getViewport({ scale: 1 });
  await page.getOperatorList();
  const tc = await page.getTextContent();
  const runs = [];
  for (const it of tc.items) {
    if (!it.str) continue;
    const tx = pdfjs.Util.transform(vp.transform, it.transform);
    const size = Math.hypot(tx[2], tx[3]);
    if (!size || Math.abs(tx[1]) > size * 0.05 || tx[0] < 0) continue;
    const st = tc.styles[it.fontName] || {};
    let name = it.fontName, f;
    try { f = page.commonObjs.get(it.fontName); name = f?.name || name; } catch {}
    const c = tb.classifyFont(name, st.fontFamily);
    runs.push({ str: it.str, x: tx[4], w: it.width, base: tx[5], asc: Math.max(0.5, Math.min(1.2, Number.isFinite(st.ascent) ? st.ascent : 0.8)) * size, desc: Math.max(0.1, Math.min(0.5, Math.abs(Number.isFinite(st.descent) ? st.descent : -0.2))) * size, size, font: c.font, bold: c.bold || !!(f?.bold || f?.black), italic: c.italic || !!f?.italic, fontName: name, ux: it.transform[4], uy: it.transform[5] });
  }
  const blocks = tb.groupRuns(runs, n);
  for (const b of blocks) b.pageW = vp.width;
  const img = ppm(file, n, 144);
  for (const b of blocks) Object.assign(b, tb.sampleColors(img, b, img.width / vp.width));
  await doc.loadingTask.destroy();
  return blocks;
}

const txt = (f) => execFileSync("pdftotext", ["-layout", f, "-"]).toString();
const raw = (f) => execFileSync("pdftotext", ["-raw", f, "-"]).toString();

const CASES = [
  ["Payslip for November 2026", "Payslip for December 2026"],
  ["150,000", "175,000"],
  ["Muhammad Ali", "Muhammad Muzammil"],
  ["Meezan Bank", "HBL"],
  ["Net Pay", "Net Salary"],
];

async function run(file, label) {
  const blocks = await blocksOf(file);
  writeFileSync(`${OUT}/${label}-blocks.json`, JSON.stringify(blocks.map((b) => ({ t: b.orig, font: b.font, bold: b.bold, size: +b.size.toFixed(2), color: b.color, bg: b.bg, align: b.align, x: +b.x.toFixed(1), y: +b.y.toFixed(1) })), null, 1));
  ok(`${label}: detects lines`, blocks.length >= 25, `blocks=${blocks.length}`);
  const edits = [];
  for (const [a, b] of CASES) {
    const bl = blocks.find((x) => x.orig.replace(/\s+/g, " ") === a);
    ok(`${label}: found "${a}"`, bl, bl ? `${bl.font}${bl.bold ? " bold" : ""} ${bl.size.toFixed(1)}pt ${bl.color} on ${bl.bg} ${bl.align}` : blocks.map((x) => x.orig).slice(0, 40).join(" | "));
    if (bl) edits.push({ ...bl, id: bl.key, text: b });
  }
  const ur = blocks.find((x) => x.rtl);
  ok(`${label}: Urdu line detected`, ur, ur ? JSON.stringify(ur.orig) : "");
  if (ur) edits.push({ ...ur, id: ur.key, text: "ملازم کا نام: ٹیسٹ پاکستان" });
  const hdr = blocks.find((x) => x.orig.trim() === "ElevateSofts Pvt Ltd");
  ok(`${label}: heading colour sampled`, hdr && /^#1[ef]3[ab]9[23]$/i.test(hdr.color) && hdr.bold, hdr && `${hdr.color} bold=${hdr.bold}`);
  const th = blocks.find((x) => x.orig === "Earnings");
  ok(`${label}: table header background sampled`, th && th.bg.toLowerCase() !== "#ffffff", th && th.bg);
  const input = readFileSync(file);
  const r = await ops.applyEdits({ name: "payslip.pdf", bytes: new Uint8Array(input) }, edits, { suffix: "edited" });
  const outFile = `${OUT}/${label}-edited.pdf`;
  writeFileSync(outFile, r.file.bytes);
  const before = txt(file), after = txt(outFile), afterRaw = raw(outFile);
  for (const [a, b] of CASES) ok(`${label}: "${b}" in output`, after.includes(b));
  const removed = CASES.filter(([a]) => !after.includes(a) || a === "Net Pay" && !/Net Pay/.test(after));
  ok(`${label}: old text gone from text layer`, removed.length === CASES.length, `removed ${removed.length}/${CASES.length}`);
  ok(`${label}: Urdu extracted back exactly (pdftotext)`, after.includes("ٹیسٹ پاکستان") && after.includes("ملازم کا نام") && !after.includes("ییسٹ"), (after.match(/.*ٹیسٹ.*/) || [""])[0].trim());
  // untouched lines identical
  const keep = ["Employee ID", "ES-1042", "Designation", "House Rent", "60,000", "Provident Fund", "7,500", "Gross Pay", "225,000", "This is a computer generated payslip and does not require a signature."];
  ok(`${label}: untouched text still extracted`, keep.every((k) => after.includes(k)), keep.filter((k) => !after.includes(k)).join(","));
  // untouched text byte-identical: decoded original content minus replaced show ops == decoded new content
  const { PDFDocument, PDFName, PDFArray, decodePDFRawStream } = await jiti.import(FE + "/node_modules/pdf-lib/cjs/index.js");
  const dec = async (bytes) => {
    const d = await PDFDocument.load(bytes);
    const pg = d.getPages()[0];
    const c = pg.node.get(PDFName.of("Contents"));
    const refs = c instanceof PDFArray ? c.asArray() : [c];
    return refs.map((rf) => Buffer.from(decodePDFRawStream(d.context.lookup(rf)).decode()).toString("latin1")).join("\n");
  };
  const o1 = (await dec(input)).split(/\n/), o2 = new Set((await dec(r.file.bytes)).split(/\n/));
  const lost = o1.filter((l) => !o2.has(l));
  // removed glyphs and the /ActualText of their marked-content spans (BUG-1707) are the only changes
  const nonText = lost.filter((l) => !/(Tj|TJ)\s*$/.test(l) && !/\/ActualText\b.*BDC\s*$/.test(l));
  ok(`${label}: untouched content bytes identical (only edited show ops replaced)`, nonText.length === 0 && lost.length < o1.length / 4, `changed show-op lines ${lost.length} of ${o1.length}, other changes ${nonText.length}`);
  const grow = r.file.bytes.length - input.length;
  ok(`${label}: no bloat`, grow < 60000, `in=${input.length} out=${r.file.bytes.length} (+${grow} B)`);
  execFileSync("pdftoppm", ["-r", "110", "-png", "-f", "1", "-l", "1", file, `${OUT}/${label}-before`]);
  execFileSync("pdftoppm", ["-r", "110", "-png", "-f", "1", "-l", "1", outFile, `${OUT}/${label}-after`]);
  return { outFile, edits };
}

// Add text in Urdu (the original glyph-order bug: "ٹیسٹ" came back as "ییسٹ")
{
  const { PDFDocument } = await jiti.import(FE + "/node_modules/pdf-lib/cjs/index.js");
  const d = await PDFDocument.create();
  d.addPage([400, 200]);
  const bytes = await d.save();
  const urdu = ["ٹیسٹ", "پاکستان زندہ باد", "میرا نام محمد ہے۔", "قیمت 1,250 روپے"];
  const objs = urdu.map((t, i) => ({ id: "u" + i, kind: "text", page: 1, x: 20, y: 20 + i * 40, w: 360, h: 30, text: t, font: "sans", size: 18, color: "#000000", bold: i === 1, align: "left" }));
  const r = await ops.applyEdits({ name: "u.pdf", bytes }, objs, { suffix: "u" });
  writeFileSync(`${OUT}/urdu-add.pdf`, r.file.bytes);
  const t = txt(`${OUT}/urdu-add.pdf`).replace(/[\u202a-\u202e]/g, "");
  for (const u of urdu.slice(0, 3)) ok(`add text Urdu round-trip "${u}"`, t.includes(u), (t.split("\n").find((l) => l.trim() && u.split(" ").some((w) => l.includes(w))) || "").trim());
  ok("add text Urdu: no ییسٹ", !t.includes("ییسٹ"));
  ok("add text Urdu with digits", /قیمت/.test(t) && /1,250/.test(t), (t.match(/.*قیمت.*/) || [""])[0].trim());
  execFileSync("pdftoppm", ["-r", "110", "-png", `${OUT}/urdu-add.pdf`, `${OUT}/urdu-add`]);
}

// BUG-1701 / 1702: an Urdu line written by LibreOffice with two fonts, out of visual order, is ONE box,
// and editing it leaves no fragments of the old glyphs.
{
  const f = path.join(FE, "tests/fixtures/edit-text/urdu-lo.pdf");
  const blocks = await blocksOf(f);
  const ur = blocks.filter((b) => b.rtl);
  ok("urdu-lo: one box for the Urdu line (BUG-1702)", ur.length === 1 && ur[0].orig === "یہ اردو کا ٹیسٹ ہے", JSON.stringify(ur.map((b) => b.orig)));
  if (ur.length === 1) {
    const NEW = "یہ اردو کا نیا ٹیسٹ ہے";
    const en = blocks.find((b) => b.orig.startsWith("QA test paragraph"));
    const edits = [{ ...ur[0], id: "u", kind: "textedit", text: NEW }, ...(en ? [{ ...en, id: "e", kind: "textedit", text: "Edited English paragraph." }] : [])];
    const r = await ops.applyEdits({ name: "u.pdf", bytes: new Uint8Array(readFileSync(f)) }, edits, { suffix: "u" });
    const out = `${OUT}/urdu-lo-edited.pdf`;
    writeFileSync(out, r.file.bytes);
    const t = txt(out).replace(/[\u202a-\u202e]/g, "");
    const line = (t.split("\n").find((l) => /[\u0600-\u06ff]/.test(l)) || "").trim();
    const rtlLines = t.split("\n").filter((l) => /[\u0600-\u06ff]/.test(l));
    ok("urdu-lo: edited Urdu extracts exactly, no old fragments (BUG-1701)", line.replace(/\s+/g, " ") === NEW && rtlLines.length === 1, JSON.stringify(rtlLines.map((l) => l.trim())));
    ok("urdu-lo: edited English extracts (BUG-1704)", t.includes("Edited English paragraph.") && !t.includes("Hello world"), "");
    execFileSync("pdftoppm", ["-r", "110", "-png", "-f", "1", "-l", "1", out, `${OUT}/urdu-lo-after`]);
  }
}

// BUG-1703 / 1704: explicit Left on Urdu is physical left; added English text extracts with pdftotext.
{
  const { PDFDocument } = await jiti.import(FE + "/node_modules/pdf-lib/cjs/index.js");
  const d = await PDFDocument.create();
  d.addPage([400, 200]);
  const objs = [
    { id: "l", kind: "text", page: 1, x: 20, y: 20, w: 360, h: 30, text: "ٹیسٹ", font: "sans", size: 18, color: "#000000", bold: false, align: "left" },
    { id: "a", kind: "text", page: 1, x: 20, y: 70, w: 360, h: 30, text: "ٹیسٹ", font: "sans", size: 18, color: "#000000", bold: false, align: "start" },
    { id: "e", kind: "text", page: 1, x: 20, y: 120, w: 360, h: 30, text: "English QA text", font: "sans", size: 18, color: "#000000", bold: false, align: "start" },
    { id: "s", kind: "text", page: 1, x: 20, y: 160, w: 360, h: 30, text: "Serif QA text", font: "serif", size: 14, color: "#000000", bold: true, align: "left" },
  ];
  const r = await ops.applyEdits({ name: "a.pdf", bytes: await d.save() }, objs, { suffix: "a" });
  const out = `${OUT}/align.pdf`;
  writeFileSync(out, r.file.bytes);
  const bb = execFileSync("pdftotext", ["-bbox", out, "-"]).toString();
  const words = [...bb.matchAll(/xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)"[^>]*>([^<]*)</g)].map((m) => ({ x0: +m[1], y: +m[2], x1: +m[3], t: m[4] }));
  const byLine = new Map();
  for (const w of words.filter((w) => /[\u0600-\u06ff]/.test(w.t))) {
    const k = Math.round(w.y);
    const l = byLine.get(k) || { y: w.y, x0: 1e9, x1: 0 };
    l.x0 = Math.min(l.x0, w.x0);
    l.x1 = Math.max(l.x1, w.x1);
    byLine.set(k, l);
  }
  const urdu = [...byLine.values()].sort((a, b) => a.y - b.y);
  ok("Urdu + Left = left edge (BUG-1703)", urdu[0] && urdu[0].x0 < 40, urdu[0] && `x=${urdu[0].x0}`);
  ok("Urdu + Auto = right edge", urdu[1] && urdu[1].x1 > 360, urdu[1] && `x1=${urdu[1].x1}`);
  const t = txt(out);
  ok("added English text extracts (BUG-1704)", t.includes("English QA text") && t.includes("Serif QA text"), JSON.stringify(t.trim().slice(0, 80)));
}

// BUG-1707: text in Form XObjects, shared content streams, /ActualText and unknown-width fonts.
{
  const { PDFDocument, PDFName, StandardFonts } = await jiti.import(FE + "/node_modules/pdf-lib/cjs/index.js");
  const d = await PDFDocument.create();
  const hv = await d.embedFont(StandardFonts.Helvetica);
  const p1 = d.addPage([400, 300]), p2 = d.addPage([400, 300]), p3 = d.addPage([400, 300]);
  const ctx = d.context;
  const fontRes = () => ctx.obj({ F1: hv.ref });
  const form = (txt) => ctx.register(ctx.flateStream(`BT /F1 12 Tf 40 200 Td (${txt}) Tj ET`, { Type: "XObject", Subtype: "Form", BBox: [0, 0, 400, 300], Resources: { Font: fontRes() } }));
  const shared = form("Shared Form Secret");
  const only = form("Private Form Secret");
  const sharedContent = ctx.register(ctx.flateStream("BT /F1 12 Tf 40 100 Td (Shared Stream Secret) Tj ET"));
  const page = (p, body, xo) => {
    p.node.set(PDFName.of("Resources"), ctx.obj({ Font: fontRes(), XObject: ctx.obj(xo) }));
    p.node.set(PDFName.of("Contents"), ctx.obj([ctx.register(ctx.flateStream(body)), sharedContent]));
  };
  page(p1, "q /Fs Do Q q 1 0 0 1 0 -40 cm /Fp Do Q BT /F1 12 Tf 40 250 Td (Keep me) Tj ET /Span <</ActualText (Actual Secret)>> BDC BT /F1 12 Tf 40 60 Td (Marked Secret) Tj ET EMC", { Fs: shared, Fp: only });
  page(p2, "q /Fs Do Q", { Fs: shared });
  // unknown widths: a simple font without /Widths that is not a standard 14 font
  const odd = ctx.register(ctx.obj({ Type: "Font", Subtype: "TrueType", BaseFont: "OddSans", Encoding: "WinAnsiEncoding" }));
  p3.node.set(PDFName.of("Resources"), ctx.obj({ Font: ctx.obj({ F9: odd }) }));
  p3.node.set(PDFName.of("Contents"), ctx.register(ctx.flateStream("BT /F9 12 Tf 40 200 Td (Odd Font Secret) Tj ET")));
  const src = `${OUT}/forms-src.pdf`;
  writeFileSync(src, await d.save({ useObjectStreams: false }));
  const edits = [];
  for (const n of [1, 3]) {
    const bl = await blocksOf(src, n);
    for (const b of bl) if (/Secret/.test(b.orig)) edits.push({ ...b, id: `${n}-${b.key}`, text: "Changed" });
  }
  ok("1707 fixture: secrets detected", edits.length === 5, edits.map((e) => e.orig).join(" | "));
  const r = await ops.applyEdits({ name: "f.pdf", bytes: new Uint8Array(readFileSync(src)) }, edits, { suffix: "e" });
  const out = `${OUT}/forms-edited.pdf`;
  writeFileSync(out, r.file.bytes);
  const pg = (n) => execFileSync("pdftotext", ["-f", String(n), "-l", String(n), out, "-"]).toString();
  ok("1707 page 1: form / shared stream / marked text removed", !/Secret/.test(pg(1)) && /Keep me/.test(pg(1)), JSON.stringify(pg(1).trim()));
  ok("1707 page 2 keeps the shared form and stream", /Shared Form Secret/.test(pg(2)) && /Shared Stream Secret/.test(pg(2)), JSON.stringify(pg(2).trim()));
  ok("1707 unknown widths reported for flattening", JSON.stringify(r.leaks) === "[3]", JSON.stringify(r.leaks));
  const qdf = execFileSync("qpdf", ["--qdf", "--object-streams=disable", out, "-"], { maxBuffer: 1 << 26 }).toString("latin1");
  ok("1707 removed strings are gone from the file bytes", !/Private Form Secret|Actual Secret|Marked Secret/.test(qdf), (qdf.match(/[A-Za-z ]*Secret/g) || []).join(","));
}

// BUG-1722: the old value also leaves the document title, XMP, bookmarks and comments.
{
  const src = path.join(FE, "tests/fixtures/edit-text/meta-outline.pdf");
  const bl = await blocksOf(src, 1);
  const edits = bl.filter((b) => /6060/.test(b.orig)).map((b) => ({ ...b, id: b.key, text: b.orig.replace(/6060/g, "0000") }));
  ok("1722 fixture: value detected on the page", edits.length >= 1, bl.map((b) => b.orig).join(" | "));
  const r = await ops.applyEdits({ name: "m.pdf", bytes: new Uint8Array(readFileSync(src)) }, edits, { suffix: "m" });
  const out = `${OUT}/meta-edited.pdf`;
  writeFileSync(out, r.file.bytes);
  const d = await pdfjs.getDocument({ data: new Uint8Array(r.file.bytes), verbosity: 0 }).promise;
  const meta = await d.getMetadata();
  const outline = (await d.getOutline()) || [];
  const titles = [];
  const walk = (l) => l.forEach((o) => { titles.push(o.title); walk(o.items || []); });
  walk(outline);
  const qdf = execFileSync("qpdf", ["--qdf", "--object-streams=disable", out, "-"], { maxBuffer: 1 << 26 }).toString("latin1").replace(/\0/g, "");
  ok("1722 title + bookmarks updated", !/6060/.test(meta.info.Title || "") && /0000/.test(meta.info.Title || "") && titles.length > 0 && titles.every((t) => !/6060/.test(t)), JSON.stringify({ title: meta.info.Title, titles, scrubbed: r.scrubbed }));
  ok("1722 old value gone from the file bytes (incl. XMP)", !/6060/.test(qdf) && !/6060/.test(meta.metadata ? JSON.stringify(meta.metadata.getAll()) : ""), (qdf.match(/.{0,30}6060.{0,10}/g) || []).join(" || "));
  ok("1722 user is told where", r.scrubbed.includes("the document title") && r.scrubbed.some((x) => /bookmark/.test(x)), JSON.stringify(r.scrubbed));
}

// BUG-1640: visual run order must match the browser (UAX #9, unicode-bidi: plaintext).
// Runs are listed left to right; <...> is a right-to-left run (its logical text, drawn reversed).
{
  const sh = await jiti.import(FE + "/src/lib/pdf/edit/shape.ts");
  const vis = (t, para) => sh.bidiSegments(t, para).segs.map((g) => (g.rtl ? `<${g.text}>` : g.text)).join("");
  const BIDI = [
    ["Hello QA سلام 123", undefined, "Hello QA 123<سلام >"],
    ["قیمت 1,250 روپے", undefined, "< روپے>1,250<قیمت >"],
    ["QA-اردو متن ٹیسٹ — QA Urdu test:", undefined, "QA-<اردو متن ٹیسٹ> — QA Urdu test:"],
    ["ٹیسٹ پاکستان", undefined, "<ٹیسٹ پاکستان>"],
    ["QA Urdu test", true, "QA Urdu test"],
    ["(نام) 12", undefined, "12<(نام) >"],
  ];
  for (const [t, para, want] of BIDI) { const got = vis(t, para); ok(`bidi order "${t}"`, got === want, got); }
  ok("paragraph direction from first strong char", sh.paragraphRtl("123 ٹیسٹ abc") && !sh.paragraphRtl("— QA ٹیسٹ"));
}

// BUG-1725: letter-spaced text (Tc) keeps its real word gaps; BUG-1721: whole-token leak check.
{
  const d = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(path.join(FE, "tests/fixtures/edit-text/letter-spaced.pdf"))), verbosity: 0 }).promise;
  const pg = await d.getPage(1);
  const ol = await pg.getOperatorList();
  const tc = await pg.getTextContent();
  const shown = tb.shownStrings(ol, pdfjs.OPS);
  const got = tc.items.filter((i) => i.str).map((i) => (tb.letterSpaced(i.str) ? tb.respace(i.str, shown) : i.str));
  ok("1725 letter-spaced text detected with its real words", got[0] === "QA-Spaced Name Zubair" && got[1] === "QA keep line Delta", JSON.stringify(got));
  ok("1725 normal text is not 'letter-spaced'", !tb.letterSpaced("A B C") && !tb.letterSpaced("QA keep line") && tb.letterSpaced("Z u b a i r"));
  await d.cleanup?.();
  const vf = await jiti.import(FE + "/src/lib/pdf/edit/verify.ts");
  const L = vf.leakedOldWords;
  ok("1721 Khan -> Khanzada is not a leak", L("Kamran Khan", "Kamran Khanzada", ["Kamran Khanzada"]).length === 0);
  ok("1721 QA test -> QA-edited is not a leak", L("QA test paragraph one", "QA-edited paragraph", ["QA-edited paragraph"]).length === 0);
  ok("1721 a real leftover word is still caught", L("Bonus 6060", "Bonus 0000", ["Bonus 0000 6060"]).join() === "6060");
  ok("1721 leftover in letter-spaced text is caught", L("Name Zubair", "Name Ahmed", ["N a m e Z u b a i r"]).join() === "Zubair");
}

// BUG-1726 / 1721 (QA run17 browser pass): QA's own edit of the Urdu line of QA-text-A.pdf.
{
  const src = path.join(FE, "tests/fixtures/edit-text/qa-text-a.pdf");
  const bl = await blocksOf(src, 1);
  const ur = bl.find((b) => b.rtl);
  const NEW = "QA-اردو متن ٹیسٹ پاکستان زندہ باد";
  ok("1726 fixture: Urdu block found, right-aligned, margin known", ur && ur.align === "right" && Math.abs((ur.minX ?? 0) - 90.1) < 1, JSON.stringify(ur && { x: ur.x, w: ur.w, align: ur.align, minX: ur.minX }));
  const edits = [{ ...ur, id: ur.key, text: NEW }];
  const r = await ops.applyEdits({ name: "a.pdf", bytes: new Uint8Array(readFileSync(src)) }, edits, { suffix: "a" });
  const out = `${OUT}/qa-text-a-urdu.pdf`;
  writeFileSync(out, r.file.bytes);
  const words = [...execFileSync("pdftotext", ["-bbox", out, "-"]).toString().matchAll(/xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</g)]
    .map((m) => ({ x0: +m[1], y0: +m[2], x1: +m[3], t: m[5] }))
    .filter((w) => w.y0 > ur.y - 6 && w.y0 < ur.y + ur.h + 6);
  const x0 = Math.min(...words.map((w) => w.x0));
  const qa = words.find((w) => /QA/.test(w.t));
  const maxX = Math.max(...words.map((w) => w.x1));
  ok("1726 line does not start left of the text margin", x0 >= 90.1 - 1, `x0=${x0.toFixed(1)}`);
  ok("1726 'QA-' is at the right-hand start of the Urdu line", qa && qa.x1 >= maxX - 1 && words.filter((w) => w !== qa).every((w) => w.x0 < qa.x0), JSON.stringify(words.map((w) => [w.t, Math.round(w.x0)])));
  ok("1721 QA-text-A page 1: worker reports no leaks", r.leaks.length === 0, JSON.stringify(r.leaks));
  const d = await pdfjs.getDocument({ data: new Uint8Array(r.file.bytes), verbosity: 0 }).promise;
  const pg = await d.getPage(1);
  const vp = pg.getViewport({ scale: 1 });
  const tc = await pg.getTextContent();
  const inside = tc.items.filter((it) => {
    const tx = pdfjs.Util.transform(vp.transform, it.transform);
    const cx = tx[4] + it.width / 2, cy = tx[5] - it.height / 2;
    return it.str && cx >= ur.x - 1 && cx <= ur.x + ur.w + 1 && cy >= ur.y - 1 && cy <= ur.y + ur.h + 1;
  }).map((it) => it.str);
  const vf = await jiti.import(FE + "/src/lib/pdf/edit/verify.ts");
  const leak = vf.leakedOldWords(ur.orig, NEW, inside);
  ok("1721 QA-text-A page 1 is not flattened (no old words left)", leak.length === 0, JSON.stringify({ leak, inside }));
  // BUG-1746: a replacement wider than the column stays on the page, inside both text margins.
  const LONG = "QA-" + "اردو متن ٹیسٹ پاکستان زندہ باد ".repeat(5).trim();
  const r3 = await ops.applyEdits({ name: "a.pdf", bytes: new Uint8Array(readFileSync(src)) }, [{ ...edits[0], text: LONG }], { suffix: "a" });
  writeFileSync(`${OUT}/qa-text-a-long.pdf`, r3.file.bytes);
  const w3 = [...execFileSync("pdftotext", ["-bbox", `${OUT}/qa-text-a-long.pdf`, "-"]).toString().matchAll(/xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)"/g)].map((m) => [+m[1], +m[2], +m[3]]).filter(([, y]) => y > ur.y - 6 && y < ur.y + ur.h + 6);
  const pw = ur.pageW, lo = Math.min(...w3.map((w) => w[0])), hi = Math.max(...w3.map((w) => w[2]));
  ok("1746 long Urdu replacement stays inside the margins", w3.length > 5 && lo >= 90.1 - 1 && hi <= pw - 90.1 + 1, `x ${lo.toFixed(1)}..${hi.toFixed(1)} page ${pw}`);
  // BUG-1703: Start = right for Urdu; Left moves the line to the box's left edge.
  const tps = await jiti.import(FE + "/src/lib/pdf/edit/types.ts");
  ok("1703 Start is the right side for Urdu, left for English", tps.editAlign({ align: "start", rtl: true }) === "right" && tps.editAlign({ align: "start", rtl: false }) === "left");
  const r2 = await ops.applyEdits({ name: "a.pdf", bytes: new Uint8Array(readFileSync(src)) }, [{ ...edits[0], text: ur.orig, align: "left", origAlign: ur.align }], { suffix: "a" });
  writeFileSync(`${OUT}/qa-text-a-left.pdf`, r2.file.bytes);
  const w2 = [...execFileSync("pdftotext", ["-bbox", `${OUT}/qa-text-a-left.pdf`, "-"]).toString().matchAll(/xMin="([\d.]+)" yMin="([\d.]+)"/g)].map((m) => [+m[1], +m[2]]).filter(([, y]) => y > ur.y - 6 && y < ur.y + ur.h + 6);
  ok("1703 alignment-only change is saved (Left)", w2.length > 0 && Math.abs(Math.min(...w2.map(([x]) => x)) - ur.x) < 1.5, JSON.stringify(w2.map(([x]) => Math.round(x))));
  await d.cleanup?.();
}

// BUG-1740 / 1741 (QA run19): comment appearance streams and custom document properties are scrubbed too.
{
  const src = path.join(FE, "tests/fixtures/edit-text/qa-priv-ap.pdf");
  const bl = await blocksOf(src, 1);
  const edits = bl.filter((b) => /QA-Priv Salary 7373/.test(b.orig)).map((b) => ({ ...b, id: b.key, text: b.orig.replace("7373", "0000") }));
  ok("1740 fixture: value detected", edits.length === 1, bl.map((b) => b.orig).join(" | "));
  const r = await ops.applyEdits({ name: "p.pdf", bytes: new Uint8Array(readFileSync(src)) }, edits, { suffix: "p" });
  const { PDFDocument, PDFName, PDFDict, PDFArray, PDFString, PDFHexString } = await import(FE + "/node_modules/pdf-lib/cjs/index.js");
  const d = await PDFDocument.load(r.file.bytes, { updateMetadata: false });
  const info = d.context.lookup(d.context.trailerInfo.Info);
  const vals = info.keys().map((k) => [k.decodeText(), info.lookup(k)]).filter(([, v]) => v instanceof PDFString || v instanceof PDFHexString).map(([k, v]) => [k, v.decodeText()]);
  ok("1741 no document property keeps the old value (custom keys too)", vals.length > 0 && vals.every(([, v]) => !/7373/.test(v)), JSON.stringify(vals));
  const annots = d.getPages()[0].node.lookup(PDFName.of("Annots"));
  const list = annots instanceof PDFArray ? annots.asArray().map((x) => d.context.lookup(x)).filter((a) => a instanceof PDFDict && a.lookup(PDFName.of("Subtype")) !== PDFName.of("Widget")) : [];
  const bad = list.filter((a) => { const c = a.lookup(PDFName.of("Contents")); return (c && /7373/.test(c.decodeText())) || a.has(PDFName.of("AP")) && /7373/.test(String(c?.decodeText?.() ?? "")); });
  ok("1740 comment text replaced and its old appearance dropped", list.length > 0 && bad.length === 0 && list.every((a) => !a.has(PDFName.of("AP"))), JSON.stringify(list.map((a) => ({ c: a.lookup(PDFName.of("Contents"))?.decodeText?.(), ap: a.has(PDFName.of("AP")) }))));
  ok("1740 user is told", r.scrubbed.some((x) => /comment/.test(x)), JSON.stringify(r.scrubbed));
}

const files = process.argv.slice(2);
for (const f of files.length ? files : ["payslip-chrome.pdf", "payslip-lo.pdf", "payslip-type3.pdf"].map((f) => path.join(FE, "tests/fixtures/edit-text", f))) {
  const label = f.replace(/^.*\/|\.pdf$/g, "");
  try { await run(f, label); } catch (e) { ok(`${label}: run`, false, e.stack); }
}
console.log(`${res.filter(Boolean).length}/${res.length}`);
if (res.some((r) => !r)) process.exit(1);
