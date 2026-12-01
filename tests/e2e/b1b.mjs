// BUG-1707 flatten path, 1709 HarfBuzz failure, 1706 Edit Text reset, 1705 download label.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
const rq = createRequire("/workspace/pw/x.js");
const { chromium } = rq("playwright");
const B = process.env.BASE || "http://127.0.0.1:3311", TOKEN = process.env.TOK, FX = "/workspace/pdfwork/fx", OUT = "/workspace/pdfwork/e2e/out-b1b";
const ONLY = (process.env.ONLY || "").split(",").filter(Boolean);
mkdirSync(OUT, { recursive: true });
const res = []; const ok = (n, c, d = "") => { res.push(!!c); console.log(`${c ? "PASS" : "FAIL"} ${n} ${d}`); };
const browser = await chromium.launch();
async function ctxPage(block) {
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 1100 } });
  await ctx.addInitScript((t) => { localStorage.setItem("rb_token", t); localStorage.setItem("rb_consent", JSON.stringify({ v: 1, necessary: true, analytics: false, at: Date.now() })); }, TOKEN);
  if (block) await ctx.route("**/hb/**", (r) => r.abort());
  return ctx.newPage();
}
const want = (k) => !ONLY.length || ONLY.includes(k);
async function open(p, file) {
  await p.goto(B + "/user/pdf-tools/pdf-editor", { waitUntil: "networkidle" });
  await p.locator("[data-tool] input[type=file]").first().setInputFiles(file);
  await p.getByTestId("edit-text-toggle").waitFor({ timeout: 20000 });
  await p.waitForTimeout(800);
  await p.getByTestId("edit-text-toggle").click();
  await p.locator("[data-edit-text-layer] button[data-orig]").first().waitFor({ timeout: 20000 });
}
async function retype(p, sel, text) {
  const box = p.locator(sel).first();
  await box.scrollIntoViewIfNeeded(); await box.click();
  const ta = p.getByTestId("edit-text-input"); await ta.waitFor(); await ta.fill(text);
  await p.mouse.click(5, 5);
}
const pg = (f, n) => execFileSync("pdftotext", ["-f", String(n), "-l", String(n), f, "-"]).toString();

if (want("1707")) try {
  const p = await ctxPage();
  await open(p, `${FX}/forms-src.pdf`);
  // page 3 boxes appear once the page is in view
  await p.locator('[data-page="3"]').first().scrollIntoViewIfNeeded();
  await p.locator('[data-edit-text-layer] button[data-orig="Odd Font Secret"]').first().waitFor({ timeout: 15000 });
  await retype(p, '[data-edit-text-layer] button[data-orig="Odd Font Secret"]', "Changed odd");
  await p.locator('[data-page="1"]').first().scrollIntoViewIfNeeded();
  await retype(p, '[data-edit-text-layer] button[data-orig="Private Form Secret"]', "Changed form");
  const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 90000 }), p.getByTestId("pdf-run").click()]);
  const out = `${OUT}/${dl.suggestedFilename()}`; await dl.saveAs(out);
  const note = await p.getByTestId("pdf-note").innerText({ timeout: 5000 }).catch(() => "");
  await p.screenshot({ path: `${OUT}/1707-done.png` });
  ok("1707 user is told page 3 was flattened", /Page 3 was turned into an image/.test(note), note.slice(0, 90));
  ok("1707 page 3: old text gone, new text searchable", !/Odd Font Secret/.test(pg(out, 3)) && /Changed odd/.test(pg(out, 3)), JSON.stringify(pg(out, 3).trim()));
  ok("1707 page 1: form text removed for real (not flattened)", !/Private Form Secret/.test(pg(out, 1)) && /Changed form/.test(pg(out, 1)) && /Keep me/.test(pg(out, 1)), JSON.stringify(pg(out, 1).trim()));
  ok("1707 page 2 untouched", /Shared Form Secret/.test(pg(out, 2)));
  const qdf = execFileSync("qpdf", ["--qdf", "--object-streams=disable", out, "-"], { maxBuffer: 1 << 27 }).toString("latin1");
  ok("1707 no old strings in the file bytes", !/Odd Font Secret|Private Form Secret/.test(qdf));
  execFileSync("pdftoppm", ["-r", "60", "-f", "3", "-l", "3", "-png", out, `${OUT}/flat`]);
  // 1705 label, 1706 reset on a new file
  const lbl = await p.getByTestId("pdf-download").innerText();
  ok("1705 button says it is another copy", /again/.test(lbl), lbl);
  await p.getByRole("button", { name: /Start over/ }).click();
  await p.locator("[data-tool] input[type=file]").first().setInputFiles(`${FX}/two.pdf`);
  await p.getByTestId("edit-text-toggle").waitFor({ timeout: 20000 });
  ok("1706 Edit Text is off for a new file", (await p.getByTestId("edit-text-toggle").getAttribute("aria-pressed")) === "false");
  await p.context().close();
} catch (e) { ok("1707 run", false, String(e).split("\n")[0]); }

if (want("1709")) try {
  const p = await ctxPage(true);
  await open(p, `${FX}/../resume-builder-frontend/tests/fixtures/edit-text/payslip-chrome.pdf`);
  const all = await p.locator("[data-edit-text-layer] button[data-orig]").evaluateAll((els) => els.map((e) => e.getAttribute("data-orig")));
  const ui = all.findIndex((t) => /[\u0600-\u06FF]/.test(t || ""));
  await p.locator("[data-edit-text-layer] button[data-orig]").nth(ui).click();
  await p.getByTestId("edit-text-input").fill("ملازم کا نام: ٹیسٹ");
  await p.mouse.click(5, 5);
  let dls = 0; p.on("download", () => dls++);
  let uses = 0; p.on("request", (r) => { if (r.method() === "POST" && /\/pdf-tools\/usage$/.test(r.url())) uses++; });
  await p.getByTestId("pdf-run").click();
  const err = await p.getByText(/text shaper did not load/).first().innerText({ timeout: 30000 }).catch(() => "");
  ok("1709 HarfBuzz blocked: clear error, nothing saved", /text shaper/.test(err) && dls === 0, err.slice(0, 80));
  ok("R22 refused Urdu save does not count an hourly task (no POST /pdf-tools/usage)", uses === 0, `usage posts=${uses}`);
  await p.context().close();
} catch (e) { ok("1709 run", false, String(e).split("\n")[0]); }

await browser.close();
console.log(`${res.filter(Boolean).length}/${res.length}`);
