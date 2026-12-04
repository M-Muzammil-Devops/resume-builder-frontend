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

export function buildAtsReport(r: AdvancedAts): AtsReport {
  const layer = (id: string) => r.layers.find((l) => l.id === id);
  const parse = layer("parseability");
  const checks = (parse?.checks ?? []).map((c) => ({ id: c.id, label: c.label, detail: c.detail, status: statusOf(c) }));
  const found = new Set(r.stats.sections.map((s) => s.toLowerCase()));
  const sectionChecks: ReportCheck[] = [
    ...EXPECTED.map(([name, re]) => {
      const ok = [...found].some((s) => re.test(s));
      return { id: `sec-${name.toLowerCase()}`, label: `${name} section`, detail: ok ? "Found with a standard heading." : `No “${name}” heading found. Parsers look for it by name.`, status: (ok ? "ok" : name === "Summary" ? "warn" : "bad") as Status };
    }),
    ...checks.filter((c) => c.id === "p-contact" || c.id === "p-empty"),
  ];
  return {
    score: Math.round(r.score),
    grade: r.grade,
    bars: [
      { id: "keywords", label: "Keyword match", pct: pct(layer("keywords")?.score ?? 0, layer("keywords")?.max ?? 0) },
      { id: "format", label: "Format and parsing", pct: pct(parse?.score ?? 0, parse?.max ?? 0) },
      { id: "impact", label: "Impact and numbers", pct: pct(layer("impact")?.score ?? 0, layer("impact")?.max ?? 0) },
      { id: "boards", label: "Job-board fit", pct: pct(layer("boards")?.score ?? 0, layer("boards")?.max ?? 0) },
    ],
    keywordMode: r.keywords.mode,
    keywordRole: r.keywords.role,
    found: r.keywords.matched,
    missing: r.keywords.missing,
    missingRequired: r.keywords.missingRequired,
    formatChecks: checks.filter((c) => !SECTION_CHECK_IDS.has(c.id) || c.id === "p-headings"),
    sectionChecks,
    fixes: [...r.issues]
      .sort((a, b) => SEV[a.severity] - SEV[b.severity])
      .slice(0, 10)
      .map((i) => ({ id: i.id, severity: i.severity, title: i.title, detail: i.detail, suggestedFix: i.suggestedFix, section: i.section, sectionId: i.sectionId })),
    boards: r.boards,
    stats: r.stats,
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
