import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { proxy } from "./proxy";

const upgrades = (path: string) => (proxy(new NextRequest("http://x.test" + path)).headers.get("content-security-policy") || "").includes("upgrade-insecure-requests");

test("slim backend: proxy keeps upgrade-insecure-requests everywhere unless PRINT_ALLOW_HTTP_ORIGIN=1 on /print/*", () => {
  const keep = process.env.PRINT_ALLOW_HTTP_ORIGIN;
  try {
    delete process.env.PRINT_ALLOW_HTTP_ORIGIN;
    assert.equal(upgrades("/print/abc"), true);
    assert.equal(upgrades("/"), true);
    process.env.PRINT_ALLOW_HTTP_ORIGIN = "1";
    assert.equal(upgrades("/print/abc"), false);
    assert.equal(upgrades("/"), true);
    assert.equal(upgrades("/print/a/b"), true);
  } finally {
    if (keep === undefined) delete process.env.PRINT_ALLOW_HTTP_ORIGIN;
    else process.env.PRINT_ALLOW_HTTP_ORIGIN = keep;
  }
});
