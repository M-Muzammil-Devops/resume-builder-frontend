"use client";

import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { FileText, X } from "lucide-react";
import { findPdfTool, runsOnServer } from "@/components/nav/tools";
import { formatBytes } from "@/lib/pdf/limits";
import { apiFetch } from "@/lib/api";
import { runHeaders } from "@/lib/pdf/guest";
import { closeDoc, openForRender, type PdfDoc } from "@/lib/pdf/pdfjs";
import { useRunnerMode } from "./mode";
import { ActionButton, Dropzone, ErrorNote, LimitLine, ResultCard, UpgradeDialog, Working, cx, undecodableImages, uploadHit, useTask, useToolLimits } from "./kit";
import { usePdfDoc } from "./pages";
import type { OutFile } from "@/lib/pdf/zip";
import s from "./Runner.module.css";

export type Task = ReturnType<typeof useTask>;
export type Limits = ReturnType<typeof useToolLimits>;

/** Header of a tool: icon, title, blurb, plan limits. */
export function Head({ slug, limits, multi }: { slug: string; limits: Limits; multi: boolean }) {
  const tool = findPdfTool(slug)!;
  return (
    <div className={s.head}>
      <h2 className={s.title}>{tool.title}</h2>
      <p className={s.blurb}>{tool.blurb}</p>
      <LimitLine plan={limits.limits?.plan} t={limits.tool} multi={multi} daily={limits.limits?.daily} />
    </div>
  );
}

/**
 * BUG-1686: a password-protected PDF in a browser tool. The password is checked here first (pdf.js),
 * then the file is unlocked once on the server (the Unlock PDF tool: counts as one Unlock task, the
 * upload is deleted right after) and the tool continues with the unlocked copy.
 */
function UnlockPrompt({ file, onUnlocked, onIgnore }: { file: File; onUnlocked: (f: File) => void; onIgnore?: () => void }) {
  const guest = useRunnerMode() === "guest";
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!pw || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      closeDoc(await openForRender(bytes, pw));
      const body = new FormData();
      body.append("password", pw);
      body.append("file", file, file.name);
      // Signed out: this server step is a guest task of its own (bot check + daily quota, then a single-use upload grant)
      const res = await apiFetch<Response>("/pdf-tools/run/unlock", { method: "POST", body, headers: await runHeaders("unlock", file) });
      const out = new Uint8Array(await res.arrayBuffer());
      onUnlocked(new File([out as BlobPart], file.name, { type: "application/pdf" }));
    } catch (err) {
      setMsg(err instanceof Error && err.message ? err.message : "The PDF could not be unlocked.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className={s.unlock} onSubmit={(e) => void submit(e)} data-testid="pdf-unlock">
      <p>
        <b>{file.name} is password-protected.</b> Enter its password to open it here.
      </p>
      <label className={s.field}>
        <span>Password</span>
        <input className={s.input} type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} data-testid="pdf-unlock-pw" autoFocus />
      </label>
      {msg && (
        <p className={s.bad} role="alert">
          {msg}
        </p>
      )}
      <button type="submit" className={s.action} disabled={!pw || busy}>
        {busy ? "Unlocking…" : "Unlock and continue"}
      </button>
      {onIgnore && (
        <button type="button" className={cx(s.btnBig, s.btnSmall)} onClick={onIgnore} disabled={busy} data-testid="pdf-unlock-ignore">
          Ignore this file
        </button>
      )}
      <p className={s.muted}>The file is unlocked on our server and deleted right after (counts as one Unlock PDF task{guest ? " of your free tasks today" : ""}). Only unlock files you own or may open.</p>
    </form>
  );
}

/** True when pdf.js needs a password for this file. Unreadable files are left to the tool's own checks. */
async function isLocked(f: File): Promise<boolean> {
  try {
    closeDoc(await openForRender(new Uint8Array(await f.arrayBuffer())));
    return false;
  } catch (err) {
    return (err as { code?: string }).code === "ENCRYPTED";
  }
}

/** Shared states (working / done / error / upgrade) around a tool body. */
export function States({ slug, task, limits, children, onReset }: { slug: string; task: Task; limits: Limits; children: ReactNode; onReset: () => void }) {
  const st = task.state;
  return (
    <>
      {st.phase === "working" && <Working note={st.note} progress={st.progress} server={runsOnServer(slug)} />}
      {st.phase === "done" && <ResultCard slug={slug} file={st.file} count={st.count} note={st.note} onReset={onReset} />}
      {(st.phase === "idle" || st.phase === "error") && (
        <>
          {st.phase === "error" && <ErrorNote message={st.message} onClose={task.reset} />}
          {children}
        </>
      )}
      {task.hit && <UpgradeDialog hit={task.hit} tool={limits.tool} onClose={task.closeHit} />}
    </>
  );
}

/**
 * One-PDF tool: pick a PDF, then `main` (page previews) + `side` (options + action button).
 * `run` gets the file and the pdf.js doc.
 */
