// R24b: ?qa_noshaper=1 makes the Urdu save refuse (no download, no POST /pdf-tools/usage); ?qa_noshaper=0 clears it.
// SKIPPED since R25 (BUG-1794): the ?qa_noshaper hook was removed from the app. Kept for reference only.
if (!process.env.RB_QA_HOOK_BUILD) { console.log("SKIP r24b: the qa_noshaper hook is not in this build (removed in R25, BUG-1794)"); process.exit(0); }
import { createRequire } from "node:module";
const rq = createRequire("/workspace/pw/x.js"); const { chromium } = rq("playwright");
const B = process.env.BASE || "http://127.0.0.1:3311", FX = "/workspace/pdfwork/resume-builder-frontend/tests/fixtures/edit-text/payslip-chrome.pdf";
const res = []; const ok = (n, c, d = "") => { res.push(!!c); console.log(`${c ? "PASS" : "FAIL"} ${n} ${c ? "" : d}`); };
const b = await chromium.launch(); const ctx = await b.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 1100 } });
await ctx.addInitScript((t) => { localStorage.setItem("rb_token", t); localStorage.setItem("rb_consent", JSON.stringify({ v: 1, necessary: true, analytics: false, at: Date.now() })); }, process.env.TOK);
const p = await ctx.newPage();
let dls = 0, uses = 0, qaToServer = 0;
p.on("download", () => dls++);
p.on("request", (r) => { if (r.method() === "POST" && /\/pdf-tools\/usage$/.test(r.url())) uses++; if (/rb-api/.test(r.url()) && /qa_noshaper/.test(r.url() + (r.postData() || ""))) qaToServer++; });
async function urduSave(url) {
  await p.goto(url, { waitUntil: "networkidle" });
  await p.locator("[data-tool] input[type=file]").first().setInputFiles(FX);
  await p.getByTestId("edit-text-toggle").waitFor({ timeout: 20000 }); await p.waitForTimeout(800);
  await p.getByTestId("edit-text-toggle").click();
  await p.locator("[data-edit-text-layer] button[data-orig]").first().waitFor({ timeout: 20000 });
  const all = await p.locator("[data-edit-text-layer] button[data-orig]").evaluateAll((els) => els.map((e) => e.getAttribute("data-orig")));
  await p.locator("[data-edit-text-layer] button[data-orig]").nth(all.findIndex((t) => /[\u0600-\u06FF]/.test(t || ""))).click();
  await p.getByTestId("edit-text-input").fill("ملازم کا نام: ٹیسٹ"); await p.mouse.click(5, 5);
  await p.getByTestId("pdf-run").click();
}
await urduSave(B + "/user/pdf-tools/pdf-editor?qa_noshaper=1");
const err = await p.getByText(/text shaper did not load/).first().innerText({ timeout: 30000 }).catch(() => "");
ok("qa_noshaper=1: Urdu save refused with the shaper message, no download, no task", /text shaper/.test(err) && dls === 0 && uses === 0, `err=${err.slice(0, 40)} dl=${dls} usage=${uses}`);
await p.goto(B + "/tools", { waitUntil: "networkidle" });
ok("flag kept in sessionStorage after navigating away", (await p.evaluate(() => sessionStorage.getItem("rb_qa_noshaper"))) === "1");
await p.goto(B + "/user/pdf-tools/pdf-editor?qa_noshaper=0", { waitUntil: "networkidle" });
ok("qa_noshaper=0 clears it", (await p.evaluate(() => sessionStorage.getItem("rb_qa_noshaper"))) === null);
dls = 0; uses = 0;
await urduSave(B + "/user/pdf-tools/pdf-editor");
await p.waitForEvent("download", { timeout: 60000 }).catch(() => null);
ok("after clearing: Urdu save works (download, one task counted)", dls === 1 && uses === 1, `dl=${dls} usage=${uses}`);
ok("the flag is never sent to the server", qaToServer === 0, `requests=${qaToServer}`);
console.log(`${res.filter(Boolean).length}/${res.length}`);
await b.close();
