import test from "node:test";
import assert from "node:assert/strict";
import { ATS_DAILY_LIMIT, buildAtsReport, checksLeft, dayKey, prettyKeyword, prettyKeywordsInText, recordCheck, sanitizeSuggestedFix, scoreAgainstLabel, scoreTone, userLabel } from "./atsChecker";
import { docxXmlToText, invalidUploadMessage, sniffKind } from "./atsUpload";
import { normalizeLines, textToResumeContent } from "./atsParseText";
import type { AdvancedAts } from "./atsAdvanced";

const SAMPLE = `Daniel Moore
DevOps Engineer
daniel.moore@email.com | +1 (415) 555-0178 | Denver, CO | linkedin.com/in/danielmoore

SUMMARY
DevOps engineer with 6 years automating cloud delivery on AWS and Kubernetes.

EXPERIENCE
DevOps Engineer | Skyforge Cloud
Mar 2022 – Present
• Built Terraform modules used by 12 teams, cutting setup from days to 30 minutes.
• Migrated 40 services to EKS with zero-downtime rollouts.
Systems Engineer, Ironbridge Tech  2019 - 2022
- Automated patching for 300 servers with Ansible.

EDUCATION
B.S. Information Technology
Colorado State University, 2017

SKILLS
Cloud: AWS, Terraform, CloudFormation
Containers: Docker, Kubernetes, Helm

CERTIFICATIONS
AWS Solutions Architect Associate
CKA
`;

test("textToResumeContent rebuilds header and standard sections", () => {
  const c = textToResumeContent(SAMPLE);
  const header = c.sections.find((s) => s.type === "header");
  assert.ok(header && header.type === "header");
  assert.equal(header.fullName, "Daniel Moore");
  assert.equal(header.title, "DevOps Engineer");
  assert.equal(header.contact.email, "daniel.moore@email.com");
  assert.match(header.contact.phone ?? "", /415/);
  assert.match(header.contact.linkedin ?? "", /linkedin\.com/);
  assert.equal(header.contact.location, "Denver, CO");
  assert.deepEqual(c.sections.map((s) => s.type), ["header", "summary", "experience", "education", "skills", "certifications"]);
  const exp = c.sections.find((s) => s.type === "experience");
  assert.ok(exp && exp.type === "experience");
  assert.equal(exp.items.length, 2);
  assert.equal(exp.items[0].title, "DevOps Engineer");
  assert.equal(exp.items[0].company, "Skyforge Cloud");
  assert.equal(exp.items[0].startDate, "Mar 2022");
  assert.equal(exp.items[0].endDate, "Present");
  assert.equal(exp.items[0].bullets.length, 2);
  assert.equal(exp.items[1].bullets.length, 1);
  const skills = c.sections.find((s) => s.type === "skills");
  assert.ok(skills && skills.type === "skills");
  assert.deepEqual(skills.categories[0].skills, ["AWS", "Terraform", "CloudFormation"]);
  const edu = c.sections.find((s) => s.type === "education");
  assert.ok(edu && edu.type === "education");
  assert.equal(edu.items.length, 1);
  assert.match(edu.items[0].degree, /B\.S\./);
  assert.match(edu.items[0].school, /Colorado State/);
  assert.equal(edu.items[0].endDate, "2017");
  assert.deepEqual(c.leftColumnIds, ["summary", "experience", "education", "skills", "certifications"]);
});

test("textToResumeContent never invents sections for text without headings", () => {
  const c = textToResumeContent("Just a paragraph of text with no headings at all, nothing to parse here.");
  assert.deepEqual(c.sections.map((s) => s.type), ["header"]);
});

test("normalizeLines drops blanks and bare page numbers", () => {
  assert.deepEqual(normalizeLines("A\n\n  2  \nPage 3 of 4\nB\u00a0 C"), ["A", "B C"]);
});

test("docxXmlToText keeps paragraphs, bullets and escaped text", () => {
  const xml = `<w:p><w:r><w:t>Jane &amp; Co</w:t></w:r></w:p><w:p><w:pPr><w:numPr><w:ilvl w:val="0"/></w:numPr></w:pPr><w:r><w:t xml:space="preserve">Built </w:t></w:r><w:r><w:t>APIs</w:t></w:r></w:p><w:p></w:p><w:p><w:r><w:t>A</w:t><w:tab/><w:t>B</w:t></w:r></w:p><w:p><w:pPr><w:pStyle w:val="ListBullet"/></w:pPr><w:r><w:t>Styled list</w:t></w:r></w:p>`;
  assert.equal(docxXmlToText(xml), "Jane & Co\n• Built APIs\nA B\n• Styled list");
});

