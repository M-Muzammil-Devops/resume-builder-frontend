"use client";

import { useEffect, useState } from "react";
import { FileText, RotateCw, X } from "lucide-react";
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
export function PdfFileThumb({ file, rotate = 0 }: { file: File; rotate?: number }) {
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
      {url ? <img src={url} alt="" draggable={false} style={rotate ? { transform: `rotate(${rotate}deg)`, transition: "transform .15s" } : undefined} /> : bad ? <FileText size={34} aria-hidden="true" className={s.thumbBad} /> : <span className={s.thumbSkel} />}
      {pages !== null && <span className={s.thumbMeta}>{pages} page{pages === 1 ? "" : "s"}</span>}
      {bad && <span className={s.thumbMeta}>Can&apos;t read</span>}
    </div>
  );
}

/** Image file preview (JPG to PDF). */
export function ImageFileThumb({ file, rotate = 0 }: { file: File; rotate?: number }) {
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
      {url ? <img src={url} alt="" draggable={false} decoding="async" loading="lazy" style={rotate ? { transform: `rotate(${rotate}deg)`, transition: "transform .15s" } : undefined} /> : <span className={s.thumbSkel} />}
    </div>
  );
}

/** Card for a file in a sortable list. */
export function FileCard({ file, index, onRemove, onRotate, children }: { file: File; index: number; onRemove: () => void; onRotate?: () => void; children: React.ReactNode }) {
  return (
    <div className={s.page}>
      {children}
      <span className={s.pageNo}>{index + 1}</span>
      {onRotate && (
        <button
          type="button"
          className={s.cardRot}
          aria-label={`Rotate ${file.name}`}
          title="Rotate 90°"
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          onClick={onRotate}
          data-testid="card-rotate"
        >
          <RotateCw size={14} aria-hidden="true" />
        </button>
      )}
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

/** CSS font stack for the PDF standard fonts (previews). */
export const cssFamily = (f: "helvetica" | "times" | "courier") => (f === "times" ? '"Times New Roman", Tinos, serif' : f === "courier" ? '"Courier New", Cousine, monospace' : "Arial, Arimo, Helvetica, sans-serif");

/** Bold / Italic / Underline toggles (BUG-1669 / BUG-1671). */
export function StyleButtons(p: { bold: boolean; italic: boolean; underline: boolean; onBold: (v: boolean) => void; onItalic: (v: boolean) => void; onUnderline: (v: boolean) => void }) {
  const b = (on: boolean, set: (v: boolean) => void, label: string, glyph: React.ReactNode) => (
    <button type="button" aria-pressed={on} aria-label={label} title={label} className={on ? `${s.styleBtn} ${s.styleOn}` : s.styleBtn} onClick={() => set(!on)}>
      {glyph}
    </button>
  );
  return (
    <div className={s.styleRow} role="group" aria-label="Text style">
      {b(p.bold, p.onBold, "Bold", <b>B</b>)}
      {b(p.italic, p.onItalic, "Italic", <i>I</i>)}
      {b(p.underline, p.onUnderline, "Underline", <u>U</u>)}
    </div>
  );
}
