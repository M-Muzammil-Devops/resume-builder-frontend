"use client";

/**
 * Editor rebuild slice 2: ATS score side panel (mockup 04). Score ring with Keywords / Format / Impact
 * bars, the job description it scores against, missing keywords with "Add all to Skills", and a short
 * "Fix these first" list whose buttons jump to the field on the page. It re-checks a few seconds after
 * the resume changes. The full report (job boards, Fix with AI) stays in the ATS Checker window.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { Check, Copy, Maximize2, Plus, RefreshCw, X } from "lucide-react";
import { create } from "zustand";
import { ApiError, apiFetch } from "@/lib/api";
import { jobDescriptionRejection } from "@/lib/atsEngine";
import { refineAtsReport, scoreAgainstLabel } from "@/lib/atsChecker";
import { addSkillToDocument, hasSkill, issueSectionId, type AdvancedAts, type AtsIssue } from "@/lib/atsAdvanced";
import { useEditorStore } from "@/store/editorStore";

/** Last score per resume so the toolbar chip can show "ATS 78". */
export const useAtsScore = create<{ byDoc: Record<string, number>; set: (id: string, score: number) => void }>((set) => ({
  byDoc: {},
  set: (id, score) => set((s) => ({ byDoc: { ...s.byDoc, [id]: score } })),
}));

const JD_KEY = (id: string) => `rb_ats_jd_${id}`;
const RECHECK_MS = 3500;
type Tab = "fixes" | "keywords" | "plain";
const SEV_ORDER = { high: 0, medium: 1, low: 2 } as const;
const SEV_LABEL = { high: "HIGH", medium: "MED", low: "LOW" } as const;
const SEV_CLASS = {
  high: "bg-rose-100 text-rose-700",
  medium: "bg-amber-100 text-amber-800",
  low: "bg-sky-100 text-sky-700",
} as const;

function tone(ratio: number) {
  return ratio >= 0.8 ? "#16a34a" : ratio >= 0.55 ? "#d97706" : "#e11d48";
}

function Ring({ score }: { score: number }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative h-[108px] w-[108px] shrink-0" role="img" aria-label={`ATS score ${score} out of 100`}>
      <svg viewBox="0 0 108 108" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="54" cy="54" r={r} fill="none" stroke="#e5e7eb" strokeWidth="10" />
        <circle
          cx="54"
          cy="54"
          r={r}
          fill="none"
          stroke={tone(score / 100)}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.max(0, Math.min(100, score)) / 100)}
          style={{ transition: "stroke-dashoffset .5s ease" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <b className="text-[28px] leading-none text-slate-900 dark:text-white" data-testid="ats-panel-score">{score}</b>
        <small className="mt-0.5 text-[10px] text-slate-400">of 100</small>
      </div>
    </div>
  );
}

function actionLabel(issue: AtsIssue): string {
  if (issue.section === "header") return "Go to header";
  if (issue.fieldPath && /bullets/.test(issue.fieldPath)) return "Go to bullet";
  return "Go to section";
}