test("sniffKind trusts the first bytes, not just the name", () => {
  const pdf = new TextEncoder().encode("%PDF-1.7 rest");
  const zip = Uint8Array.from([0x50, 0x4b, 3, 4, 0, 0]);
  assert.equal(sniffKind(pdf, "cv.pdf"), "pdf");
  assert.equal(sniffKind(zip, "cv.docx"), "docx");
  assert.equal(sniffKind(pdf, "cv.docx"), null);
  assert.equal(sniffKind(zip, "cv.pdf"), null);
  assert.equal(sniffKind(new TextEncoder().encode("MZ exe"), "cv.pdf"), null);
});

test("daily limit counts per user and per day", () => {
  const mem = new Map<string, string>();
  const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  const d1 = new Date(2026, 11, 4, 10);
  const d2 = new Date(2026, 11, 5, 10);
  assert.equal(dayKey(d1), "2026-12-04");
  assert.equal(checksLeft(store, "u1", d1), ATS_DAILY_LIMIT);
  for (let i = 0; i < ATS_DAILY_LIMIT; i += 1) recordCheck(store, "u1", d1);
  assert.equal(checksLeft(store, "u1", d1), 0);
  assert.equal(checksLeft(store, "u2", d1), ATS_DAILY_LIMIT);
  assert.equal(checksLeft(store, "u1", d2), ATS_DAILY_LIMIT);
  mem.set("rb_ats_checks:u3:2026-12-04", "garbage");
  assert.equal(checksLeft(store, "u3", d1), ATS_DAILY_LIMIT);
});

test("userLabel reads the user id from a token and falls back to anon", () => {
  const body = Buffer.from(JSON.stringify({ userId: "abc123" })).toString("base64url");
  assert.equal(userLabel(`x.${body}.y`), "abc123");
  assert.equal(userLabel("nope"), "anon");
  assert.equal(userLabel(null), "anon");
});

const fake = (over: Partial<AdvancedAts> = {}): AdvancedAts => ({
  version: 2,
  score: 78.4,
  grade: "Good",
  layers: [
    { id: "parseability", label: "Parseability", score: 20, max: 25, checks: [
      { id: "p-headings", label: "Standard section headings", points: 6, max: 6, passed: true, detail: "ok" },
      { id: "p-contact", label: "Complete contact block", points: 3, max: 6, passed: false, detail: "Phone ✗" },
      { id: "p-dates", label: "Consistent dates", points: 0.5, max: 4, passed: false, detail: "mixed" },
    ] },
    { id: "keywords", label: "Keywords", score: 25, max: 35, checks: [] },
    { id: "impact", label: "Impact", score: 10, max: 25, checks: [] },
    { id: "boards", label: "Boards", score: 15, max: 15, checks: [] },
  ],
  keywords: { mode: "jd", role: "DevOps", benchmark: "", total: 3, matched: ["aws"], missing: ["ansible", "istio"], missingRequired: ["ansible"], missingNiceToHave: ["istio"], semanticMatches: [], matches: [], skillCoverage: 0.3, aiEnhanced: false },
  boards: [{ board: "indeed", label: "Indeed", status: "pass", score: 90, reason: "" }],
  issues: [
    { id: "low1", layer: "boards", severity: "low", section: "general", title: "L", detail: "", fixable: false },
    { id: "high1", layer: "impact", severity: "high", section: "experience", title: "H", detail: "", fixable: false },
  ],
  plainTextPreview: "text",
  stats: { wordCount: 400, bulletCount: 6, quantifiedBullets: 3, strongVerbBullets: 4, weakBullets: 1, sections: ["Summary", "Experience", "Skills"] },
  analyzedAt: "2026-12-04T00:00:00Z",
  ...over,
});

test("buildAtsReport maps layers, sections, keywords and fixes", () => {
  const r = buildAtsReport(fake());
  assert.equal(r.score, 78);
  assert.deepEqual(r.bars.map((b) => [b.id, b.pct]), [["keywords", 71], ["format", 80], ["impact", 40], ["boards", 100]]);
  assert.deepEqual(r.missingRequired, ["Ansible"]);
  assert.deepEqual(r.fixes.map((f) => f.id), ["high1", "low1"]);
  const sec = Object.fromEntries(r.sectionChecks.map((c) => [c.id, c.status]));
  assert.equal(sec["sec-summary"], "ok");
  assert.equal(sec["sec-education"], "bad");
  assert.equal(sec["p-contact"], "warn");
  assert.ok(!r.formatChecks.some((c) => c.id === "p-contact"));
  assert.equal(r.formatChecks.find((c) => c.id === "p-dates")?.status, "bad");
  assert.equal(scoreTone(80), "good");
  assert.equal(scoreTone(60), "mid");
  assert.equal(scoreTone(30), "low");
  assert.equal(r.against, "your job description");
  assert.equal(scoreAgainstLabel(fake({ keywords: { ...fake().keywords, mode: "role", benchmark: "QA Engineer" } }), false), "the QA Engineer benchmark");
});

