"use client";

/**
 * A3: Improve Text → "Tailor to a job". The user pastes a job description; the server (Gemini, light model)
 * proposes rewrites of existing lines plus guidance. Nothing is applied until the user accepts each change.
 * Loaded lazily from ImproveTextPanel.
 */
import { useMemo, useState } from "react";
import clsx from "clsx";
import { Lock } from "lucide-react";
import { ApiError, apiFetch } from "@/lib/api";
import { aiInfoLabel, isAiPaidOnly, openUpgrade, refreshAiAccess, useAiAccess, useAiInfo } from "@/lib/aiAccess";
import { applySuggestionToSection } from "@/lib/improveEngine";
import { useEditorStore } from "@/store/editorStore";
import type { ImproveSuggestion, ResumeSection } from "@/shared";

type Change = { id: string; sectionId: string; fieldPath: string; kind: "summary" | "bullet" | "project"; label: string; original: string; suggestion: string };
type Result = {
  source: "ai" | "fallback";
  changes: Change[];
  skillsToAdd: { sectionId: string | null; skills: string[] };
  missingKeywords: string[];
  tips: string[];
  scoreBefore: number;
  matchedCount: number;
  keywordTotal: number;
};
type Status = "accepted" | "rejected" | "stale";

const JD_MAX = 12_000;
const JD_KEY = (id: string) => `rb_ats_jd_${id}`;

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const plain = (s: unknown) =>
  String(s ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();

function fieldValue(section: ResumeSection | undefined, path: string): string | null {
  if (!section) return null;
  let cur: unknown = section;
  for (const key of path.replace(/\]/g, "").split(/\.|\[/)) {
    if (cur == null || typeof cur !== "object") return null;
    cur = (cur as Record<string, unknown>)[key];
  }
  return typeof cur === "string" ? cur : null;
}

export function JobTailor() {
  const doc = useEditorStore((s) => s.document);
  const updateSection = useEditorStore((s) => s.updateSection);
  const docId = doc?.id ?? "";
  const [jd, setJd] = useState(() => {
    try {
      return (docId && sessionStorage.getItem(JD_KEY(docId))) || "";
    } catch {
      return "";
    }
  });
  const { locked } = useAiAccess();
  const aiLabel = aiInfoLabel(useAiInfo());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [addedSkills, setAddedSkills] = useState<Set<string>>(() => new Set());
  const [after, setAfter] = useState<{ score: number; loading: boolean; error?: string } | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [cached, setCached] = useState(false);
  const over = Math.max(0, jd.trim().length - JD_MAX);

  const open = useMemo(() => (result ? result.changes.filter((c) => !status[c.id]) : []), [result, status]);

  async function run() {
    const text = jd.trim();
    if (!doc || loading) return;
    if (text.length < 80) {
      setError("Paste the full job description (at least a few lines).");
      return;
    }
    if (text.length > JD_MAX) {
      // BUG-1856: never cut the text silently and never spend a run on it.
      setError(`This job description is ${text.length.toLocaleString("en-US")} characters. The limit is 12,000. Shorten it by ${(text.length - JD_MAX).toLocaleString("en-US")} characters (the role, responsibilities and requirements are enough).`);
      return;
    }
    setLoading(true);
    setError(null);
    setAfter(null);
    try {
      sessionStorage.setItem(JD_KEY(doc.id), text);
    } catch {
      /* ignore */
    }
    try {
      window.dispatchEvent(new Event("rb-flush-fields"));
      const current = useEditorStore.getState().document ?? doc;
      const res = await apiFetch<{ result: Result; cached: boolean; remaining: number | null }>("/ai/jd-tailor", {
        method: "POST",
        body: JSON.stringify({ resumeId: current.id, jobDescription: text, content: current.content }),
      });
      setResult(res.result);
      setStatus({});
      setAddedSkills(new Set());
      setRemaining(typeof res.remaining === "number" ? res.remaining : null);
      setCached(Boolean(res.cached));
      refreshAiAccess();
    } catch (err) {
      if (isAiPaidOnly(err)) {
        setError(null);
        return;
      }
      const body = err instanceof ApiError ? (err.body as { result?: Result; error?: unknown; remaining?: unknown } | undefined) : undefined;
      if (body?.result) setResult(body.result);
      if (typeof body?.remaining === "number") setRemaining(body.remaining);
      // BUG-1855: show the server's own words for every error code (apiFetch shortens long ones to "Request failed (N)").
      const serverMessage = typeof body?.error === "string" && body.error !== "Internal Server Error" ? body.error.slice(0, 400) : null;
      if (err instanceof ApiError && err.status === 401) setError("Sign in again to use AI tailoring.");
      else if (err instanceof ApiError && err.status < 500 && serverMessage) setError(serverMessage);
      else if (err instanceof ApiError && err.status < 500) setError(`${err.message}. Please try again.`);
      else setError("AI tailoring is not available right now. Please try again in a minute.");
    } finally {
      setLoading(false);
    }
  }

  function accept(c: Change) {
    const state = useEditorStore.getState().document;
    const section = state?.content.sections.find((s) => s.id === c.sectionId);
    const current = fieldValue(section, c.fieldPath);
    if (current === null || plain(current) !== c.original) {
      setStatus((p) => ({ ...p, [c.id]: "stale" }));
      return;
    }
    const s: ImproveSuggestion = {
      id: `jd-${c.id}`,
      category: "wording",
      severity: "info",
      original: current,
      suggestion: escapeHtml(c.suggestion),
      reason: "Tailored to the job description",
      sectionId: c.sectionId,
      fieldPath: c.fieldPath,
    };
    updateSection(c.sectionId, (sec) => applySuggestionToSection(sec, s));
    setStatus((p) => ({ ...p, [c.id]: "accepted" }));
  }

  function addSkill(skill: string) {
    const sid = result?.skillsToAdd.sectionId;
    if (!sid) return;
    updateSection(sid, (sec) => {
      if (sec.type !== "skills") return sec;
      const exists = sec.categories.some((cat) => cat.skills.some((k) => plain(k).toLowerCase() === skill.toLowerCase()));
      if (exists) return sec;
      if (!sec.categories.length) return { ...sec, categories: [{ id: `cat_${Date.now().toString(36)}`, name: "Skills", skills: [skill] }] };
      const [first, ...rest] = sec.categories;
      return { ...sec, categories: [{ ...first, skills: [...first.skills, skill] }, ...rest] };
    });
    setAddedSkills((p) => new Set(p).add(skill));
  }

  async function recheck() {
    const current = useEditorStore.getState().document;
    if (!current) return;
    setAfter({ score: after?.score ?? 0, loading: true });
    try {
      const res = await apiFetch<{ result: { score: number } }>("/ats/analyze", {
        method: "POST",
        body: JSON.stringify({ resumeId: current.id, resume: { content: current.content }, jobDescription: jd.trim() }),
      });
      setAfter({ score: res.result.score, loading: false });
    } catch (err) {
      setAfter({ score: 0, loading: false, error: err instanceof ApiError && err.status === 429 ? "Too many checks. Wait a minute." : "The ATS check failed. Try again." });
    }
  }

  const acceptedCount = Object.values(status).filter((s) => s === "accepted").length + addedSkills.size;

  if (locked) {
    return (
      <section data-testid="jd-tailor" data-ai-locked="true" className="rb-studio mb-4 rounded-xl border border-[#e6dfc8] bg-[#fffaf0] p-3">
        <h3 className="flex items-center gap-2 text-[13px] font-semibold text-[#7a5a14]">
          Tailor to a job (AI)
          <span data-testid="ai-pro-badge" className="inline-flex items-center gap-1 rounded-full bg-[#7a5a14] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
            <Lock size={10} aria-hidden="true" /> Pro
          </span>
        </h3>
        {aiLabel && (
          <p data-testid="ai-allowance" className="mt-1 text-[11px] font-semibold text-[#4a5560]">{aiLabel}</p>
        )}
        <p className="mt-1 text-[11.5px] leading-snug text-[#5b6470]">
          AI tailoring is part of the Pro plan. Your free tools still work: the ATS checker and the rule-based tips.
        </p>
        <button
          type="button"
          data-testid="jd-upgrade"
          onClick={openUpgrade}
          className="mt-2 w-full rounded-lg bg-[#7a5a14] px-3 py-2.5 text-[13px] font-semibold text-white transition hover:bg-[#654a0f]"
        >
          Upgrade to use AI
        </button>
      </section>
    );
  }

  return (
    <section data-testid="jd-tailor" className="rb-studio mb-4 rounded-xl border border-[#d9e8df] bg-[#f6fbf8] p-3">
      <h3 className="text-[13px] font-semibold text-[#2f6b4f]">Tailor to a job (AI)</h3>
      <p className="mt-0.5 text-[11.5px] leading-snug text-[#5b6470]">
        Paste the job post. We suggest changes to your own lines. You accept or reject each one.
      </p>
      {aiLabel && (
        <p data-testid="ai-allowance" className="mt-1 text-[11px] font-semibold text-[#4a5560]">{aiLabel}</p>
      )}

      <textarea
        data-testid="jd-input"
        value={jd}
        aria-invalid={over > 0}
        aria-describedby="jd-count"
        onChange={(e) => setJd(e.target.value)}
        rows={5}
        placeholder="Paste the full job description here…"
        aria-label="Job description"
        className="mt-2 w-full resize-y rounded-lg border border-[#d8dee6] bg-white px-2.5 py-2 text-[12.5px] text-[#2b313a] outline-none focus:border-[#5aaa7a] focus:ring-2 focus:ring-[#5aaa7a]/20"
      />
      <div className="mt-1 flex items-center justify-between gap-2 text-[10.5px] text-[#626b76]">
        <span id="jd-count" data-testid="jd-count" className={over > 0 ? "font-semibold text-red-700" : ""}>
          {jd.trim().length.toLocaleString("en-US")} / 12,000
        </span>
        {remaining !== null && (
          <span data-testid="jd-remaining">
            {remaining} AI run{remaining === 1 ? "" : "s"} left today{cached ? " (this one was free)" : ""}
          </span>
        )}
      </div>
      {over > 0 && (
        <p data-testid="jd-over" role="alert" className="mt-1 rounded-md bg-red-50 px-2 py-1.5 text-[11px] leading-snug text-red-700">
          {over.toLocaleString("en-US")} characters too long. Remove some text (keep the role, responsibilities and requirements). Nothing is cut for you and no run is used.
        </p>
      )}
      <button
        type="button"
        data-testid="jd-run"
        onClick={run}
        disabled={loading || !doc || over > 0}
        className="mt-2 w-full rounded-lg bg-[#2f7a53] px-3 py-2.5 text-[13px] font-semibold text-white transition hover:bg-[#256944] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading ? "Reading the job…" : result ? "Tailor again" : "Tailor with AI"}
      </button>
      {error && (
        <p role="alert" data-testid="jd-error" className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11.5px] text-amber-800">
          {error}
        </p>
      )}

      {result && (
        <div className="mt-3 space-y-3" data-testid="jd-result">
          <div className="rounded-lg bg-white px-2.5 py-2 text-[12px] text-[#3a414a] shadow-sm">
            <span className="font-semibold">ATS match now: {result.scoreBefore}/100</span>
            {result.keywordTotal > 0 && (
              <span className="text-[#6b7280]">
                {" "}
                · {result.matchedCount} of {result.keywordTotal} job keywords
              </span>
            )}
            {result.source === "fallback" && (
              <p className="mt-1 text-[11px] text-[#8b6b1f]" data-testid="jd-fallback">
                AI suggestions are not available right now, so this is guidance from our checker.
              </p>
            )}
          </div>

          {result.changes.length > 0 && (
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <h4 className="text-[11px] font-bold uppercase tracking-wide text-[#4b5563]">Suggested changes</h4>
                {open.length > 1 && (
                  <button type="button" data-testid="jd-accept-all" onClick={() => open.forEach(accept)} className="text-[11px] font-semibold text-[#2f6b4f] hover:underline">
                    Accept all ({open.length})
                  </button>
                )}
              </div>
              <ul className="space-y-2">
                {result.changes.map((c) => {
                  const st = status[c.id];
                  return (
                    <li key={c.id} data-testid={`jd-change-${c.id}`} className={clsx("rounded-lg border bg-white p-2.5", st === "accepted" ? "border-[#5aaa7a]" : "border-[#e4e7ec]", st === "rejected" && "opacity-60")}>
                      <p className="text-[10.5px] font-medium text-[#6b5b95]">{c.label}</p>
                      <p className="mt-1 text-[12px] text-[#626b76] line-through decoration-[#c5cbd3]">{c.original}</p>
                      <p className="mt-0.5 text-[12.5px] font-medium text-[#2b313a]">{c.suggestion}</p>
                      <div className="mt-2 flex items-center gap-2">
                        {!st && (
                          <>
                            <button type="button" data-testid={`jd-accept-${c.id}`} onClick={() => accept(c)} className="rounded-md bg-[#2f7a53] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#256944]">
                              Accept
                            </button>
                            <button type="button" data-testid={`jd-reject-${c.id}`} onClick={() => setStatus((p) => ({ ...p, [c.id]: "rejected" }))} className="rounded-md border border-[#d8dee6] px-2.5 py-1 text-[11px] font-semibold text-[#4b5563] hover:bg-[#f5f6f8]">
                              Reject
                            </button>
                          </>
                        )}
                        {st === "accepted" && <span className="text-[11px] font-semibold text-[#2f6b4f]">✓ Applied · undo with ↶</span>}
                        {st === "rejected" && <span className="text-[11px] text-[#6b7280]">Rejected</span>}
                        {st === "stale" && <span className="text-[11px] text-amber-700">This line changed since. Tailor again to get a fresh suggestion.</span>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {result.skillsToAdd.skills.length > 0 && (
            <div>
              <h4 className="text-[11px] font-bold uppercase tracking-wide text-[#4b5563]">Skills you already show, not in Skills yet</h4>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {result.skillsToAdd.skills.map((k) => {
                  const added = addedSkills.has(k);
                  return (
                    <button
                      key={k}
                      type="button"
                      data-testid="jd-skill"
                      disabled={added}
                      onClick={() => addSkill(k)}
                      className={clsx("rounded-full border px-2.5 py-1 text-[11.5px] font-semibold", added ? "border-[#5aaa7a] bg-[#eaf6ef] text-[#2f6b4f]" : "border-[#cfe3d7] bg-white text-[#2f6b4f] hover:bg-[#eaf6ef]")}
                    >
                      {added ? `✓ ${k}` : `+ ${k}`}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {result.missingKeywords.length > 0 && (
            <div>
              <h4 className="text-[11px] font-bold uppercase tracking-wide text-[#4b5563]">The job asks for (add only if true)</h4>
              <div className="mt-1.5 flex flex-wrap gap-1.5" data-testid="jd-missing">
                {result.missingKeywords.map((k) => (
                  <span key={k} className="rounded-full border border-[#f1d9a8] bg-[#fff8eb] px-2.5 py-1 text-[11.5px] text-[#8b5a12]">
                    {k}
                  </span>
                ))}
              </div>
            </div>
          )}

          {result.tips.length > 0 && (
            <h4 className="-mb-2 text-[11px] font-bold uppercase tracking-wide text-[#4b5563]">Ideas from the job post (add only if true)</h4>
          )}
          {result.tips.length > 0 && (
            <ul className="list-disc space-y-1 pl-4 text-[11.5px] leading-snug text-[#4b5563]" data-testid="jd-tips">
              {result.tips.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}

          <div className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-2 shadow-sm">
            <span className="text-[12px] text-[#3a414a]">
              {after && !after.loading && !after.error ? (
                <span data-testid="jd-after-score">
                  ATS match after changes: <b>{after.score}/100</b>
                </span>
              ) : after?.error ? (
                <span className="text-amber-700">{after.error}</span>
              ) : (
                `${acceptedCount} change${acceptedCount === 1 ? "" : "s"} applied`
              )}
            </span>
            <button
              type="button"
              data-testid="jd-recheck"
              onClick={recheck}
              disabled={after?.loading}
              className="shrink-0 rounded-md border border-[#cfe3d7] px-2.5 py-1 text-[11px] font-semibold text-[#2f6b4f] hover:bg-[#eaf6ef] disabled:opacity-60"
            >
              {after?.loading ? "Checking…" : "Re-check ATS"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