export function AtsPanel() {
  const document = useEditorStore((s) => s.document);
  const setActivePanel = useEditorStore((s) => s.setActivePanel);
  const setModal = useEditorStore((s) => s.setModal);
  const setScore = useAtsScore((s) => s.set);
  const docId = document?.id ?? "";
  const content = document?.content;

  const [jd, setJd] = useState(() => {
    if (typeof window === "undefined" || !docId) return "";
    try {
      return sessionStorage.getItem(JD_KEY(docId)) ?? "";
    } catch {
      return "";
    }
  });
  const [appliedJd, setAppliedJd] = useState(jd);
  const [jdEdit, setJdEdit] = useState(false);
  const [result, setResult] = useState<AdvancedAts | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("fixes");
  const [toast, setToast] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const seq = useRef(0);
  const firstContent = useRef(content);

  const showToast = (t: string) => {
    setToast(t);
    window.setTimeout(() => setToast((cur) => (cur === t ? null : cur)), 2400);
  };

  const lastChecked = useRef<unknown>(null);
  const analyze = useCallback(
    async (jobDescription: string) => {
      const doc = useEditorStore.getState().document;
      if (!doc) return;
      const run = ++seq.current;
      lastChecked.current = doc.content;
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch<{ result: AdvancedAts }>("/ats/analyze", {
          method: "POST",
          body: JSON.stringify({ resumeId: doc.id, resume: { content: doc.content }, jobDescription: jobDescription.trim() || undefined }),
        });
        if (run !== seq.current) return;
        setResult(res.result);
        setScore(doc.id, res.result.score);
      } catch (err) {
        if (run !== seq.current) return;
        if (err instanceof ApiError && err.status === 401) setError("Sign in again to run the ATS check.");
        else if (err instanceof ApiError && err.status === 429) setError("Too many checks. Wait a minute and try again.");
        else setError(err instanceof Error ? err.message : "The ATS check failed. Please try again.");
      } finally {
        if (run === seq.current) setLoading(false);
      }
    },
    [setScore]
  );

  // First check when the panel opens.
  useEffect(() => {
    const t = window.setTimeout(() => void analyze(appliedJd), 0);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-check a few seconds after the resume stops changing.
  useEffect(() => {
    if (!content || content === firstContent.current || content === lastChecked.current) return;
    const t = window.setTimeout(() => {
      if (useEditorStore.getState().document?.content !== lastChecked.current) void analyze(appliedJd);
    }, RECHECK_MS);
    return () => window.clearTimeout(t);
  }, [content, appliedJd, analyze]);

  const view = useMemo(() => (result ? refineAtsReport(result, appliedJd, result.plainTextPreview) : null), [result, appliedJd]);

  function applyJd() {
    const text = jd.trim();
    if (text) {
      const rejection = jobDescriptionRejection(text);
      if (rejection) {
        setError(rejection);
        return;
      }
    }
    try {
      if (text) sessionStorage.setItem(JD_KEY(docId), text);
      else sessionStorage.removeItem(JD_KEY(docId));
    } catch {
      /* private mode */
    }
    setAppliedJd(text);
    setJdEdit(false);
    void analyze(text);
  }

  function addSkills(keywords: string[]) {
    let doc = useEditorStore.getState().document;
    if (!doc) return;
    const added: string[] = [];
    for (const k of keywords) {
      const next = addSkillToDocument(doc, k);
      if (next) {
        doc = next;
        added.push(k);
      }
    }
    if (!added.length) {
      showToast("Already in Skills");
      return;
    }
    useEditorStore.getState().commitDocument(doc);
    // BUG-1837: added keywords are re-scored right away, not after the typing debounce.
    window.setTimeout(() => void analyze(appliedJd), 150);
    showToast(added.length === 1 ? `Added "${added[0]}" to Skills` : `Added ${added.length} skills. Review each one.`);
  }

  function jump(issue: AtsIssue) {
    const doc = useEditorStore.getState().document;
    if (!doc) return;
    const sectionId = issueSectionId(doc, issue);
    if (!sectionId) return;
    const store = useEditorStore.getState();
    store.setSelectedSectionId(sectionId);
    const focusId = `ats-${issue.id}`;
    if (issue.fieldPath) store.setImproveFocus({ sectionId, fieldPath: issue.fieldPath, suggestionId: focusId });
    // On phones the panel covers the page, so close it to show the field.
    if (window.matchMedia("(max-width: 720px)").matches) store.setActivePanel(null);
    window.setTimeout(() => {
      const field = issue.fieldPath ? window.document.querySelector(`[data-field-path="${sectionId}:${issue.fieldPath}"]`) : null;
      const section = window.document.querySelector(`[data-section-id="${sectionId}"]`);
      (field ?? section)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 60);
    window.setTimeout(() => {
      if (useEditorStore.getState().improveFocus?.suggestionId === focusId) useEditorStore.getState().setImproveFocus(null);
    }, 4200);
  }

  async function copyPlain() {
    if (!view) return;
    try {
      await navigator.clipboard.writeText(view.plainTextPreview);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  }

  if (!document) return null;

  const layer = (id: string) => view?.layers.find((l) => l.id === id);
  const bars = (
    [
      ["keywords", "Keywords"],
      ["parseability", "Format"],
      ["impact", "Impact"],
    ] as const
  ).map(([id, label]) => {
    const l = layer(id);
    const pct = l && l.max ? Math.round((l.score / l.max) * 100) : 0;
    return { id, label, pct };
  });
  const missing = view ? (view.keywords.missingRequired.length ? view.keywords.missingRequired : view.keywords.missing) : [];
  const openMissing = missing.filter((k) => !hasSkill(document, k));
  const fixes = view ? [...view.issues].sort((x, y) => SEV_ORDER[x.severity] - SEV_ORDER[y.severity]) : [];
  const jdTitle = appliedJd.trim().split(/\n/)[0].slice(0, 60);

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-white dark:bg-slate-950" data-testid="ats-panel">
      <div className="flex items-center gap-2 border-b border-[#eceef1] px-4 py-3 dark:border-slate-800">
        <h2 className="flex-1 text-[15px] font-bold text-slate-900 dark:text-white">ATS score</h2>
        <button
          type="button"
          onClick={() => void analyze(appliedJd)}
          disabled={loading}
          aria-label="Re-check now"
          title="Re-check now"
          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
        >
          <RefreshCw size={15} className={clsx(loading && "animate-spin")} />
        </button>
        <button type="button" onClick={() => setModal("ats")} aria-label="Open full ATS report" title="Full report" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100">
          <Maximize2 size={15} />
        </button>
        <button type="button" onClick={() => setActivePanel(null)} aria-label="Close ATS score" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100">
          <X size={17} />
        </button>
      </div>

      <div className="px-4 pt-3">
        <div className="grid grid-cols-3 rounded-lg bg-slate-100 p-1 text-[12.5px] font-semibold dark:bg-slate-800" role="tablist">
          {(
            [
              ["fixes", "Fixes"],
              ["keywords", "Keywords"],
              ["plain", "Plain-text view"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`ats-tab-${id}`}
              onClick={() => setTab(id)}
              className={clsx("rounded-md px-2 py-1.5", tab === id ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white" : "text-slate-500")}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="rb-scroll min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {error && <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-[12.5px] text-rose-700" role="alert">{error}</p>}
        {!view ? (
          <p className="py-8 text-center text-[13px] text-slate-500">{loading ? "Checking your resume…" : "No result yet."}</p>
        ) : (
          <>
            <div className="flex items-center gap-4">
              <Ring score={view.score} />
              <div className="min-w-0 flex-1 space-y-2.5">
                {bars.map((b) => (
                  <div key={b.id} data-testid={`ats-bar-${b.id}`}>
                    <div className="flex justify-between text-[12px] font-semibold text-slate-700 dark:text-slate-200">
                      <span>{b.label}</span>
                      <span>{b.pct}%</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div className="h-full rounded-full" style={{ width: `${b.pct}%`, background: tone(b.pct / 100) }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 rounded-lg border border-slate-200 px-3 py-2 text-[12.5px] dark:border-slate-700">
              {jdEdit ? (
                <div>
                  <textarea
                    value={jd}
                    onChange={(e) => setJd(e.target.value)}
                    rows={5}
                    data-testid="ats-panel-jd"
                    placeholder="Paste the job description here"
                    className="w-full resize-y rounded-md border border-slate-300 p-2 text-[12.5px] outline-none focus:border-[#0f5f59] dark:border-slate-600 dark:bg-slate-900"
                  />
                  <div className="mt-1.5 flex justify-end gap-2">
                    <button type="button" className="text-[12px] font-semibold text-slate-500" onClick={() => setJdEdit(false)}>Cancel</button>
                    <button type="button" data-testid="ats-panel-jd-apply" className="rounded-md bg-[#0f5f59] px-2.5 py-1 text-[12px] font-semibold text-white" onClick={applyJd}>
                      Check against this job
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-slate-600 dark:text-slate-300">
                    {appliedJd ? (
                      <>Job description: <b className="text-slate-800 dark:text-slate-100">{jdTitle}</b></>
                    ) : (
                      <>Scored against {scoreAgainstLabel(view, false)}</>
                    )}
                  </span>
                  <button type="button" data-testid="ats-panel-jd-change" className="shrink-0 font-semibold text-[#0f5f59]" onClick={() => setJdEdit(true)}>
                    {appliedJd ? "Change" : "Add job"}
                  </button>
                </div>
              )}
            </div>

            {tab === "fixes" && (
              <>
                {openMissing.length > 0 && (
                  <section className="mt-4">
                    <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Missing keywords</h3>
                    <div className="mt-2 flex flex-wrap gap-1.5" data-testid="ats-panel-missing">
                      {openMissing.slice(0, 10).map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => addSkills([k])}
                          title={`Add ${k} to Skills`}
                          className="rounded-full bg-rose-50 px-2.5 py-1 text-[11.5px] font-semibold text-rose-700 hover:bg-rose-100"
                        >
                          {k}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      data-testid="ats-panel-addall"
                      onClick={() => addSkills(openMissing.slice(0, 10))}
                      className="mt-2 inline-flex items-center gap-1 text-[12px] font-semibold text-[#0f5f59] hover:underline"
                    >
                      <Plus size={13} /> Add all to Skills
                    </button>
                    <span className="text-[11.5px] text-slate-400"> · only skills you really have</span>
                  </section>
                )}
                <section className="mt-4">
                  <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Fix these first</h3>
                  {fixes.length === 0 ? (
                    <p className="mt-2 text-[12.5px] text-emerald-700">Nothing to fix. Nice work.</p>
                  ) : (
                    <ul className="mt-1 divide-y divide-slate-100 dark:divide-slate-800" data-testid="ats-panel-fixes">
                      {fixes.slice(0, 8).map((issue) => (
                        <li key={issue.id} className="flex items-center gap-2.5 py-2.5">
                          <span className={clsx("shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold", SEV_CLASS[issue.severity])}>{SEV_LABEL[issue.severity]}</span>
                          <span className="min-w-0 flex-1 text-[12.5px] leading-snug text-slate-700 dark:text-slate-200">{issue.title}</span>
                          {issue.section !== "general" && (
                            <button
                              type="button"
                              onClick={() => jump(issue)}
                              className="shrink-0 rounded-md border border-[#0f5f59]/40 px-2 py-1 text-[11.5px] font-semibold text-[#0f5f59] hover:bg-[#0f5f59]/5"
                            >
                              {actionLabel(issue)}
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </>
            )}

            {tab === "keywords" && (
              <section className="mt-4 space-y-3" data-testid="ats-panel-keywords">
                <div>
                  <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Matched ({view.keywords.matches.length || view.keywords.matched.length})</h3>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {(view.keywords.matches.length ? view.keywords.matches : view.keywords.matched.map((k) => ({ keyword: k, matchedAs: k, kind: "exact" as const }))).map((m) => (
                      <span
                        key={m.keyword}
                        title={m.kind === "exact" ? undefined : `Matched as ${m.matchedAs}`}
                        className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11.5px] font-semibold text-emerald-700"
                      >
                        {m.kind === "exact" ? m.keyword : `${m.keyword} ≈ ${m.matchedAs}`}
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Missing ({missing.length})</h3>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {missing.map((k) => {
                      const added = hasSkill(document, k);
                      return (
                        <button
                          key={k}
                          type="button"
                          disabled={added}
                          onClick={() => addSkills([k])}
                          className={clsx("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-semibold", added ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700 hover:bg-rose-100")}
                        >
                          {added ? <Check size={11} /> : <Plus size={11} />} {k}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>
            )}

            {tab === "plain" && (
              <section className="mt-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">What an ATS reads</h3>
                  <button type="button" onClick={() => void copyPlain()} className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#0f5f59]">
                    {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy"}
                  </button>
                </div>
                <pre className="mt-2 max-h-[420px] overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-[11.5px] leading-relaxed text-slate-700 dark:bg-slate-900 dark:text-slate-200" data-testid="ats-panel-plain">
                  {view.plainTextPreview || "(empty)"}
                </pre>
              </section>
            )}

            <p className="mt-4 text-[11.5px] text-slate-400">Re-checks a few seconds after you edit.</p>
          </>
        )}
      </div>
      {toast && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-lg bg-slate-900 px-3 py-2 text-[12px] font-medium text-white shadow-lg" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
