// R19 run21 items: 1761 two-word spaced headings (Word + PPTX), 1744 Word note for unreadable Urdu lines, 1763 unlock button contrast.
import { createRequire } from "node:module";
import { mkdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const rq = createRequire("/workspace/pw/x.js");
const { chromium } = rq("playwright");
const BASE = process.env.BASE || "http://127.0.0.1:3311", TOKEN = process.env.TOK, FX = "/workspace/pdfwork/fx", OUT = "/workspace/pdfwork/e2e/out-r19c";
mkdirSync(OUT, { recursive: true });
const res = []; const ok = (n, c, d = "") => { res.push(!!c); console.log(`${c ? "PASS" : "FAIL"} ${n} ${c ? "" : d}`); };
const browser = await chromium.launch();
const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 1100 } });
await ctx.addInitScript((t) => { localStorage.setItem("rb_token", t); localStorage.setItem("rb_consent", JSON.stringify({ v: 1, necessary: true, analytics: false, at: Date.now() })); }, TOKEN);
const page = await ctx.newPage();
const open = async (slug) => { await page.goto(`${BASE}/user/pdf-tools/${slug}`, { waitUntil: "networkidle" }); await page.waitForSelector(`[data-tool="${slug}"]`); };
const upload = (f) => page.locator("[data-tool] input[type=file]").first().setInputFiles(`${FX}/${f}`);
const runGet = async (name) => {
  await page.waitForFunction(() => { const b = document.querySelector('[data-testid="pdf-run"]'); return b && !b.disabled; }, null, { timeout: 20000 });
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 90000 }), page.getByTestId("pdf-run").click()]);
  const p = `${OUT}/${name}-${dl.suggestedFilename()}`; await dl.saveAs(p); await page.getByTestId("pdf-done").waitFor(); return p;
};
const xmlText = (p, glob) => { execFileSync("rm", ["-rf", `${OUT}/x`]); execFileSync("unzip", ["-o", "-q", p, "-d", `${OUT}/x`]);
  return execFileSync("bash", ["-c", `cat ${OUT}/x/${glob}`]).toString(); };
async function step(k, fn) { try { await fn(); } catch (e) { ok(k, false, String(e).split("\n")[0]); await page.screenshot({ path: `${OUT}/FAIL-${k}.png` }); } }
const words = (x) => [...x.matchAll(/<[wa]:t[^>]*>(.*?)<\/[wa]:t>/gs)].map((m) => m[1]).join("|");

if (process.env.ONLY !== "1763") await step("1761w", async () => {
  await open("pdf-to-word"); await upload(process.env.F1761 || "QA-1761-spaced.pdf");
  const t = words(xmlText(await runGet("w"), "word/document.xml")).replace(/\|/g, "");
  ok("1761 Word: KEY ACHIEVEMENTS / WORK EXPERIENCE keep the space, SUMMARY joined", /KEY\s+ACHIEVEMENTS/.test(t) && (process.env.F1761 ? /EXPERIENCE/.test(t) : /WORK\s+EXPERIENCE/.test(t)) && /SUMMARY/.test(t) && !/KEYACH|K E Y/.test(t), t.slice(0, 200));
});
if (process.env.ONLY !== "1763") await step("1761p", async () => {
  await open("pdf-to-powerpoint"); await upload(process.env.F1761 || "QA-1761-spaced.pdf");
  const edit = page.getByRole("radio", { name: /editable/i }); if (await edit.count()) await edit.first().check();
  const t = words(xmlText(await runGet("p"), "ppt/slides/slide1.xml")).replace(/\|/g, "");
  ok("1761 PPTX: KEY ACHIEVEMENTS keeps the space", /KEY\s+ACHIEVEMENTS/.test(t) && (process.env.F1761 ? /EXPERIENCE/.test(t) : /WORK\s+EXPERIENCE/.test(t)) && !/KEYACH/.test(t), t.slice(0, 200));
});
if (process.env.ONLY !== "1763") await step("1744w", async () => {
  await open("pdf-to-word"); await upload("QA-urdu-lines.pdf");
  await runGet("u");
  const note = (await page.getByTestId("pdf-done").innerText()).replace(/\s+/g, " ");
  ok("1744 Word shows the unreadable-lines note", /could not be read from this PDF/.test(note), note.slice(0, 200));
  await open("pdf-to-word"); await upload("resume-A4.pdf"); await runGet("r");
  const n2 = await page.getByTestId("pdf-done").innerText();
  ok("1744 Word: no note on a normal PDF", !/could not be read/.test(n2), n2.slice(0, 120));
});
await step("1763", async () => {
  await open("rotate"); await upload("locked.pdf");
  const btn = page.getByRole("button", { name: /Unlock and continue/ }); await btn.waitFor();
  const L = (c) => { const v = c.match(/[\d.]+/g).slice(0, 3).map((x) => +x / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const ratio = async () => { const s = await btn.evaluate((b) => { const c = getComputedStyle(b); return [c.color, c.backgroundColor, c.opacity]; }); const a = L(s[0]), b = L(s[1]); return [(Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), s]; };
  const [d, ds] = await ratio();
  ok("1763 disabled button >= 4.5:1, full opacity", await btn.isDisabled() && d >= 4.5 && ds[2] === "1", `${d.toFixed(2)} ${ds}`);
  await page.getByTestId("pdf-unlock-pw").fill("open123");
  const [e, es] = await ratio();
  ok("1763 enabled button >= 4.5:1", !(await btn.isDisabled()) && e >= 4.5, `${e.toFixed(2)} ${es}`);
});
console.log(`${res.filter(Boolean).length}/${res.length}`);
await browser.close();
