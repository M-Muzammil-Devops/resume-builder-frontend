"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { FileText, X } from "lucide-react";
import { findPdfTool, runsOnServer } from "@/components/nav/tools";
import { formatBytes } from "@/lib/pdf/limits";
import type { PdfDoc } from "@/lib/pdf/pdfjs";
import { ActionButton, Dropzone, ErrorNote, LimitLine, ResultCard, UpgradeDialog, Working, cx, undecodableImages, uploadHit, useTask, useToolLimits } from "./kit";
import { usePdfDoc } from "./pages";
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
      <LimitLine plan={limits.limits?.plan} t={limits.tool} multi={multi} />
    </div>
  );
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
}: {
  slug: string;
  onPages?: (pages: number) => void;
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
  const { doc, pages, error, loading } = usePdfDoc(file);
  const onPagesRef = useRef(onPages);
  useEffect(() => {
    onPagesRef.current = onPages;
  });
  useEffect(() => {
    if (pages > 0) onPagesRef.current?.(pages);
  }, [pages, doc]);
  const pick = (f: File | null) => {
    task.reset();
    const hit = f ? uploadHit(limits.limits, slug, [f]) : null;
    if (hit) {
      task.showHit(hit);
      return;
    }
    setFile(f);
    onFile?.(f);
  };
  const ready = Boolean(file && doc && pages > 0);
  const allowed = typeof canRun === "function" ? canRun(pages) : canRun;
  return (
    <div className={s.tool} data-tool={slug}>
      <Head slug={slug} limits={limits} multi={false} />
      <States slug={slug} task={task} limits={limits} onReset={() => pick(null)}>
        {!file ? (
          <Dropzone accept="application/pdf,.pdf" multiple={false} label="Select PDF file" hint={limits.tool ? `PDF up to ${limits.tool.maxMb} MB` : undefined} onFiles={(f) => pick(f[0])} />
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
              {error && <ErrorNote message={error} />}
              {loading && <Working note="Opening your PDF…" />}
              {ready && main({ file, doc, pages })}
            </div>
            <aside className={s.side} aria-label="Options">
              {ready ? side({ file, doc, pages }) : <p className={s.muted}>{error ? "Choose another file." : "Loading pages…"}</p>}
              <ActionButton disabled={!ready || !allowed} onClick={() => file && onRun({ file, doc, pages, task })}>
                {actionLabel}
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
    if (list.length) setFiles((prev) => [...prev, ...list].slice(0, 500));
  };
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
          <Dropzone accept={accept} multiple label={pickLabel} hint={hint(limits.tool?.maxMb, limits.tool?.maxFiles)} onFiles={(f) => void add(f)} />
        ) : (
          <div className={s.work}>
            <div className={s.main}>
              {body}
              <Dropzone accept={accept} multiple compact label="Add more files" onFiles={(f) => void add(f)} />
            </div>
            <aside className={s.side} aria-label="Options">
              {side}
              {files.length < minFiles && <p className={cx(s.muted, s.center)}>Add at least {minFiles} files.</p>}
              <ActionButton disabled={files.length < minFiles} onClick={() => onRun(task)}>
                {actionLabel}
              </ActionButton>
            </aside>
          </div>
        )}
      </States>
    </div>
  );
}
