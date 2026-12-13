#!/usr/bin/env node
/**
 * SEO generator for the static resume template pages (public/templates/library/<dept>/<field>/<level>.html)
 * and the sitemap lastmod data. Idempotent: run it again after adding or editing templates.
 *
 *   node scripts/seo-generate.mjs          # rewrite the pages + src/lib/seoLastmod.generated.json
 *   node scripts/seo-generate.mjs --check  # report only (exit 1 when a page would change)
 *
 * Per template page it sets: <title>, meta description, self canonical, Open Graph / Twitter tags,
 * Organization + WebSite + BreadcrumbList JSON-LD, a visually hidden <h1> ("<Job title> Resume Template"), and turns the
 * editable "[Full Name]" <h1> into a <p> with the same class (no visual change).
 * lastmod = the date of the last git commit that touched the page (so it only moves when the page really changes;
 * commit the page changes first, then re-run this script to refresh the dates). The Docker build has no .git,
 * which is why the dates are generated here and committed in src/lib/seoLastmod.generated.json.
 */
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const LIB = join(ROOT, "public/templates/library");
const SITE = (process.env.SEO_SITE_URL || "https://cvotter.com").replace(/\/$/, "");
const CHECK = process.argv.includes("--check");
const ASSET_V = "202612102";
const LEVELS = { junior: "Junior", mid: "Mid-Level", senior: "Senior", "team-lead": "Team Lead", manager: "Manager", director: "Director", vp: "VP", "c-level": "C-Level" };

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const jsonLd = (o) => JSON.stringify(o).replace(/</g, "\\u003c");

function gitDate(paths) {
  try {
    const out = execFileSync("git", ["log", "-1", "--format=%cI", "--", ...paths], { cwd: ROOT, encoding: "utf8" }).trim();
    return out ? out.slice(0, 10) : null;
  } catch {
    return null;
  }
}

function walk(dir) {
  const out = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (n.endsWith(".html")) out.push(p);
  }
  return out.sort();
}

const files = walk(LIB).filter((f) => relative(LIB, f).split(sep).length === 3);
const lastmod = { templates: {}, pages: {} };
const titles = new Map();
let changed = 0;
const problems = [];

const prep = files.map((file) => {
  const rel = relative(LIB, file).split(sep).join("/");
  const [dept, field, lvFile] = rel.split("/");
  const level = lvFile.replace(/\.html$/, "");
  const html = readFileSync(file, "utf8");
  const attrs = html.match(/data-department="([^"]*)" data-field="([^"]*)" data-level="([^"]*)"/);
  const job = unesc((html.match(/class="cv-title"[^>]*>([^<]*)</) || [])[1] || "").trim();
  if (!attrs || !job) problems.push(`${rel}: missing data attributes or job title`);
  return { file, rel, dept, field, level, html, deptName: attrs ? unesc(attrs[1]) : dept, fieldName: attrs ? unesc(attrs[2]) : field, job };
});

for (const t of prep) {
  const lv = LEVELS[t.level] || t.level;
  const hasLevel = new RegExp(`\\b(${lv.replace("-Level", "")}|chief|vice president)\\b`, "i").test(t.job);
  t.seoJob = t.job.replace(/\bDev\b/g, "Developer").replace(/\bEng\b/g, "Engineer");
  t.hasLevel = hasLevel;
  t.pageName = `${t.seoJob} Resume Template`;
  t.title = `${t.pageName}${hasLevel ? "" : ` (${lv})`} | CVotter`;
  titles.set(t.title, (titles.get(t.title) || 0) + 1);
}
for (const t of prep) {
  // Titles must be unique across the library: disambiguate collisions with the department.
  if (titles.get(t.title) > 1) t.title = `${t.pageName} (${t.deptName}, ${LEVELS[t.level] || t.level}) | CVotter`;
}