export function SinglePdfTool({
  slug,
  main,
  side,
  actionLabel,
  canRun = true,
  onRun,
  onFile,
  onPages,
  batch,
}: {
  slug: string;
  onPages?: (pages: number) => void;
  /**
   * BUG-1685: the same settings for several PDFs (when the plan allows more than one file per task).
   * Called once per file; the results come back as one ZIP. The first file is previewed.
   */
  batch?: (file: File) => Promise<{ file: OutFile }>;
  main: (ctx: { file: File; doc: PdfDoc | null; pages: number }) => ReactNode;
  side: (ctx: { file: File; doc: PdfDoc | null; pages: number }) => ReactNode;
  actionLabel: string;
  canRun?: boolean | ((pages: number) => boolean);
  onRun: (ctx: { file: File; doc: PdfDoc | null; pages: number; task: Task }) => void;
  onFile?: (file: File | null) => void;
}) {
  const limits = useToolLimits(slug);
  const task = useTask(slug, limits.limits, limits.reload);
  const [file, setFile] = useState<File | null>(null);
  const [more, setMore] = useState<File[]>([]);
  const maxFiles = batch ? (limits.tool?.maxFiles ?? 1) : 1;
  // BUG-1685: on a 1-file plan the batch option stays visible (adding a file opens the upgrade popup).
  const proFiles = limits.tool?.pro?.maxFiles ?? 0;
  const showBatch = Boolean(batch) && (maxFiles > 1 || proFiles > 1);
  const { doc, pages, error, loading, encrypted } = usePdfDoc(file);
  const onPagesRef = useRef(onPages);
  useEffect(() => {
    onPagesRef.current = onPages;
  });
  useEffect(() => {
    if (pages > 0) onPagesRef.current?.(pages);
  }, [pages, doc]);
  const pick = (f: File | null, rest: File[] = []) => {
    task.reset();
    const hit = f ? uploadHit(limits.limits, slug, [f, ...rest]) : null;
    if (hit) {
      task.showHit(hit);
      return;
    }
    setFile(f);
    setMore(rest);
    onFile?.(f);
  };
  const addMore = (fs: File[]) => {
    const pdfs = fs.filter((f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf");
    const next = [...more, ...pdfs];
    const hit = file ? uploadHit(limits.limits, slug, [file, ...next]) : null;
    if (hit) {
      task.showHit(hit);
      return;
    }
    setMore(next);
  };
  const ready = Boolean(file && doc && pages > 0);
  const allowed = typeof canRun === "function" ? canRun(pages) : canRun;
  const run = () => {
    if (!file) return;
    if (!batch || !more.length) return onRun({ file, doc, pages, task });
    const all = [file, ...more];
    void task.run(all, async (progress) => {
      const outs: OutFile[] = [];
      const used = new Set<string>();
      for (let i = 0; i < all.length; i++) {
        progress(`File ${i + 1} of ${all.length}: ${all[i].name}…`, i / all.length);
        const r = await batch(all[i]);
        let name = r.file.name;
        for (let k = 2; used.has(name); k++) name = r.file.name.replace(/(\.[^.]+)?$/, `-${k}$1`);
        used.add(name);
        outs.push({ ...r.file, name });
      }
      progress("Packing the ZIP…", 1);
      const { zipFiles } = await import("@/lib/pdf/zip");
      return { file: zipFiles(outs, `${slug}-${all.length}-files.zip`), count: outs.length };
    });
  };
  return (
    <div className={s.tool} data-tool={slug}>
      <Head slug={slug} limits={limits} multi={maxFiles > 1} />
      <States slug={slug} task={task} limits={limits} onReset={() => pick(null)}>
        {!file ? (
          <Dropzone
            accept="application/pdf,.pdf"
            multiple={showBatch}
            label={maxFiles > 1 ? "Select PDF files" : "Select PDF file"}
            hint={limits.tool ? `PDF up to ${limits.tool.maxMb} MB${maxFiles > 1 ? ` · up to ${maxFiles} files` : showBatch ? ` · batch of up to ${proFiles} files on Pro` : ""}` : undefined}
            onFiles={(f) => pick(f[0], showBatch ? f.slice(1) : [])}
          />
        ) : (
          <div className={s.work}>
            <div className={s.main}>
              <div className={s.fileBar}>
                <FileText size={18} aria-hidden="true" />
                <span className={s.fileName}>{file.name}</span>
                <small>
                  {formatBytes(file.size)}
                  {pages ? ` · ${pages} page${pages === 1 ? "" : "s"}` : ""}
                </small>
                <button type="button" className={s.iconBtn} aria-label="Remove file" onClick={() => pick(null)}>
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
              {/* BUG-1685: the batch option is always shown; on a 1-file plan adding a file opens the upgrade popup. */}
              {showBatch && (
                <div className={s.batch} data-testid="pdf-batch">
                  {more.length > 0 && (
                    <>
                      <p className={s.muted}>
                        {more.length} more file{more.length === 1 ? "" : "s"} get the same settings (the preview shows {file.name}):
                      </p>
                      <ul role="list">
                        {more.map((f, i) => (
                          <li key={`${f.name}-${i}`}>
                            <FileText size={14} aria-hidden="true" /> {f.name} <small>{formatBytes(f.size)}</small>
                            <button type="button" className={s.iconBtn} aria-label={`Remove ${f.name}`} onClick={() => setMore((m) => m.filter((_, k) => k !== i))}>
                              <X size={14} aria-hidden="true" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  {(maxFiles <= 1 || 1 + more.length < maxFiles) && (
                    <Dropzone accept="application/pdf,.pdf" multiple compact label={maxFiles > 1 ? "Add more PDFs (same settings)" : `Batch: add more PDFs (same settings, up to ${proFiles} on Pro)`} onFiles={addMore} />
                  )}
                </div>
              )}
              {error && <ErrorNote message={error} />}
              {encrypted && file && (
                <UnlockPrompt
                  file={file}
                  onUnlocked={(f) => {
                    setFile(f);
                    onFile?.(f);
                  }}
                />
              )}
              {loading && <Working note="Opening your PDF…" />}
              {ready && main({ file, doc, pages })}
            </div>
            <aside className={s.side} aria-label="Options">
              {ready ? side({ file, doc, pages }) : <p className={s.muted}>{error ? "Choose another file." : encrypted ? "Enter the PDF's password to continue." : "Loading pages…"}</p>}
              <ActionButton disabled={!ready || !allowed} onClick={run}>
                {more.length ? `${actionLabel} (${1 + more.length} files)` : actionLabel}
              </ActionButton>
            </aside>
          </div>
        )}
      </States>
    </div>
  );
}

/** Multi-file tool (Merge, JPG to PDF): list + options + action. */
export function MultiFileTool({
  slug,
  accept,
  pickLabel,
  hint,
  body,
  side,
  actionLabel,
  files,
  setFiles,
  minFiles,
  onRun,
}: {
  slug: string;
  accept: string;
  pickLabel: string;
  hint: (maxMb?: number, maxFiles?: number) => string;
  body: ReactNode;
  side: ReactNode;
  actionLabel: string;
  files: File[];
  setFiles: (f: File[] | ((prev: File[]) => File[])) => void;
  minFiles: number;
  onRun: (task: Task) => void;
}) {
  const limits = useToolLimits(slug);
  const task = useTask(slug, limits.limits, limits.reload);
  // BUG-1686: password-protected PDFs wait here for their password (unlock) or are ignored.
  const [locked, setLocked] = useState<File[]>([]);
  const add = async (list: File[]) => {
    task.reset();
    const hit = uploadHit(limits.limits, slug, [...files, ...list]);
    if (hit) {
      task.showHit(hit);
      if (hit.reason === "file_size") list = list.filter((f) => f.size <= (limits.tool?.maxMb ?? 0) * 1024 * 1024);
      else return;
    }
    if (accept.includes("image")) {
      const bad = await undecodableImages(list);
      if (bad.length) {
        list = list.filter((f) => !bad.includes(f.name));
        task.setState({ phase: "error", message: `${bad.map((n) => `"${n}"`).join(", ")} ${bad.length === 1 ? "is not an image" : "are not images"} this browser can read. Use JPG or PNG.` });
      }
    }
    if (accept.includes("pdf")) {
      const lock: File[] = [];
      for (const f of list) if (await isLocked(f)) lock.push(f);
      if (lock.length) {
        list = list.filter((f) => !lock.includes(f));
        setLocked((prev) => [...prev, ...lock]);
      }
    }
    if (list.length) setFiles((prev) => [...prev, ...list].slice(0, 500));
  };
  const unlockPrompt = locked[0] && (
    <UnlockPrompt
      key={locked[0].name + locked[0].size}
      file={locked[0]}
      onUnlocked={(f) => {
        setLocked((prev) => prev.slice(1));
        setFiles((prev) => [...prev, f].slice(0, 500));
      }}
      onIgnore={() => setLocked((prev) => prev.slice(1))}
    />
  );
  return (
    <div className={s.tool} data-tool={slug}>
      <Head slug={slug} limits={limits} multi />
      <States
        slug={slug}
        task={task}
        limits={limits}
        onReset={() => {
          setFiles([]);
          task.reset();
        }}
      >
        {!files.length ? (
          <>
            {unlockPrompt}
            {!locked.length && <Dropzone accept={accept} multiple label={pickLabel} hint={hint(limits.tool?.maxMb, limits.tool?.maxFiles)} onFiles={(f) => void add(f)} />}
          </>
        ) : (
          <div className={s.work}>
            <div className={s.main}>
              {body}
              {unlockPrompt}
              <Dropzone accept={accept} multiple compact label="Add more files" onFiles={(f) => void add(f)} />
            </div>
            <aside className={s.side} aria-label="Options">
              {side}
              {files.length < minFiles && <p className={cx(s.muted, s.center)}>Add at least {minFiles} files.</p>}
              {locked.length > 0 && <p className={cx(s.muted, s.center)}>Unlock or ignore {locked.length === 1 ? "the locked file" : `the ${locked.length} locked files`} first.</p>}
              <ActionButton disabled={files.length < minFiles || locked.length > 0} onClick={() => onRun(task)}>
                {actionLabel}
              </ActionButton>
            </aside>
          </div>
        )}
      </States>
    </div>
  );
}
