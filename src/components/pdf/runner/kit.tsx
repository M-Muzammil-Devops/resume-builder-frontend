"use client";

import { setToolStatus } from "../toolStatus";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CheckCircle2, Crown, Download, FileText, FileUp, Loader2, RotateCcw, UserPlus, X } from "lucide-react";
import { useDialogFocus } from "@/hooks/useDialogFocus";
import { useEscapeClose } from "@/hooks/useEscapeClose";
import { findPdfTool, pdfToolHref, PDF_TOOLS } from "@/components/nav/tools";
import { downloadBytes, PdfToolError } from "@/lib/pdf/client";
import { failTask, fetchPdfLimits, formatBytes, planName, limitHitFrom, precheck, startTask, type LimitHit, type PdfLimits, type ToolLimit } from "@/lib/pdf/limits";
import type { OutFile } from "@/lib/pdf/zip";
import { handOff, outputLabel, takeHandOff } from "@/lib/pdf/handoff";
import { ToolIcon } from "../ToolIcon";
import { isGuestSession } from "@/lib/pdf/guest";
import { useRunnerMode } from "./mode";
import s from "./Runner.module.css";

export const cx = (...n: Array<string | false | null | undefined>) => n.filter(Boolean).join(" ");

// ---------------------------------------------------------------- limits

/** Counts before a task started; after it finishes the counter shows at least one more (BUG-1868). */
export type TaskCounts = { daily?: number; hour?: number };
type Floor = TaskCounts & { until: number };

function applyFloor(l: PdfLimits, slug: string, f: Floor): PdfLimits {
  const next: PdfLimits = { ...l, daily: l.daily ? { ...l.daily } : l.daily, tools: { ...l.tools } };
  if (next.daily && f.daily !== undefined && next.daily.used < f.daily) {
    next.daily.used = f.daily;
    if (next.daily.remaining !== undefined) next.daily.remaining = Math.max(0, next.daily.limit - f.daily);
  }
  const t = next.tools[slug];
  if (t && f.hour !== undefined && t.usedThisHour < f.hour) next.tools[slug] = { ...t, usedThisHour: f.hour };
  return next;
}

export function useToolLimits(slug: string) {
  const [limits, setLimits] = useState<PdfLimits | null>(null);
  const [error, setError] = useState<string | null>(null);
  const floor = useRef<Floor | null>(null);
  const reload = useCallback(async (fresh = false, doneFrom?: TaskCounts) => {
    // BUG-1868: a task just finished. Show it at once (the server can record a task a moment after the file is back),
    // then ask the server again now and shortly after; a reply that is still behind never lowers the count.
    if (doneFrom) {
      floor.current = {
        daily: doneFrom.daily !== undefined ? doneFrom.daily + 1 : undefined,
        hour: doneFrom.hour !== undefined ? doneFrom.hour + 1 : undefined,
        until: Date.now() + 30_000,
      };
      const f = floor.current;
      setLimits((prev) => (prev ? applyFloor(prev, slug, f) : prev));
      window.setTimeout(() => {
        fetchPdfLimits(true)
          .then((l) => {
            const g = floor.current;
            setLimits(g && Date.now() < g.until ? applyFloor(l, slug, g) : l);
          })
          .catch(() => undefined);
      }, 2000);
    }
    try {
      let l = await fetchPdfLimits(fresh);
      const f = floor.current;
      if (f && Date.now() < f.until) l = applyFloor(l, slug, f);
      else floor.current = null;
      setLimits(l);
      setToolStatus(l.tools); // BUG-1517: the signed-in limits carry the same on/off states
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your plan limits.");
    }
  }, [slug]);
  useEffect(() => {
    const t = window.setTimeout(() => void reload(), 0);
    return () => window.clearTimeout(t);
  }, [reload]);
  return { limits, tool: limits?.tools[slug] ?? null, error, reload };
}