for (const t of prep) {
  const url = `${SITE}/templates/library/${t.rel}`;
  const lv = LEVELS[t.level] || t.level;
  const pages = t.level === "junior" ? "one page" : "two to three pages";
  const lvTxt = t.hasLevel ? "" : `, ${lv.replace("-Level", "").toLowerCase()} level`;
  let desc = `Free ATS-friendly ${t.seoJob} resume template for ${t.fieldName} (${t.deptName})${lvTxt}. Single column, ${pages}, A4 and US Letter. Edit it in your browser and save as PDF.`;
  if (desc.length > 160) desc = `Free ATS-friendly ${t.seoJob} resume template${lvTxt}. Single column, ${pages}, A4 and US Letter. Edit in your browser and save as PDF.`;
  if (desc.length > 160) desc = `Free ATS-friendly ${t.seoJob} resume template${lvTxt}. Single column, A4 and US Letter. Edit online and save as PDF.`;
  // BUG-1847: the same sitewide Organization + WebSite entities as the Next.js pages (src/lib/seo.ts).
  const org = { "@context": "https://schema.org", "@type": "Organization", "@id": `${SITE}/#organization`, name: "CVotter", url: `${SITE}/`, logo: `${SITE}/icon-512.png` };
  const website = { "@context": "https://schema.org", "@type": "WebSite", "@id": `${SITE}/#website`, name: "CVotter", url: `${SITE}/`, inLanguage: "en", publisher: { "@id": `${SITE}/#organization` } };
  const crumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE}/` },
      { "@type": "ListItem", position: 2, name: "Resume templates", item: `${SITE}/template-library` },
      { "@type": "ListItem", position: 3, name: t.deptName, item: `${SITE}/template-library/${t.dept}` },
      { "@type": "ListItem", position: 4, name: t.pageName, item: url },
    ],
  };
  const block = [
    "<!--seo:start-->",
    `<meta name="description" content="${esc(desc)}">`,
    `<link rel="canonical" href="${url}">`,
    `<meta property="og:type" content="website"><meta property="og:site_name" content="CVotter"><meta property="og:title" content="${esc(t.title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${SITE}/og-image.png">`,
    `<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(t.title)}"><meta name="twitter:description" content="${esc(desc)}">`,
    `<script type="application/ld+json">${jsonLd(org)}</script>`,
    `<script type="application/ld+json">${jsonLd(website)}</script>`,
    `<script type="application/ld+json">${jsonLd(crumbs)}</script>`,
    "<!--seo:end-->",
  ].join("\n");

  let h = t.html;
  h = h.replace(/<title>[\s\S]*?<\/title>(\n?<!--seo:start-->[\s\S]*?<!--seo:end-->)?/, () => `<title>${esc(t.title)}</title>\n${block}`);
  // The editable name was the page <h1>; it stays visually identical as a <p>.
  h = h.replace(/<h1 class="cv-name"([^>]*)>([\s\S]*?)<\/h1>/, '<p class="cv-name"$1>$2</p>');
  // data-label keeps the toolbar caption exactly as it was (the visible job title), while the h1 text uses the spelled-out SEO name.
  const h1 = `<h1 class="cv-seo-h1" data-label="${esc(`${t.job} Resume Template`)}">${esc(t.pageName)}</h1>`;
  if (/<h1 class="cv-seo-h1"/.test(h)) h = h.replace(/<h1 class="cv-seo-h1"[^>]*>[\s\S]*?<\/h1>/, h1);
  else h = h.replace(/<body>\n?/, `<body>\n${h1}\n`);
  h = h.replace(/(cv-toolbar\.(?:css|js))\?v=\d+/g, `$1?v=${ASSET_V}`);
  if (!/<title>/.test(h) || !/class="cv-seo-h1"/.test(h) || /<h1 class="cv-name"/.test(h)) problems.push(`${t.rel}: transform failed`);
  if (h !== t.html) {
    changed++;
    if (!CHECK) writeFileSync(t.file, h);
  }
  lastmod.templates[`${t.dept}/${t.field}/${t.level}`] = gitDate([`public/templates/library/${t.rel}`]) || null;
}

// Page routes: lastmod = last real commit touching the files behind the page.
const PAGE_SOURCES = {
  "/": ["src/app/page.tsx", "src/components/landing"],
  "/template-library": ["src/app/template-library/page.tsx", "src/components/library", "src/lib/resumeLibrary.ts"],
  "/template-library/[dept]": ["src/app/template-library/[dept]", "src/components/library", "src/lib/libDepts.ts"],
  "/tools/audio-noise-remover": ["src/app/tools/audio-noise-remover", "src/components/tools/audio"],
  "/tools/pdf/[slug]": ["src/app/tools/pdf/[slug]", "src/components/nav/tools.ts"],
  "/privacy": ["src/app/privacy"],
  "/terms": ["src/app/terms"],
  "/contact": ["src/app/contact"],
};
for (const [route, srcs] of Object.entries(PAGE_SOURCES)) {
  const existing = srcs.filter((p) => existsSync(join(ROOT, p)));
  lastmod.pages[route] = gitDate(existing) || null;
}
const missing = Object.entries({ ...lastmod.templates, ...lastmod.pages }).filter(([, v]) => !v).map(([k]) => k);
if (missing.length) problems.push(`no git date for: ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ` (+${missing.length - 5})` : ""}`);

const out = JSON.stringify(lastmod, null, 1) + "\n";
const outFile = join(ROOT, "src/lib/seoLastmod.generated.json");
if (!CHECK) writeFileSync(outFile, out);

const dup = [...titles.entries()].filter(([, n]) => n > 1).length;
const long = prep.filter((t) => t.title.length > 65).length;
console.log(`templates: ${prep.length}, pages rewritten: ${changed}, title collisions fixed: ${dup}, titles >65 chars: ${long}`);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(2);
}
if (CHECK && changed) process.exit(1);
