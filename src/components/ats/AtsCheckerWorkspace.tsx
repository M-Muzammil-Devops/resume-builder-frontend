"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, FileText, Loader2, ScanSearch, Sparkles, Target, Upload, XCircle } from "lucide-react";
import { ApiError, apiFetch, getToken } from "@/lib/api";
import { jobDescriptionRejection } from "@/lib/atsEngine";
import type { AdvancedAts } from "@/lib/atsAdvanced";
import { ATS_DAILY_LIMIT, buildAtsReport, checksLeft, recordCheck, scoreTone, userLabel, type AtsReport, type ReportCheck, type Status } from "@/lib/atsChecker";
import { textToResumeContent } from "@/lib/atsParseText";
import { ATS_MAX_BYTES, AtsFileError, extractResumeText, type ExtractedResume } from "@/lib/atsUpload";
import { UserWorkspace, WorkspaceHeader } from "@/components/dashboard/UserDashboardShell";
import { cx, timeAgo } from "@/components/dashboard/format";
import w from "@/components/dashboard/Workspace.module.css";
import a from "./AtsPage.module.css";

type ResumeRow = { id: string; title: string; isComplete: boolean; updatedAt?: string };
type Source = "resume" | "upload";
type Done = { report: AtsReport; plain: string; source: Source; resumeId?: string; label: string; jd: boolean };

const ICON: Record<Status, typeof CheckCircle2> = { ok: CheckCircle2, warn: AlertTriangle, bad: XCircle };

function Ring({ score }: { score: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className={a.ring} role="img" aria-label={`ATS score ${score} out of 100`}>
      <svg viewBox="0 0 120 120" width="150" height="150" aria-hidden="true">
        <circle cx="60" cy="60" r={r} fill="none" strokeWidth="11" className={a.ringTrack} />
        <circle cx="60" cy="60" r={r} fill="none" strokeWidth="11" strokeLinecap="round" className={cx(a.ringArc, a[scoreTone(score)])} strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} transform="rotate(-90 60 60)" />
      </svg>
      <div className={a.ringNum}>
        <b>{score}</b>
        <span>out of 100</span>
      </div>
    </div>
  );
}

