/** ATS Checker page: turns the /ats/analyze result into the sections the page shows, plus the daily limit. */
import type { AdvancedAts, AtsCheck, AtsIssue, AtsSeverity } from "@/lib/atsAdvanced";

export const ATS_DAILY_LIMIT = 5;

export type Status = "ok" | "warn" | "bad";
export type ReportCheck = { id: string; label: string; detail: string; status: Status };
export type ReportBar = { id: string; label: string; pct: number };
export type ReportFix = { id: string; severity: AtsSeverity; title: string; detail: string; suggestedFix?: string; section: AtsIssue["section"]; sectionId?: string };
export type AtsReport = {
  score: number;
  grade: string;
  bars: ReportBar[];
  keywordMode: "jd" | "role";
  keywordRole: string;
  /** Shared label: "your job description" or "the {benchmark} benchmark". */
  against: string;
  found: string[];
  missing: string[];
  missingRequired: string[];
  formatChecks: ReportCheck[];
  sectionChecks: ReportCheck[];
  fixes: ReportFix[];
  boards: AdvancedAts["boards"];
  stats: AdvancedAts["stats"];
};

const SECTION_CHECK_IDS = new Set(["p-headings", "p-contact", "p-empty"]);

const statusOf = (c: AtsCheck): Status => (c.passed ? "ok" : c.max > 0 && c.points / c.max >= 0.5 ? "warn" : "bad");
const pct = (score: number, max: number) => (max > 0 ? Math.max(0, Math.min(100, Math.round((score / max) * 100))) : 0);
const SEV: Record<AtsSeverity, number> = { high: 0, medium: 1, low: 2 };

/** Standard sections an ATS looks for, matched against the headings the engine found. */
const EXPECTED: Array<[string, RegExp]> = [
  ["Summary", /summary|profile|objective|about/i],
  ["Experience", /experience|employment|work history/i],
  ["Education", /education|academic/i],
  ["Skills", /skills|competenc|expertise/i],
];

export function scoreAgainstLabel(r: Pick<AdvancedAts, "keywords">, hasJd: boolean): string {
  if (hasJd || r.keywords.mode === "jd") return "your job description";
  const bench = r.keywords.benchmark.trim();
  return bench ? `the ${bench} benchmark` : "the role benchmark";
}

export function buildAtsReport(r: AdvancedAts, src: { jd?: string; resumeText?: string } = {}): AtsReport {
  const cleaned = refineAtsReport(r, src.jd, src.resumeText ?? r.plainTextPreview);
  const layer = (id: string) => cleaned.layers.find((l) => l.id === id);
  const parse = layer("parseability");
  const pretty = (s: string) => prettyKeywordsInText(s, src.jd);
  const checks = (parse?.checks ?? []).map((c) => ({ id: c.id, label: pretty(c.label), detail: pretty(c.detail), status: statusOf(c) }));
  const found = new Set(cleaned.stats.sections.map((s) => s.toLowerCase()));
  const sectionChecks: ReportCheck[] = [
    ...EXPECTED.map(([name, re]) => {
      const ok = [...found].some((s) => re.test(s));
      return { id: `sec-${name.toLowerCase()}`, label: `${name} section`, detail: ok ? "Found with a standard heading." : `No “${name}” heading found. Parsers look for it by name.`, status: (ok ? "ok" : name === "Summary" ? "warn" : "bad") as Status };
    }),
    ...checks.filter((c) => c.id === "p-contact" || c.id === "p-empty"),
  ];
  const jd = src.jd?.trim() ?? "";
  return {
    score: Math.round(cleaned.score),
    grade: cleaned.grade,
    bars: [
      { id: "keywords", label: "Keyword match", pct: pct(layer("keywords")?.score ?? 0, layer("keywords")?.max ?? 0) },
      { id: "format", label: "Format and parsing", pct: pct(parse?.score ?? 0, parse?.max ?? 0) },
      { id: "impact", label: "Impact and numbers", pct: pct(layer("impact")?.score ?? 0, layer("impact")?.max ?? 0) },
      { id: "boards", label: "Job-board fit", pct: pct(layer("boards")?.score ?? 0, layer("boards")?.max ?? 0) },
    ],
    keywordMode: cleaned.keywords.mode,
    keywordRole: cleaned.keywords.role,
    against: scoreAgainstLabel(cleaned, !!jd || cleaned.keywords.mode === "jd"),
    found: cleaned.keywords.matched,
    missing: cleaned.keywords.missing,
    missingRequired: cleaned.keywords.missingRequired,
    formatChecks: checks.filter((c) => !SECTION_CHECK_IDS.has(c.id) || c.id === "p-headings"),
    sectionChecks,
    fixes: [...cleaned.issues]
      .sort((a, b) => SEV[a.severity] - SEV[b.severity])
      .slice(0, 10)
      .map((i) => ({ id: i.id, severity: i.severity, title: i.title, detail: i.detail, suggestedFix: i.suggestedFix, section: i.section, sectionId: i.sectionId })),
    boards: cleaned.boards,
    stats: cleaned.stats,
  };
}

