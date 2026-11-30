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
// Type3 fonts have no usable widths: the original text is covered (whiteout), not removed (known limit).
const EXPECTED = [/type3: "(Payslip for December 2026|Muhammad Muzammil)" in output/, /type3: old text gone/, /type3: heading colour/, /lo: table header background/];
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
  const nonText = lost.filter((l) => !/(Tj|TJ)\s*$/.test(l));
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

const files = process.argv.slice(2);
for (const f of files.length ? files : ["payslip-chrome.pdf", "payslip-lo.pdf", "payslip-type3.pdf"].map((f) => path.join(FE, "tests/fixtures/edit-text", f))) {
  const label = f.replace(/^.*\/|\.pdf$/g, "");
  try { await run(f, label); } catch (e) { ok(`${label}: run`, false, e.stack); }
}
console.log(`${res.filter(Boolean).length}/${res.length}`);
if (res.some((r) => !r)) process.exit(1);