test("prettyKeyword preserves acronyms and JD spelling", () => {
  assert.equal(prettyKeyword("Api"), "API");
  assert.equal(prettyKeyword("api", "QA Engineer. Playwright, Selenium, CI/CD, SQL, Jira, API testing"), "API");
  assert.equal(prettyKeyword("ci/cd"), "CI/CD");
  assert.equal(prettyKeyword("sql"), "SQL");
});

test("buildAtsReport drops found keywords that are not in the JD and pretty-prints the rest", () => {
  const jd = "QA Engineer. Playwright, Selenium, CI/CD, SQL, Jira, API testing";
  const r = buildAtsReport(
    fake({
      keywords: {
        ...fake().keywords,
        mode: "jd",
        role: "Jane QA",
        benchmark: "Job description",
        matched: ["SQL", "Jira", "Quality Assurance"],
        missing: ["CI/CD", "Playwright", "Selenium", "Api"],
        missingRequired: ["Api"],
        missingNiceToHave: [],
      },
    }),
    { jd, resumeText: "Jane QA\nSkills: SQL, Jira, Quality Assurance" },
  );
  assert.deepEqual(r.found, ["SQL", "Jira"]);
  assert.deepEqual(r.missing, ["CI/CD", "Playwright", "Selenium", "API"]);
  assert.deepEqual(r.missingRequired, ["API"]);
  assert.equal(r.against, "your job description");
  assert.ok(!r.found.includes("Quality Assurance"));
});

test("prettyKeywordsInText rewrites acronyms in sentences and fix titles", () => {
  assert.equal(prettyKeywordsInText("Add Api to your Skills section."), "Add API to your Skills section.");
  assert.equal(prettyKeywordsInText("Mention sql and ci/cd in the summary."), "Mention SQL and CI/CD in the summary.");
});

test("sanitizeSuggestedFix uses resume skills only and lists JD-only skills separately", () => {
  const jd = "QA Engineer. Playwright, Selenium, CI/CD, SQL, Jira, API testing";
  const resume = "Jane QA. Skills: SQL, Jira, CI/CD.";
  const out = sanitizeSuggestedFix(
    "QA engineer with five years of experience. Skilled in CI/CD, Playwright and Kubernetes.",
    resume,
    jd,
  );
  assert.equal(
    out,
    "QA engineer with five years of experience. Skilled in CI/CD. Add if you genuinely have them: Playwright.",
  );
  const none = sanitizeSuggestedFix(
    "A short summary. Skilled in Kubernetes and Terraform.",
    resume,
    jd,
  );
  assert.equal(none, "A short summary.");
  const api = sanitizeSuggestedFix(
    "Tighten the summary. Skilled in Api and SQL.",
    "Skills: SQL.",
    "API testing, SQL",
  );
  assert.equal(api, "Tighten the summary. Skilled in SQL. Add if you genuinely have them: API.");
});

test("buildAtsReport pretty-prints Api in fix titles and suggestions", () => {
  const r = buildAtsReport(
    fake({
      issues: [
        {
          id: "kw-api",
          layer: "keywords",
          severity: "high",
          section: "summary",
          title: "Add Api to your summary",
          detail: "The job asks for Api testing.",
          fixable: true,
          suggestedFix: "QA tester. Skilled in Api and SQL.",
        },
      ],
    }),
    { jd: "API testing, SQL, Jira", resumeText: "Skills: SQL, Jira." },
  );
  assert.equal(r.fixes[0].title, "Add API to your summary");
  assert.equal(r.fixes[0].detail, "The job asks for API testing.");
  assert.equal(r.fixes[0].suggestedFix, "QA tester. Skilled in SQL. Add if you genuinely have them: API.");
});

test("a renamed text file with a .pdf name is not a valid PDF", () => {
  const bytes = new TextEncoder().encode("QA-Test Resume\nJane QA\n");
  assert.equal(sniffKind(bytes, "QA-fake.pdf"), null);
  assert.equal(invalidUploadMessage(bytes, "QA-fake.pdf"), "This file isn't a valid PDF.");
  assert.equal(invalidUploadMessage(bytes, "notes.docx"), "This file isn't a valid Word document (DOCX).");
  const pdf = new TextEncoder().encode("%PDF-1.7 rest");
  assert.equal(invalidUploadMessage(pdf, "cv.txt"), "Upload a PDF or DOCX file (.pdf or .docx).");
});


test("BUG-1811: the Add-if-you-have-them line includes JD-only skills from the missing chips (API)", () => {
  const out = sanitizeSuggestedFix(
    "Tighten the summary. Skilled in CI/CD, Playwright and Selenium.",
    "Skills: SQL, Jira, CI/CD.",
    "Playwright, Selenium, CI/CD, SQL, Jira, API testing",
    ["API", "Playwright"],
  );
  assert.equal(out, "Tighten the summary. Skilled in CI/CD. Add if you genuinely have them: Playwright, Selenium and API.");
});