/** "Free plan: files up to 25 MB · 10 files per task · 7 of 10 tasks left this hour". */
export function LimitLine({ plan, t, multi, daily }: { plan: PdfLimits["plan"] | undefined; t: ToolLimit | null; multi: boolean; daily?: PdfLimits["daily"] }) {
  if (!t || !plan) return <p className={s.limits}>&nbsp;</p>;
  const parts = [`files up to ${t.maxMb} MB`];
  if (multi) parts.push(`${t.maxFiles} files per task`);
  // Free accounts and guests have a daily count across all tools; otherwise the hourly count per tool.
  if (daily && daily.limit > 0) parts.push(`${Math.max(0, daily.limit - daily.used)} of ${daily.limit} tasks left today`);
  else if (t.perHour > 0) parts.push(`${Math.max(0, t.perHour - t.usedThisHour)} of ${t.perHour} tasks left this hour`);
  else parts.push("no hourly limit");
  return (
    <p className={s.limits} data-testid="pdf-limits">
      <span className={cx(s.planChip, plan !== "free" && plan !== "guest" && s.planPro)}>{plan === "guest" ? "Free · no sign-up" : planName(plan)}</span> {parts.join(" · ")}
    </p>
  );
}

// ---------------------------------------------------------------- dropzone

export function Dropzone({
  accept,
  multiple,
  label,
  hint,
  onFiles,
  compact,
}: {
  accept: string;
  multiple: boolean;
  label: string;
  hint?: string;
  onFiles: (files: File[]) => void;
  compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [rejected, setRejected] = useState<string | null>(null);
  const exts = accept.split(",").map((x) => x.trim().toLowerCase());
  const ok = (f: File) => exts.some((e) => (e.startsWith(".") ? f.name.toLowerCase().endsWith(e) : e.endsWith("/*") ? f.type.startsWith(e.slice(0, -1)) : f.type === e));
  const take = (list: FileList | File[] | null) => {
    if (!list?.length) return;
    const all = [...list];
    const files = all.filter(ok);
    // BUG-1645: say why a picked file was ignored (same copy as the API's 415).
    const bad = all.filter((f) => !ok(f));
    const shown = exts.filter((e) => e.startsWith(".")).slice(0, 4);
    setRejected(bad.length ? `"${bad[0].name}" can't be used here. Choose a ${shown.length ? shown.join(", ") : "supported"} file.` : null);
    if (files.length) onFiles(multiple ? files : files.slice(0, 1));
  };
  // BUG-1690: a file handed over by "Continue with" on the previous tool.
  const onFilesRef = useRef(onFiles);
  useEffect(() => {
    onFilesRef.current = onFiles;
  });
  useEffect(() => {
    if (compact) return;
    const f = takeHandOff(accept);
    if (f) onFilesRef.current([f]);
  }, [accept, compact]);
  return (
    <div
      className={cx(s.drop, over && s.dropOver, compact && s.dropCompact)}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer.files);
      }}
    >
      <button type="button" className={cx(s.btnBig, compact && s.btnSmall)} onClick={() => input.current?.click()}>
        <FileUp size={compact ? 16 : 20} aria-hidden="true" /> {label}
      </button>
      {!compact && <p className={s.dropHint}>or drop {multiple ? "files" : "a file"} here</p>}
      {hint && !compact && <p className={s.dropSub}>{hint}</p>}
      {rejected && (
        <p className={s.dropErr} role="alert" data-testid="pdf-rejected">
          {rejected}
        </p>
      )}
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        hidden
        onChange={(e) => {
          take(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}

// ---------------------------------------------------------------- upload checks

/**
 * BUG-1518: plan limits (file size, files per task) checked as soon as files are picked, not only on the
 * action button. The hourly limit is still checked when the task runs.
 */
export function uploadHit(limits: PdfLimits | null, slug: string, files: Array<{ size: number }>): LimitHit | null {
  if (!limits) return null;
  const hit = precheck(limits, slug, files);
  return hit && (hit.reason === "file_size" || hit.reason === "files") ? hit : null;
}

/** Names of picked images the browser cannot decode (checked on upload). */
export async function undecodableImages(files: File[]): Promise<string[]> {
  const bad: string[] = [];
  for (const f of files) {
    if (!f.type.startsWith("image/") && !/\.(jpe?g|png|webp|gif|bmp|avif|heic)$/i.test(f.name)) continue;
    try {
      const bmp = await createImageBitmap(f);
      bmp.close();
    } catch {
      bad.push(f.name);
    }
  }
  return bad;
}

// ---------------------------------------------------------------- task runner

export type TaskState =
  | { phase: "idle" }
  | { phase: "working"; note: string; progress?: number }
  | { phase: "done"; file: OutFile; count: number; note?: string }
  | { phase: "error"; message: string };

/**
 * One task: client pre-check, server check + record (POST /pdf-tools/usage), then the work.
 * A plan limit opens the Upgrade popup instead of running.
 */
export function useTask(slug: string, limits: PdfLimits | null, reloadLimits: (fresh?: boolean, doneFrom?: TaskCounts) => Promise<void>) {
  const [state, setState] = useState<TaskState>({ phase: "idle" });
  const [hit, setHit] = useState<LimitHit | null>(null);
  const busy = useRef(false);

  const run = useCallback(
    async (
      files: Array<{ size: number }>,
      work: (progress: (note: string, p?: number) => void) => Promise<{ file: OutFile; count: number; note?: string }>,
      opts?: { serverRecords?: boolean; feature?: "edit-text"; before?: () => Promise<void> }
    ) => {
      if (busy.current) return;
      busy.current = true;
      let taskId: string | null = null;
      // counts before this task (the start call below can change the cached copy in place)
      const before: TaskCounts = { daily: limits?.daily?.used, hour: limits?.tools[slug]?.usedThisHour };
      try {
        if (limits) {
          const pre = precheck(limits, slug, files, opts?.feature);
          if (pre) {
            if (pre.reason === "unavailable") setState({ phase: "error", message: pre.message });
            else setHit(pre);
            return;
          }
        }
        setState({ phase: "working", note: "Checking your plan…" });
        // a check that can refuse the task before it is counted (e.g. the Urdu text shaper did not load)
        if (opts?.before) await opts.before();
        // Server tools check + record the task on the upload itself.
        // Signed out: every task (server tools too) starts with the guest start call (bot check, daily quota, upload grant).
        const blocked = opts?.serverRecords && !isGuestSession() ? null : await startTask(slug, files, opts?.feature, (id) => (taskId = id));
        if (blocked) {
          setState({ phase: "idle" });
          if (blocked.reason === "unavailable" || blocked.reason === "other") setState({ phase: "error", message: blocked.message });
          else setHit(blocked);
          void reloadLimits(true);
          return;
        }
        setState({ phase: "working", note: "Working on your file…" });
        const out = await work((note, progress) => setState({ phase: "working", note, progress }));
        setState({ phase: "done", ...out });
        void reloadLimits(true, before);
      } catch (err) {
        const hitErr = limitHitFrom(err);
        if (hitErr && hitErr.reason !== "unavailable" && hitErr.reason !== "other") {
          setState({ phase: "idle" });
          setHit(hitErr);
          void reloadLimits(true);
          return;
        }
        // BUG-1646: the work failed after the task was recorded: give the slot back
        if (taskId) {
          await failTask(slug, taskId);
          void reloadLimits(true);
        }
        const message =
          err instanceof PdfToolError || err instanceof Error ? err.message || "Something went wrong." : "Something went wrong while processing the file.";
        setState({ phase: "error", message });
      } finally {
        busy.current = false;
      }
    },
    [limits, slug, reloadLimits]
  );

  const reset = useCallback(() => setState({ phase: "idle" }), []);
  return { state, run, reset, hit, closeHit: () => setHit(null), showHit: setHit, setState };
}

/** Big orange action button (iLovePDF style). */
export function ActionButton({ children, disabled, onClick }: { children: ReactNode; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={s.action} disabled={disabled} onClick={onClick} data-testid="pdf-run">
      {children}
    </button>
  );
}

export function Working({ note, progress, server }: { note: string; progress?: number; server?: boolean }) {
  return (
    <div className={s.working} role="status" aria-live="polite">
      <Loader2 size={28} className={s.spin} aria-hidden="true" />
      <b>{note}</b>
      {typeof progress === "number" && (
        <div className={s.bar} aria-hidden="true">
          <div className={s.barIn} style={{ width: `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%` }} />
        </div>
      )}
      <small>{server ? "Your file is processed on our server and deleted right after." : "Your file stays on this device while it is processed."}</small>
    </div>
  );
}

export function ErrorNote({ message, onClose }: { message: string; onClose?: () => void }) {
  return (
    <div className={s.err} role="alert">
      <AlertTriangle size={18} aria-hidden="true" />
      <span>{message}</span>
      {onClose && (
        <button type="button" aria-label="Dismiss" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** Result: download + start over + next tools. Auto-downloads once. */
export function ResultCard({ slug, file, count, note, onReset }: { slug: string; file: OutFile; count: number; note?: string; onReset: () => void }) {
  const fired = useRef(false);
  const guest = useRunnerMode() === "guest";
  useEffect(() => {
    if (fired.current) return;
    fired.current = true;
    downloadBytes(file.bytes, file.name, file.type);
  }, [file]);
  const tool = findPdfTool(slug);
  const isPdf = outputLabel(file) === "PDF";
  const next = PDF_TOOLS.filter((t) => t.live && t.slug !== slug && (t.groupId === tool?.groupId || ["merge", "split", "rotate", "watermark"].includes(t.slug))).slice(0, 4);
  return (
    <div className={s.done} data-testid="pdf-done">
      <CheckCircle2 size={40} className={s.doneIco} aria-hidden="true" />
      <h2>Your file is ready</h2>
      <p className={s.doneMeta}>
        <b>{file.name}</b> · {formatBytes(file.bytes.byteLength)}
        {count > 1 ? ` · ${count} files in one ZIP` : ""}
      </p>
      {note && (
        <p className={s.doneNote} role="status" data-testid="pdf-note">
          {note}
        </p>
      )}
      {/* BUG-1705: the file downloads once by itself; the button is only for another copy. */}
      <p className={s.doneMeta}>Your download started automatically.</p>
      <div className={s.doneActs}>
        <button type="button" className={s.action} onClick={() => downloadBytes(file.bytes, file.name, file.type)} data-testid="pdf-download">
          <Download size={18} aria-hidden="true" /> Download {outputLabel(file)} again
        </button>
        <button type="button" className={s.ghostBtn} onClick={onReset}>
          <RotateCcw size={16} aria-hidden="true" /> Start over
        </button>
      </div>
      {/* After the download: the resume builder (signed out: register first, then the new-resume screen). */}
      <div className={s.cta} data-testid="pdf-resume-cta">
        <FileText size={22} aria-hidden="true" />
        <div>
          <b>Resume bhi banana hai?</b>
          <span>260+ ATS-friendly templates, free to start.</span>
        </div>
        <Link href={guest ? "/register?next=/user/new" : "/user/new"} className={s.ctaBtn} data-testid="pdf-resume-cta-link">
          Free ATS resume banayein
        </Link>
      </div>
      {next.length > 0 && (
        <div className={s.next}>
          <span>Continue with</span>
          <ul role="list">
            {next.map((t) => (
              <li key={t.slug}>
                <Link
                  href={guest ? `/tools/pdf/${t.slug}#use` : pdfToolHref(t.slug)}
                  className={s.nextItem}
                  onClick={isPdf ? () => handOff(file, t.slug) : undefined}
                  title={isPdf ? `Open ${file.name} in ${t.title}` : undefined}
                  data-carry={isPdf ? "1" : undefined}
                >
                  <ToolIcon tool={t} size={24} /> {t.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- upgrade popup

const REASON_TITLE: Record<string, string> = {
  files: "Too many files for your plan",
  file_size: "This file is too big for your plan",
  hourly: "Hourly limit reached",
  daily: "Daily limit reached",
  pro_feature: "Pro feature",
};

export function UpgradeDialog({ hit, tool, onClose }: { hit: LimitHit; tool: ToolLimit | null; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEscapeClose(onClose);
  useDialogFocus(box, "[data-primary]");
  const mins = hit.retryAfter ? Math.max(1, Math.ceil(hit.retryAfter / 60)) : null;
  const hours = hit.retryAfter ? Math.max(1, Math.ceil(hit.retryAfter / 3600)) : null;
  const pro = tool?.pro;
  // Signed out: after sign-up the visitor lands back in this tool inside the dashboard.
  const here = (usePathname() || "").split("/").filter(Boolean).pop() || "";
  const back = /^[a-z-]{2,40}$/.test(here) && findPdfTool(here) ? pdfToolHref(here) : "/user/pdf-tools";
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className={s.back} role="presentation" onClick={onClose}>
      <div ref={box} className={s.dlg} role="dialog" aria-modal="true" aria-labelledby="pdf-up-title" onClick={(e) => e.stopPropagation()} data-testid="pdf-upgrade">
        <button type="button" className={s.dlgX} aria-label="Close" onClick={onClose}>
          <X size={18} aria-hidden="true" />
        </button>
        <div className={s.crown} aria-hidden="true">
          <Crown size={22} />
        </div>
        <h2 id="pdf-up-title">{hit.signup ? "Create a free account" : hit.upgrade ? "Upgrade your plan" : REASON_TITLE[hit.reason] || "Limit reached"}</h2>
        {(hit.upgrade || hit.signup) && <p className={s.dlgSub}>{REASON_TITLE[hit.reason] || "Limit reached"}</p>}
        <p className={s.dlgText}>
          {hit.message}
          {hit.reason === "hourly" && mins ? ` You can use it again in about ${mins} minute${mins === 1 ? "" : "s"}.` : ""}
          {hit.reason === "daily" && hours ? ` Your next free task opens in about ${hours} hour${hours === 1 ? "" : "s"}.` : ""}
        </p>
        {hit.signup && (
          <ul className={s.signupList} role="list">
            <li>Bigger files and more tasks every day</li>
            <li>Your task history in one place</li>
            <li>Free, no card needed. Files are still never kept.</li>
          </ul>
        )}
        {hit.upgrade && pro && tool && (
          <table className={s.cmp}>
            <thead>
              <tr>
                <th scope="col"><span className={s.srOnly}>Limit</span></th>
                <th scope="col">Free</th>
                <th scope="col">Pro</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">File size</th>
                <td>{tool.maxMb} MB</td>
                <td>{pro.maxMb} MB</td>
              </tr>
              {tool.multi && (
                <tr>
                  <th scope="row">Files per task</th>
                  <td>{tool.maxFiles}</td>
                  <td>{pro.maxFiles}</td>
                </tr>
              )}
              <tr>
                <th scope="row">Tasks per hour</th>
                <td>{tool.perHour || "No limit"}</td>
                <td>{pro.perHour || "No limit"}</td>
              </tr>
            </tbody>
          </table>
        )}
        <div className={s.dlgActs}>
          <button type="button" className={s.ghostBtn} onClick={onClose} data-primary={hit.upgrade || hit.signup ? undefined : true}>
            {hit.upgrade || hit.signup ? "Not now" : "OK"}
          </button>
          {hit.signup && (
            <>
              <Link href={`/login?next=${encodeURIComponent(back)}`} className={s.ghostBtn}>
                I have an account
              </Link>
              <Link href={`/register?next=${encodeURIComponent(back)}`} className={s.action} data-primary data-testid="pdf-signup">
                <UserPlus size={16} aria-hidden="true" /> Create free account
              </Link>
            </>
          )}
          {hit.upgrade && (
            <Link href="/contact" className={s.action} data-primary>
              <Crown size={16} aria-hidden="true" /> Upgrade to Pro
            </Link>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

// ---------------------------------------------------------------- small form bits

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void; label: string }) {
  return (
    <div className={s.seg} role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} className={cx(s.segBtn, value === v && s.segOn)} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className={s.field}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export { s as runnerStyles };
