import assert from "node:assert/strict";
import test from "node:test";
import { limitHitFrom, precheck, type PdfLimits } from "./pdf/limits";
import { ApiError } from "./api";

const tool = { live: true, enabled: true, multi: true, maxMb: 10, maxFiles: 5, perHour: 0, usedThisHour: 0, pro: { maxMb: 100, maxFiles: 20, perHour: 200 } };
const guest = (daily: PdfLimits["daily"]): PdfLimits => ({ plan: "guest", daily, tools: { merge: tool }, fetchedAt: Date.now() });
const MB = 1024 * 1024;

test("guest: within limits passes", () => {
  assert.equal(precheck(guest({ limit: 3, used: 1 }), "merge", [{ size: 2 * MB }, { size: MB }]), null);
});

test("guest: too many files / too big a file ask for a free account (signup), not Pro", () => {
  const files = precheck(guest({ limit: 3, used: 0 }), "merge", Array.from({ length: 6 }, () => ({ size: 1 })));
  assert.equal(files?.reason, "files");
  assert.equal(files?.signup, true);
  assert.equal(files?.upgrade, false);
  const big = precheck(guest({ limit: 3, used: 0 }), "merge", [{ size: 11 * MB }]);
  assert.equal(big?.reason, "file_size");
  assert.equal(big?.signup, true);
});

test("guest: daily limit reached -> friendly sign-up prompt with the wait", () => {
  const hit = precheck({ ...guest({ limit: 3, used: 3, resetInSec: 7200 }) }, "merge", [{ size: 1 }]);
  assert.equal(hit?.reason, "daily");
  assert.equal(hit?.signup, true);
  assert.match(hit?.message ?? "", /Create a free account/);
  assert.ok((hit?.retryAfter ?? 0) > 7000);
});

test("free account: daily cap offers Pro, not sign-up", () => {
  const hit = precheck({ plan: "free", daily: { limit: 20, used: 20 }, tools: { merge: tool }, fetchedAt: Date.now() }, "merge", [{ size: 1 }]);
  assert.equal(hit?.reason, "daily");
  assert.equal(hit?.upgrade, true);
  assert.equal(hit?.signup, false);
});

test("server answer PDF_LIMIT/daily with signup maps to the same hit", () => {
  const hit = limitHitFrom(new ApiError("limit", 429, { code: "PDF_LIMIT", reason: "daily", plan: "guest", signup: true, limit: 3, retryAfter: 60 }));
  assert.equal(hit?.reason, "daily");
  assert.equal(hit?.signup, true);
  assert.equal(hit?.plan, "guest");
});

test("Pro/admin without a daily object are never blocked by it", () => {
  assert.equal(precheck({ plan: "pro", tools: { merge: tool } }, "merge", [{ size: 1 }]), null);
});