function Checks({ items }: { items: ReportCheck[] }) {
  return (
    <ul className={a.checks}>
      {items.map((c) => {
        const Icon = ICON[c.status];
        return (
          <li key={c.id} className={a[`st_${c.status}`]}>
            <Icon size={16} aria-hidden="true" />
            <span>
              <b>{c.label}</b>
              <small>{c.detail}</small>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function AtsCheckerView() {
  const [source, setSource] = useState<Source>("resume");
  const [resumes, setResumes] = useState<ResumeRow[] | null>(null);
  const [resumeId, setResumeId] = useState("");
  const [file, setFile] = useState<ExtractedResume | null>(null);
  const [reading, setReading] = useState(false);
  const [drag, setDrag] = useState(false);
  const [jd, setJd] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [left, setLeft] = useState(ATS_DAILY_LIMIT);
  const user = useRef("anon");
  const input = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);

  useEffect(() => {
    user.current = userLabel(getToken());
    setLeft(checksLeft(localStorage, user.current));
    let alive = true;
    apiFetch<{ resumes: ResumeRow[] }>("/resumes", { cache: "no-store" })
      .then((r) => {
        if (!alive) return;
        setResumes(r.resumes);
        const want = new URLSearchParams(window.location.search).get("resume");
        const pick = r.resumes.find((x) => x.id === want) ?? r.resumes[0];
        if (pick) setResumeId(pick.id);
        else setSource("upload");
      })
      .catch(() => alive && setResumes([]));
    return () => {
      alive = false;
    };
  }, []);

  const selected = useMemo(() => resumes?.find((r) => r.id === resumeId) ?? null, [resumes, resumeId]);

  const pickFile = useCallback(async (f: File | undefined | null) => {
    if (!f) return;
    setError(null);
    setFile(null);
    setReading(true);
    try {
      setFile(await extractResumeText(f));
    } catch (err) {
      setError(err instanceof AtsFileError ? err.message : "This file could not be read. Try another PDF or DOCX.");
    } finally {
      setReading(false);
    }
  }, []);

  const ready = source === "resume" ? !!selected : !!file;
  const text = jd.trim();

  async function run() {
    setError(null);
    if (!ready) return setError(source === "resume" ? "Choose a resume first." : "Upload a PDF or DOCX first.");
    if (text) {
      const rejection = jobDescriptionRejection(text);
      if (rejection) return setError(rejection);
    }
    if (checksLeft(localStorage, user.current) <= 0) return setError(`You used all ${ATS_DAILY_LIMIT} checks for today. They reset tomorrow.`);
    setBusy(true);
    try {
      const body =
        source === "resume"
          ? { resumeId: selected!.id, jobDescription: text || undefined }
          : { resume: { content: textToResumeContent(file!.text) }, jobDescription: text || undefined };
      const res = await apiFetch<{ result: AdvancedAts }>("/ats/analyze", { method: "POST", body: JSON.stringify(body) });
      recordCheck(localStorage, user.current);
      setLeft(checksLeft(localStorage, user.current));
      setDone({
        report: buildAtsReport(res.result, { jd: text, resumeText: source === "upload" ? file!.text : res.result.plainTextPreview }),
        plain: res.result.plainTextPreview,
        source,
        resumeId: source === "resume" ? selected!.id : undefined,
        label: source === "resume" ? selected!.title : file!.name,
        jd: !!text,
      });
      window.setTimeout(() => results.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) setError("Too many checks in a minute. Wait a moment and try again.");
      else if (err instanceof ApiError && err.status === 401) setError("Sign in again to run a check.");
      else setError(err instanceof Error ? err.message : "The check failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const rep = done?.report;
  const tone = rep ? scoreTone(rep.score) : "mid";

  return (
    <>
      <WorkspaceHeader
        icon={<Target size={22} />}
        title="ATS Checker"
        sub="See how a recruiter system reads your resume for a specific job."
        actions={<span className={a.limit} aria-live="polite">{left} of {ATS_DAILY_LIMIT} free checks left today</span>}
      />
      <div className={a.layout}>
        <div className={a.col}>
          <section className={w.panel} aria-labelledby="ats-step1">
            <h2 id="ats-step1">1 · Choose your resume</h2>
            <div className={a.seg} role="tablist" aria-label="Resume source">
              <button type="button" role="tab" aria-selected={source === "resume"} className={cx(a.segBtn, source === "resume" && a.segOn)} onClick={() => setSource("resume")}>My resumes</button>
              <button type="button" role="tab" aria-selected={source === "upload"} className={cx(a.segBtn, source === "upload" && a.segOn)} onClick={() => setSource("upload")}>Upload PDF / DOCX</button>
            </div>
            {source === "resume" ? (
              resumes === null ? (
                <div className={a.hint}>Loading your resumes…</div>
              ) : resumes.length ? (
                <label className={w.field}>
                  <span className={a.sr}>Resume</span>
                  <select className={w.select} value={resumeId} onChange={(e) => setResumeId(e.target.value)}>
                    {resumes.map((r) => (
                      <option key={r.id} value={r.id}>{r.title || "Untitled resume"}{r.updatedAt ? ` · ${timeAgo(r.updatedAt)}` : ""}</option>
                    ))}
                  </select>
                </label>
              ) : (
                <div className={a.hint}>You have no CVotter resumes yet. <Link href="/user/templates">Start from a template</Link> or upload a file.</div>
              )
            ) : (
              <>
                <div
                  className={cx(a.drop, drag && a.dropOn)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDrag(true);
                  }}
                  onDragLeave={() => setDrag(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDrag(false);
                    void pickFile(e.dataTransfer.files?.[0]);
                  }}
                >
                  <input ref={input} type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className={a.sr} aria-label="Upload a PDF or DOCX resume" onChange={(e) => { void pickFile(e.target.files?.[0]); e.target.value = ""; }} />
                  <button type="button" className={a.dropBtn} onClick={() => input.current?.click()} disabled={reading}>
                    {reading ? <Loader2 size={20} className={a.spin} aria-hidden="true" /> : <Upload size={20} aria-hidden="true" />}
                    <b>{reading ? "Reading your file…" : file ? file.name : "Drop a file here or browse"}</b>
                    <small>{file ? `${file.kind.toUpperCase()} · ${file.chars.toLocaleString()} characters read` : `PDF or DOCX, up to ${ATS_MAX_BYTES / 1024 / 1024} MB`}</small>
                  </button>
                </div>
                <p className={a.hint}>Your file is read in this browser and is not saved. For uploads we rebuild the sections from the text, so the score is an estimate.</p>
              </>
            )}
          </section>

          <section className={w.panel} aria-labelledby="ats-step2">
            <h2 id="ats-step2">2 · Paste the job description</h2>
            <p className={w.panelSub}>Optional, but it unlocks the keyword match for this exact job.</p>
            <label className={w.field}>
              <span className={a.sr}>Job description</span>
              <textarea className={cx(w.textarea, a.jd)} value={jd} maxLength={20000} onChange={(e) => setJd(e.target.value)} placeholder="Paste the full job posting here…" />
            </label>
            <div className={a.meta}>
              <span>{jd.trim() ? `${jd.trim().length.toLocaleString()} characters` : "No job description: we compare against your role"}</span>
              {jd && <button type="button" className={a.link} onClick={() => setJd("")}>Clear</button>}
            </div>
            {error && <div className={cx(w.msg, w.msgErr)} role="alert">{error}</div>}
            <button type="button" className={a.primary} onClick={() => void run()} disabled={busy || reading || !ready}>
              {busy ? <Loader2 size={16} className={a.spin} aria-hidden="true" /> : <ScanSearch size={16} aria-hidden="true" />}
              {busy ? "Checking…" : "Check my resume"}
            </button>
          </section>
        </div>

        <div className={a.col} ref={results} aria-live="polite">
          {!rep ? (
            <section className={cx(w.panel, a.placeholder)}>
              <Target size={34} aria-hidden="true" />
              <h2>Your score will appear here</h2>
              <p>You get a score out of 100, the keywords you match and miss, format and section checks, and the fixes to make first.</p>
            </section>
          ) : (
            <>
              <section className={w.panel} aria-labelledby="ats-score">
                <h2 id="ats-score">Your ATS job-match score · <span className={cx(a.grade, a[tone])}>{rep.grade}</span></h2>
                <p className={w.panelSub}>{done?.label} · scored against {rep.against}. This is a job-match score, not the readiness score on your dashboard.</p>
                <div className={a.scoreRow}>
                  <Ring score={rep.score} />
                  <div className={a.bars}>
                    {rep.bars.map((b) => (
                      <div key={b.id}>
                        <div className={a.barTop}><b>{b.label}</b><span>{b.pct}%</span></div>
                        <div className={a.bar} role="progressbar" aria-label={b.label} aria-valuenow={b.pct} aria-valuemin={0} aria-valuemax={100}>
                          <i className={a[b.pct >= 75 ? "good" : b.pct >= 55 ? "mid" : "low"]} style={{ width: `${b.pct}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className={a.boards}>
                  {rep.boards.map((b) => (
                    <div key={b.board} title={b.reason}>
                      <small>{b.label}</small>
                      <b className={a[`bd_${b.status}`]}>{b.status === "pass" ? "Pass" : b.status === "warn" ? "Warn" : "Fail"}</b>
                    </div>
                  ))}
                </div>
              </section>

              <div className={a.two}>
                <section className={w.panel}>
                  <h2>Keywords · {rep.found.length} of {rep.found.length + rep.missing.length} matched</h2>
                  <div className={a.chipsLbl}>Found in your resume</div>
                  <div className={a.chips}>{rep.found.length ? rep.found.map((k) => <span key={k} className={a.chipOk}>{k}</span>) : <small className={a.muted}>None yet</small>}</div>
                  <div className={a.chipsLbl}>Missing from your resume</div>
                  <div className={a.chips}>{rep.missing.length ? rep.missing.map((k) => <span key={k} className={cx(a.chipBad, rep.missingRequired.includes(k) && a.chipReq)} title={rep.missingRequired.includes(k) ? "Required in the job description" : "Nice to have"}>{k}</span>) : <small className={a.muted}>Nothing missing</small>}</div>
                </section>
                <section className={w.panel}>
                  <h2>Format checks</h2>
                  <Checks items={rep.formatChecks} />
                </section>
              </div>

              <section className={w.panel}>
                <h2>Section checks</h2>
                <Checks items={rep.sectionChecks} />
              </section>

              <section className={w.panel} aria-labelledby="ats-fixes">
                <h2 id="ats-fixes">Top fixes · do these first</h2>
                {rep.fixes.length ? (
                  <ol className={a.fixes}>
                    {rep.fixes.map((f) => (
                      <li key={f.id}>
                        <span className={cx(a.sev, a[`sev_${f.severity}`])}>{f.severity}</span>
                        <span className={a.fixTxt}>
                          <b>{f.title}</b>
                          <small>{f.detail}</small>
                          {f.suggestedFix && <small className={a.sugg}><Sparkles size={12} aria-hidden="true" /> {f.suggestedFix}</small>}
                        </span>
                        {done?.resumeId && <Link className={a.open} href={`/user/editor/${encodeURIComponent(done.resumeId)}`}>Open in editor</Link>}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <div className={cx(w.msg, w.msgOk)}>No fixes needed. This resume reads cleanly.</div>
                )}
                {done?.source === "upload" && (
                  <div className={a.upsell}>
                    <FileText size={16} aria-hidden="true" />
                    <span>Want these fixed faster? Rebuild this resume in CVotter with an ATS-safe template.</span>
                    <Link className={a.open} href="/user/templates">Browse templates</Link>
                  </div>
                )}
              </section>

              <details className={cx(w.panel, a.plain)}>
                <summary><ChevronDown size={16} aria-hidden="true" /> What an ATS reads (plain text)</summary>
                <pre>{done?.plain}</pre>
              </details>
            </>
          )}
        </div>
      </div>
    </>
  );
}

export function AtsCheckerWorkspace() {
  return (
    <UserWorkspace active="ats">
      <AtsCheckerView />
    </UserWorkspace>
  );
}