/* ---------- keyword display (BUG-1808 / BUG-1809) ---------- */

const DISPLAY: Record<string, string> = {
  api: "API",
  aws: "AWS",
  gcp: "GCP",
  sql: "SQL",
  "ci/cd": "CI/CD",
  iam: "IAM",
  eks: "EKS",
  ec2: "EC2",
  s3: "S3",
  html: "HTML",
  css: "CSS",
  "c#": "C#",
  "c++": "C++",
  ".net": ".NET",
  "node.js": "Node.js",
  "next.js": "Next.js",
  graphql: "GraphQL",
  postgresql: "PostgreSQL",
  mysql: "MySQL",
  mongodb: "MongoDB",
  javascript: "JavaScript",
  typescript: "TypeScript",
  php: "PHP",
  etl: "ETL",
  qa: "QA",
  ui: "UI",
  ux: "UX",
  ai: "AI",
  kpi: "KPI",
  kpis: "KPIs",
  seo: "SEO",
  sre: "SRE",
  crm: "CRM",
  erp: "ERP",
  sap: "SAP",
  llm: "LLM",
  ios: "iOS",
  "rest api": "REST API",
  devops: "DevOps",
  saas: "SaaS",
  b2b: "B2B",
};

const SMALL = /^(and|the|for|with|from|into|over|plus|data|team|lead|user|work|test|role|job)$/i;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function keywordVariants(term: string): string[] {
  const t = term.trim();
  if (!t) return [];
  return [...new Set([t, t.replace(/-/g, " "), t.replace(/[\s/]+/g, " "), t.replace(/[\s/-]+/g, "")].filter((x) => x.length >= 2))];
}

/** The spelling as written in `text`, or null when the term (not a synonym expansion) is absent. */
export function spellingInText(term: string, text: string): string | null {
  if (!text.trim() || !term.trim()) return null;
  for (const v of keywordVariants(term)) {
    const re = new RegExp(`(^|[^A-Za-z0-9+])(${escapeRe(v)})(?![A-Za-z0-9+])`, "i");
    const m = text.match(re);
    if (m) return m[2];
  }
  return null;
}

export function keywordInText(term: string, text: string): boolean {
  return spellingInText(term, text) !== null;
}

