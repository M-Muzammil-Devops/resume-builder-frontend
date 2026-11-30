// Copies the pdf.js worker into public/pdfjs (versioned name) for the PDF tools. Runs before dev/build.
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = path.join(root, "node_modules", "pdfjs-dist");
const { version } = JSON.parse(readFileSync(path.join(pkg, "package.json"), "utf8"));
const outDir = path.join(root, "public", "pdfjs");
mkdirSync(outDir, { recursive: true });
const target = `pdf.worker.${version}.min.mjs`;
for (const f of readdirSync(outDir)) if (f !== target) rmSync(path.join(outDir, f));
copyFileSync(path.join(pkg, "build", "pdf.worker.min.mjs"), path.join(outDir, target));
console.log(`pdf.js worker -> public/pdfjs/${target}`);

// HarfBuzz (Edit PDF text shaping, BUG-1601): served as-is from public/hb/<version>/ and imported by the
// editor worker only when a save draws text. Not bundled: its Node branch imports "module".
const hbPkg = path.join(root, "node_modules", "harfbuzzjs");
const hbVer = JSON.parse(readFileSync(path.join(hbPkg, "package.json"), "utf8")).version;
const hbOut = path.join(root, "public", "hb");
rmSync(hbOut, { recursive: true, force: true });
mkdirSync(path.join(hbOut, hbVer), { recursive: true });
for (const f of ["index.mjs", "harfbuzz.js", "harfbuzz.wasm"]) copyFileSync(path.join(hbPkg, "dist", f), path.join(hbOut, hbVer, f));
console.log(`harfbuzz -> public/hb/${hbVer}/`);
