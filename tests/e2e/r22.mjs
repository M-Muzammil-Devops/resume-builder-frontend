// R22: 1760 below-watermark warning on ReportLab full-page fill, 1762 PPTX paint-out keeps shapes + bold.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
const rq = createRequire("/workspace/pw/x.js"); const { chromium } = rq("playwright");
const BASE = process.env.BASE || "http://127.0.0.1:3311", FX = "/workspace/pdfwork/fx", OUT = "/workspace/pdfwork/e2e/out-r22";
mkdirSync(OUT, { recursive: true });
const res = []; const ok = (n, c, d = "") => { res.push(!!c); console.log(`${c ? "PASS" : "FAIL"} ${n} ${c ? "" : d}`); };
const b = await chromium.launch(); const ctx = await b.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 1100 } });
await ctx.addInitScript((t) => { localStorage.setItem("rb_token", t); localStorage.setItem("rb_consent", JSON.stringify({ v: 1, necessary: true, analytics: false, at: Date.now() })); }, process.env.TOK);
await ctx.addInitScript(() => { window.__rbBoldDebug = null; });
const page = await ctx.newPage();
const open = async (slug) => { await page.goto(`${BASE}/user/pdf-tools/${slug}`, { waitUntil: "networkidle" }); await page.waitForSelector(`[data-tool="${slug}"]`); };
const upload = (f) => page.locator("[data-tool] input[type=file]").first().setInputFiles(`${FX}/${f}`);
const pptx = async (f, name) => {
  await open("pdf-to-powerpoint"); await upload(f);
  await page.waitForFunction(() => { const x = document.querySelector('[data-testid="pdf-run"]'); return x && !x.disabled; }, null, { timeout: 20000 });
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 90000 }), page.getByTestId("pdf-run").click()]);
  const p = `${OUT}/${name}.pptx`; await dl.saveAs(p);
  execFileSync("rm", ["-rf", `${OUT}/${name}`]); execFileSync("unzip", ["-o", "-q", p, "-d", `${OUT}/${name}`]);
  const xml = execFileSync("bash", ["-c", `cat ${OUT}/${name}/ppt/slides/slide1.xml`]).toString();
  return [...xml.matchAll(/<p:sp>.*?<\/p:sp>/gs)].map((m) => [...m[0].matchAll(/<a:t>([^<]*)/g)].map((x) => x[1]).join("")).filter(Boolean);
};
const below = () => page.getByRole("radio", { name: "Below the content" }).or(page.getByRole("button", { name: "Below the content" })).first().click();
try {
  for (const [f, want] of [["QA-opaque.pdf", true], ["chrome-bg.pdf", true], ["two.pdf", false]]) {
    await open("watermark"); await upload(f); await below(); await page.waitForTimeout(2000);
    const n = await page.getByTestId("wm-below-hidden").count();
    ok(`1760 below warning ${want ? "shown" : "not shown"} for ${f}`, (n > 0) === want, `count=${n}`);
  }
  await open("pdf-to-powerpoint"); await upload("resume-A4.pdf");
  await page.waitForFunction(() => { const x = document.querySelector('[data-testid="pdf-run"]'); return x && !x.disabled; }, null, { timeout: 20000 });
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 90000 }), page.getByTestId("pdf-run").click()]);
  const p = `${OUT}/r22.pptx`; await dl.saveAs(p);
  execFileSync("rm", ["-rf", `${OUT}/x`]); execFileSync("unzip", ["-o", "-q", p, "-d", `${OUT}/x`]);
  const xml = execFileSync("bash", ["-c", `cat ${OUT}/x/ppt/slides/slide1.xml`]).toString();
  const bold = [...xml.matchAll(/<a:rPr[^>]*\bb="1"[^>]*>(?:(?!<\/a:r>).)*?<a:t>([^<]*)/gs)].map((m) => m[1]);
  const all = [...xml.matchAll(/<a:t>([^<]*)/g)].length;
  ok("1762 bold kept on Type3 text (some runs bold, not all)", bold.length > 0 && bold.length < all, `bold=${bold.length}/${all} ${JSON.stringify(bold.slice(0, 8))}`);
  console.log("  bold debug:", JSON.stringify(await page.evaluate(() => window.__rbBoldDebug)));
  // BUG-1790: Urdu punctuation is never a lone symbol
  const u = await pptx("QA-chrome.pdf", "chrome");
  ok("1790 QA-chrome: 'ملازم کا نام: ٹیسٹ' is one text box", u.some((t) => /ملازم کا نام\s*:\s*ٹیسٹ/.test(t)), JSON.stringify(u.filter((t) => /[\u0600-\u06ff]/.test(t))));
  const cx = execFileSync("bash", ["-c", `cat ${OUT}/chrome/ppt/slides/slide1.xml`]).toString();
  const boldUrdu = [...cx.matchAll(/<a:r>(.*?)<\/a:r>/gs)].filter((m) => /\bb="1"/.test(m[1]) && /[\u0600-\u06ff]/.test(m[1])).length;
  ok("1791 Urdu runs are not made bold", boldUrdu === 0, `bold Urdu runs=${boldUrdu}`);
  const l = await pptx("payslip-lo.pdf", "payslip");
  const ur = l.filter((t) => /[\u0600-\u06ff]/.test(t));
  ok("1790 payslip-lo: the ':' stays in the Urdu text", ur.some((t) => /:/.test(t)), JSON.stringify(ur));
} catch (e) { ok("r22", false, String(e).split("\n")[0]); }
console.log(`${res.filter(Boolean).length}/${res.length}`);
await b.close();
