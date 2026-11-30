// prebuild: writes public/version.json (QA SHA gate) = the frontend git SHA + build time. No secrets.
// In Docker the build context has no .git, so the SHA comes from the GIT_SHA build arg.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
let sha = process.env.GIT_SHA || "";
if (!/^[0-9a-f]{7,40}$/.test(sha)) {
  try { sha = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { sha = "unknown"; }
}
writeFileSync("public/version.json", JSON.stringify({ sha, builtAt: new Date().toISOString() }) + "\n");
console.log(`public/version.json: ${sha.slice(0, 12)}`);
