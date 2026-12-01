// R20 (QA run22): 1770 admin Sign blocked when off, 1771 hero count, 1772 static switch name, 1754 state stays after save.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const rq = createRequire("/workspace/pw/x.js"); const { chromium } = rq("playwright");
const B = process.env.BASE || "http://127.0.0.1:3311", API = process.env.API || "http://127.0.0.1:4711", T = process.env.ATOK;
const res = []; const ok = (n, c, d = "") => { res.push(!!c); console.log(`${c ? "PASS" : "FAIL"} ${n} ${c ? "" : d}`); };
const H = { authorization: "Bearer " + T, "content-type": "application/json" };
const get = async () => (await (await fetch(API + "/admin/settings/pdf-tools", { headers: H })).json()).settings;
const put = async (tools) => fetch(API + "/admin/settings/pdf-tools", { method: "PUT", headers: H, body: JSON.stringify({ tools }) });
const orig = await get();
const b = await chromium.launch(); const c = await b.newContext();
await c.addInitScript((t) => { localStorage.setItem("rb_token", t); localStorage.setItem("rb_consent", JSON.stringify({ v: 1, necessary: true, analytics: false, at: Date.now() })); }, T);
const p = await c.newPage();
try {
  // switch Sign + Rotate off
  await put({ ...orig.tools, sign: { ...orig.tools.sign, enabled: false }, rotate: { ...orig.tools.rotate, enabled: false } });
  const fd = new FormData(); fd.append("file", new Blob([readFileSync("/workspace/pdfwork/fx/resume-A4.pdf")], { type: "application/pdf" }), "a.pdf");
  const r = await fetch(API + "/pdf-tools/sign/digital", { method: "POST", headers: { authorization: H.authorization }, body: fd });
  const j = await r.json().catch(() => ({}));
  ok("1770 admin digital sign refused when Sign is off (403 PDF_TOOL_UNAVAILABLE)", r.status === 403 && j.code === "PDF_TOOL_UNAVAILABLE", `${r.status} ${JSON.stringify(j)}`);
  await p.goto(B + "/tools", { waitUntil: "networkidle" });
  await p.waitForTimeout(800);
  const hero = await p.locator("main").first().innerText();
  const m = hero.match(/(All \d+ tools are live\.|\d+ of \d+ tools are live right now\.)/);
  ok("1771 hero counts only tools that are on", m && /^\d+ of \d+/.test(m[0]) && +m[0].split(" ")[2] - +m[0].split(" ")[0] === 2, m?.[0]);
  await put(orig.tools);
  await p.goto(B + "/tools", { waitUntil: "networkidle" }); await p.waitForTimeout(800);
  ok("1771 hero says All N when every tool is on", /All \d+ tools are live\./.test(await p.locator("main").first().innerText()));
  // 1772 + 1754 in admin
  await p.goto(B + "/"); await p.evaluate(async () => { await fetch("/rb-api/auth/admin/session", { method: "POST", headers: { authorization: "Bearer " + localStorage.getItem("rb_token") }, credentials: "include" }); });
  await p.goto(B + "/admin/settings", { waitUntil: "networkidle" });
  const sw = p.getByRole("switch", { name: "Rotate PDF", exact: true });
  const save = () => Promise.all([p.waitForResponse((r) => r.url().includes("/settings/pdf-tools") && r.request().method() === "PUT"), p.getByRole("button", { name: "Save PDF limits" }).click()]);
  await sw.click(); await save();
  ok("1772 switch keeps the static name 'Rotate PDF' when off, aria-checked=false", (await sw.count()) === 1 && (await sw.getAttribute("aria-checked")) === "false");
  await sw.click(); await save();
  const seen = []; for (let i = 0; i < 10; i++) { seen.push(await sw.getAttribute("aria-checked")); await p.waitForTimeout(300); }
  ok("1754 after one Save ON the switch stays ON for 3 s, name unchanged", seen.every((x) => x === "true"), seen.join(","));
} finally { await put(orig.tools); await b.close(); }
console.log(`${res.filter(Boolean).length}/${res.length}`);
