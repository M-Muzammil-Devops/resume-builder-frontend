// Forms auto-detect (BUG-1683 / 1723 / 1742 / 1743) on QA's fixtures. Run: node scripts/test-detect-fields.mjs
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const FE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LEG = FE + "/node_modules/pdfjs-dist/legacy/build/pdf.mjs";
globalThis.pdfjsWorker = await import(FE + "/node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs");
const jiti = createJiti(import.meta.url, { alias: { "@": FE + "/src", "pdfjs-dist": LEG } });
globalThis.fetch = async (u) => { const b = readFileSync(FE + "/public" + new URL(String(u), "http://x").pathname); return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; };
const pj = await jiti.import(FE + "/src/lib/pdf/pdfjs.ts");
const d = await jiti.import(FE + "/src/lib/pdf/edit/detectFields.ts");
let pass = 0, fail = 0;
const ok = (name, cond, info = "") => { cond ? pass++ : fail++; console.log(`${cond ? "PASS" : "FAIL"} ${name}${cond ? "" : "  " + info}`); };
const detect = async (f) => {
  const doc = await pj.openForRender(new Uint8Array(readFileSync(path.join(FE, "tests/fixtures/forms", f))));
  return d.detectFields(doc, async (n) => (await doc.getPage(n)).getViewport({ scale: 1 }).width);
};
const show = (fl) => JSON.stringify(fl.map((x) => `${x.ftype}:${x.name}@${Math.round(x.x)},${Math.round(x.y)} ${Math.round(x.w)}x${Math.round(x.h)}`));

const flat = await detect("qa-flatform.pdf");
ok("1723 flat form: full name, email, phone, checkbox, comments box", flat.length === 5 && ["full_name", "email", "phone", "i_agree_to_the_terms", "comments"].every((n) => flat.some((f) => f.name === n)), show(flat));
ok("1723 email sits on its drawn line", flat.some((f) => f.name === "email" && Math.round(f.x) === 150 && Math.round(f.w) === 300), show(flat));

const res = await detect("resume-a4.pdf");
ok("1742a resume export: contact icons are not checkboxes", res.length === 0, show(res));

const cf = await detect("qa-chrome-form.pdf");
ok("1742b no field over / above a bordered table", !cf.some((f) => f.y > 195 && f.y < 320), show(cf));
ok("1742c the pale rule after a heading is not a field", !cf.some((f) => f.y > 320), show(cf));
ok("1723 English line and checkbox still found", cf.some((f) => f.name === "full_name") && cf.some((f) => f.name === "qa_subscribe"), show(cf));
const ur = cf.filter((f) => f.ftype === "text" && f.x > 300);
ok("1743 both Urdu label lines get a field (line left of the label)", ur.length === 2 && ur.every((f) => Math.round(f.w) === 187), show(cf));
ok("1743 Urdu checkbox (label on its left) found", cf.some((f) => f.ftype === "checkbox" && f.x > 500), show(cf));
console.log(`${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