/** Preserve acronyms (API, SQL, CI/CD). Prefer the casing used in the job description when one is given. */
export function prettyKeyword(term: string, jd?: string): string {
  const raw = term.trim();
  if (!raw) return raw;
  if (jd) {
    const spelled = spellingInText(raw, jd);
    if (spelled) {
      if (/^[A-Z0-9][A-Z0-9+./-]{1,6}$/.test(spelled)) return spelled;
      const key = spelled.toLowerCase();
      if (DISPLAY[key]) return DISPLAY[key];
      return spelled;
    }
  }
  const key = raw.toLowerCase().replace(/\s+/g, " ");
  if (DISPLAY[key]) return DISPLAY[key];
  if (/^[a-z]{2,4}$/i.test(raw) && !SMALL.test(raw)) return raw.toUpperCase();
  return raw
    .replace(/(^|[\s/-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase())
    .replace(/\b(And|Of|To|For|With)\b/g, (w) => w.toLowerCase());
}

export function filterKeywordsToJd(terms: string[], jd: string | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of terms) {
    if (jd && !keywordInText(t, jd)) continue;
    const label = prettyKeyword(t, jd);
    const k = label.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(label);
  }
  return out;
}

function listPhrase(items: string[]): string {
  if (items.length === 1) return items[0];
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** Rewrite known acronyms (Api → API, sql → SQL, ci/cd → CI/CD) anywhere in a sentence. */
export function prettyKeywordsInText(text: string, jd?: string): string {
  if (!text) return text;
  const keys = Object.keys(DISPLAY).sort((a, b) => b.length - a.length);
  let out = text;
  for (const key of keys) {
    const label = prettyKeyword(key, jd);
    const re = new RegExp(`(^|[^A-Za-z0-9+])(${escapeRe(key)})(?![A-Za-z0-9+])`, "gi");
    out = out.replace(re, (m, pre: string) => pre + label);
  }
  return out;
}

/**
 * "Skilled in …" may only list skills already in the resume.
 * Skills that appear only in the job description are listed separately.
 */
export function sanitizeSuggestedFix(text: string | undefined, resumeText: string, jdText?: string, jdMissing: string[] = []): string | undefined {
  if (!text) return text;
  const jd = jdText?.trim() || undefined;
  const cleaned = text.replace(/\s*Skilled in ([^.]+)\./gi, (_m, list: string) => {
    const parts = list.split(/\s*,\s*|\s+and\s+/i).map((s) => s.trim()).filter(Boolean);
    const inResume = parts.filter((p) => keywordInText(p, resumeText)).map((p) => prettyKeyword(p, resumeText));
    const jdOnly = parts
      .filter((p) => !keywordInText(p, resumeText) && jd && keywordInText(p, jd))
      .map((p) => prettyKeyword(p, jd));
    // Same JD-only skills the missing-keyword chips show (BUG-1811), e.g. API.
    for (const k of jdMissing) {
      if (jdOnly.length >= 6) break;
      if (jd && !keywordInText(k, resumeText) && keywordInText(k, jd) && !jdOnly.some((x) => x.toLowerCase() === k.toLowerCase())) jdOnly.push(prettyKeyword(k, jd));
    }
    let out = "";
    if (inResume.length) out += ` Skilled in ${listPhrase(inResume)}.`;
    if (jdOnly.length) out += ` Add if you genuinely have them: ${listPhrase(jdOnly)}.`;
    return out;
  });
  return prettyKeywordsInText(cleaned.replace(/\s{2,}/g, " ").replace(/\s+\./g, ".").trim(), jd);
}

/** Pretty-print acronyms, drop found/missing chips that are not in the JD, and clean summary suggestions. */
export function refineAtsReport(r: AdvancedAts, jd?: string, resumeText?: string): AdvancedAts {
  const jdText = jd?.trim() || undefined;
  const resume = resumeText ?? r.plainTextPreview;
  const relabel = (list: string[]) => filterKeywordsToJd(list, jdText);
  const pretty = (s: string | undefined) => (s ? prettyKeywordsInText(s, jdText) : s);
  return {
    ...r,
    keywords: {
      ...r.keywords,
      matched: relabel(r.keywords.matched),
      missing: relabel(r.keywords.missing),
      missingRequired: relabel(r.keywords.missingRequired),
      missingNiceToHave: relabel(r.keywords.missingNiceToHave),
      matches: r.keywords.matches
        .filter((m) => !jdText || keywordInText(m.keyword, jdText))
        .map((m) => ({ ...m, keyword: prettyKeyword(m.keyword, jdText) })),
    },
    issues: r.issues.map((i) => ({
      ...i,
      title: pretty(i.title) ?? i.title,
      detail: pretty(i.detail) ?? i.detail,
      suggestedFix: sanitizeSuggestedFix(i.suggestedFix, resume, jdText, relabel(r.keywords.missing)),
    })),
  };
}

export const scoreTone = (score: number): "good" | "mid" | "low" => (score >= 75 ? "good" : score >= 55 ? "mid" : "low");

/* ---------- daily limit (browser-side, per signed-in user and calendar day) ---------- */

type Store = Pick<Storage, "getItem" | "setItem">;

export function dayKey(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

const usageKey = (user: string, day: string) => `rb_ats_checks:${user}:${day}`;

/** The user id inside the access token (or "anon"). The token is only decoded for this label, never sent anywhere. */
export function userLabel(token: string | null): string {
  try {
    const part = token?.split(".")[1];
    if (!part) return "anon";
    const json = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
    return String(json.userId ?? json.sub ?? "anon").slice(0, 64);
  } catch {
    return "anon";
  }
}

export function checksUsed(store: Store, user: string, now = new Date()): number {
  const n = Number(store.getItem(usageKey(user, dayKey(now))));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export function checksLeft(store: Store, user: string, now = new Date(), limit = ATS_DAILY_LIMIT): number {
  return Math.max(0, limit - checksUsed(store, user, now));
}

export function recordCheck(store: Store, user: string, now = new Date()): number {
  const n = checksUsed(store, user, now) + 1;
  store.setItem(usageKey(user, dayKey(now)), String(n));
  return n;
}
