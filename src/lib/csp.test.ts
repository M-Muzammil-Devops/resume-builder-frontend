import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { NEXT_BUILTIN_STYLE_HASHES, buildCsp, createNonce, printAllowsHttp } from "./csp";

test("BUG-916 production CSP uses a nonce and no unsafe-inline/unsafe-eval for scripts", () => {
  const nonce = createNonce();
  const csp = buildCsp(nonce);
  const script = csp.split(";").map((d) => d.trim()).find((d) => d.startsWith("script-src")) || "";
  assert.match(script, new RegExp(`'nonce-${nonce.replace(/[+/=]/g, (c) => `\\${c}`)}'`));
  assert.match(script, /'strict-dynamic'/);
  assert.equal(script.includes("unsafe-inline"), false);
  assert.equal(script.includes("unsafe-eval"), false);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /frame-ancestors 'none'/);
});

test("BUG-916 dev CSP only adds unsafe-eval", () => {
  const script = buildCsp("abc", { dev: true }).split(";").find((d) => d.includes("script-src")) || "";
  assert.match(script, /'unsafe-eval'/);
  assert.equal(script.includes("unsafe-inline"), false);
});

test("BUG-1404 production style elements need the nonce or a Next built-in hash; no unsafe-inline", () => {
  const csp = buildCsp("n0nce");
  const parts = csp.split(";").map((d) => d.trim());
  for (const name of ["style-src", "style-src-elem"]) {
    const d = parts.find((x) => x.split(" ")[0] === name) || "";
    assert.match(d, /'nonce-n0nce'/, name);
    assert.equal(d.includes("unsafe-inline"), false, name);
    for (const h of NEXT_BUILTIN_STYLE_HASHES) assert.ok(d.includes(`'${h}'`), name);
  }
  assert.equal(parts.find((d) => d.startsWith("style-src-attr")), "style-src-attr 'unsafe-inline'");
  assert.ok(parts.includes("worker-src 'self'"));
  assert.ok(parts.includes("media-src 'self' blob:"));
  assert.ok(parts.includes("manifest-src 'self'"));
  assert.ok(parts.includes("upgrade-insecure-requests"));
  assert.equal(buildCsp("n", { dev: true }).includes("upgrade-insecure-requests"), false);
});

test("BUG-1404 hashes match the inline styles shipped in node_modules/next", () => {
  const cwd = process.cwd();
  const root = fs.existsSync(path.join(cwd, "node_modules/next")) && fs.existsSync(path.join(cwd, "src/lib/csp.ts")) ? cwd : path.resolve(cwd, "../resume-builder-frontend");
  const nextDir = path.join(root, "node_modules/next/dist/client/components");
  const load = createRequire(path.join(root, "package.json"));
  const theme = load(path.join(nextDir, "builtin/error-styles.js")).errorThemeCss as string;
  const fallbackSrc = fs.readFileSync(path.join(nextDir, "http-access-fallback/error-fallback.js"), "utf8");
  const m = /__html: `([^`]+)`/.exec(fallbackSrc);
  assert.ok(m, "error-fallback inline style not found");
  const sha = (text: string) => "sha256-" + createHash("sha256").update(text).digest("base64");
  assert.deepEqual([sha(theme), sha(m![1])].sort(), [...NEXT_BUILTIN_STYLE_HASHES].sort());
});

test("BUG-916 nonce is random per request", () => {
  const a = createNonce();
  const b = createNonce();
  assert.notEqual(a, b);
  assert.ok(Buffer.from(a, "base64").length >= 16);
});

test("GA4 hosts are allowed only when a GA4 id is configured", () => {
  const without = buildCsp("n");
  assert.equal(without.includes("googletagmanager"), false);
  assert.equal(without.includes("google-analytics"), false);
  assert.equal(buildCsp("n", { gaId: "not-an-id" }).includes("googletagmanager"), false);
  const withGa = buildCsp("n", { gaId: "G-ABC123XYZ" });
  const dir = (name: string) => withGa.split(";").map((d) => d.trim()).find((d) => d.startsWith(`${name} `)) || "";
  assert.match(dir("script-src"), /https:\/\/www\.googletagmanager\.com/);
  assert.match(dir("connect-src"), /google-analytics\.com/);
  assert.match(dir("img-src"), /google-analytics\.com/);
});

test("Turnstile host is allowed only when a site key is configured, and nonce + strict-dynamic stay", () => {
  const dir = (csp: string, name: string) => csp.split(";").map((d) => d.trim()).find((d) => d.startsWith(`${name} `)) || "";
  const without = buildCsp("n");
  assert.equal(without.includes("challenges.cloudflare.com"), false);
  assert.equal(buildCsp("n", { turnstileSiteKey: "bad key!" }).includes("challenges.cloudflare.com"), false);
  const withTs = buildCsp("n", { turnstileSiteKey: "0x4AAAAAAAabcdefGH" });
  assert.match(dir(withTs, "script-src"), /'nonce-n' 'strict-dynamic' https:\/\/challenges\.cloudflare\.com/);
  assert.equal(dir(withTs, "script-src").includes("unsafe-inline"), false);
  assert.equal(dir(withTs, "frame-src"), "frame-src 'self' https://challenges.cloudflare.com", "keeps the default-src 'self' fallback it replaces");
  // nothing else changes
  assert.equal(dir(withTs, "connect-src"), dir(without, "connect-src"));
  assert.equal(dir(withTs, "default-src"), "default-src 'self'");
  assert.equal(dir(withTs, "frame-ancestors"), "frame-ancestors 'none'");
});

test("slim backend: upgrade-insecure-requests is dropped only for /print/<id> when PRINT_ALLOW_HTTP_ORIGIN=1", () => {
  assert.equal(printAllowsHttp("/print/abc123", undefined), false);
  assert.equal(printAllowsHttp("/print/abc123", ""), false);
  assert.equal(printAllowsHttp("/print/abc123", "0"), false);
  assert.equal(printAllowsHttp("/print/abc123", "1"), true);
  assert.equal(printAllowsHttp("/dashboard", "1"), false);
  assert.equal(printAllowsHttp("/print/a/b", "1"), false);
  assert.equal(printAllowsHttp("/printer/abc", "1"), false);
  // Default CSP is byte-for-byte what it was; only the one directive differs when allowed.
  assert.equal(buildCsp("n", { allowHttpSubresources: false }), buildCsp("n"));
  const open = buildCsp("n", { allowHttpSubresources: true });
  assert.equal(open.includes("upgrade-insecure-requests"), false);
  assert.equal(open, buildCsp("n").replace("; upgrade-insecure-requests", ""));
});
