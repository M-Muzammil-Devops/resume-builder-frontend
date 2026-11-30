"use client";

import { useEffect, useState } from "react";
import { FileText, X } from "lucide-react";
import { closeDoc, openForRender, pageThumb } from "@/lib/pdf/pdfjs";
import { formatBytes } from "@/lib/pdf/limits";
import s from "../Runner.module.css";

let chain: Promise<unknown> = Promise.resolve();
/** One file preview at a time (keeps CPU and memory low with many files). */
function queued<T>(job: () => Promise<T>): Promise<T> {
  const p = chain.then(job);
  chain = p.catch(() => undefined);
  return p;
}

/** First-page preview of a PDF file (Merge). */
export function PdfFileThumb({ file }: { file: File }) {
  const [url, setUrl] = useState<string | null>(null);
  const [pages, setPages] = useState<number | null>(null);
  const [bad, setBad] = useState(false);
  useEffect(() => {
    let alive = true;
    let made: string | null = null;
    queued(async () => {
      if (!alive) return;
      try {
        const doc = await openForRender(new Uint8Array(await file.arrayBuffer()));
        try {
          const t = await pageThumb(doc, 1, 140);
          made = t.url;
          if (alive) {
            setUrl(t.url);
            setPages(doc.numPages);
          } else URL.revokeObjectURL(t.url);
        } finally {
          closeDoc(doc);
        }
      } catch {
        if (alive) setBad(true);
      }
    });
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [file]);
  return (
    <div className={s.thumb}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt="" draggable={false} /> : bad ? <FileText size={34} aria-hidden="true" className={s.thumbBad} /> : <span className={s.thumbSkel} />}
      {pages !== null && <span className={s.thumbMeta}>{pages} page{pages === 1 ? "" : "s"}</span>}
      {bad && <span className={s.thumbMeta}>Can&apos;t read</span>}
    </div>
  );
}

/** Image file preview (JPG to PDF). */
export function ImageFileThumb({ file }: { file: File }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const u = URL.createObjectURL(file);
    const f = requestAnimationFrame(() => setUrl(u));
    return () => {
      cancelAnimationFrame(f);
      URL.revokeObjectURL(u);
    };
  }, [file]);
  return (
    <div className={s.thumb}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt="" draggable={false} decoding="async" loading="lazy" /> : <span className={s.thumbSkel} />}
    </div>
  );
}

/** Card for a file in a sortable list. */
export function FileCard({ file, index, onRemove, children }: { file: File; index: number; onRemove: () => void; children: React.ReactNode }) {
  return (
    <div className={s.page}>
      {children}
      <span className={s.pageNo}>{index + 1}</span>
      <button
        type="button"
        className={s.cardX}
        aria-label={`Remove ${file.name}`}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        onClick={onRemove}
      >
        <X size={14} aria-hidden="true" />
      </button>
      <span className={s.cardName} title={file.name}>
        {file.name}
        <small>{formatBytes(file.size)}</small>
      </span>
    </div>
  );
}

let uid = 0;
export const newId = () => `f${++uid}-${Date.now().toString(36)}`;
