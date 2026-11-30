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
