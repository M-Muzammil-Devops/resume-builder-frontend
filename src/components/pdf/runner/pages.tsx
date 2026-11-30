"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { closeDoc, openForRender, pageThumb, type PdfDoc } from "@/lib/pdf/pdfjs";
import { cx } from "./kit";
import s from "./Runner.module.css";

/** Opens a PDF for previews (pdf.js). Destroys it on change/unmount. */
export function usePdfDoc(file: File | null) {
  const [doc, setDoc] = useState<PdfDoc | null>(null);
  const [pages, setPages] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [encrypted, setEncrypted] = useState(false);
  useEffect(() => {
    let alive = true;
    let opened: PdfDoc | null = null;
    const t = window.setTimeout(async () => {
      setDoc(null);
      setPages(0);
      setError(null);
      setEncrypted(false);
      if (!file) return;
      setLoading(true);
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        opened = await openForRender(bytes);
        if (!alive) {
          closeDoc(opened);
          return;
        }
        setDoc(opened);
        setPages(opened.numPages);
      } catch (err) {
        if (alive && (err as { code?: string })?.code === "ENCRYPTED") setEncrypted(true);
        else if (alive) setError(`${file.name}: ${err instanceof Error ? err.message : "This file could not be read."}`);
      } finally {
        if (alive) setLoading(false);
      }
    }, 0);
    return () => {
      alive = false;
      window.clearTimeout(t);
      if (opened) {
        releaseThumbs(opened);
        closeDoc(opened);
      }
    };
  }, [file]);
  return { doc, pages, error, loading, encrypted };
}

/**
 * Thumbnail renderer: one page at a time (low CPU), only when the card scrolls into view,
 * cached per doc. Object URLs are revoked when the doc changes.
 */
const queues = new WeakMap<PdfDoc, { chain: Promise<unknown>; cache: Map<number, Promise<string>>; urls: string[] }>();

function thumbFor(doc: PdfDoc, n: number, width: number): Promise<string> {
  let q = queues.get(doc);
  if (!q) {
    q = { chain: Promise.resolve(), cache: new Map(), urls: [] };
    queues.set(doc, q);
  }
  const hit = q.cache.get(n);
  if (hit) return hit;
  const qq = q;
  const p = qq.chain.then(async () => {
    const t = await pageThumb(doc, n, width);
    qq.urls.push(t.url);
    return t.url;
  });
  qq.chain = p.catch(() => undefined);
  qq.cache.set(n, p);
  return p;
}

export function releaseThumbs(doc: PdfDoc | null) {
  if (!doc) return;
  const q = queues.get(doc);
  if (!q) return;
  q.urls.forEach((u) => URL.revokeObjectURL(u));
  queues.delete(doc);
}

export function PageThumb({ doc, n, rotate = 0, width = 150 }: { doc: PdfDoc | null; n: number; rotate?: number; width?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!doc || n < 1) return;
    const el = ref.current;
    if (!el) return;
    let alive = true;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        thumbFor(doc, n, width).then((u) => alive && setUrl(u), () => undefined);
      },
      { rootMargin: "300px" }
    );
    io.observe(el);
    return () => {
      alive = false;
      io.disconnect();
    };
  }, [doc, n, width]);
  return (
    <div ref={ref} className={s.thumb}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt="" style={{ transform: rotate ? `rotate(${rotate}deg)` : undefined }} draggable={false} /> : <span className={s.thumbSkel} />}
      {n < 1 && <span className={s.blank}>Blank page</span>}
    </div>
  );
}

/** Grid of page cards. `render` adds per-card overlays/controls. */
export function PageGrid({ count, children, label }: { count: number; children: (n: number) => ReactNode; label: string }) {
  return (
    <ul className={s.pages} role="list" aria-label={label}>
      {Array.from({ length: count }, (_, i) => (
        <li key={i + 1}>{children(i + 1)}</li>
      ))}
    </ul>
  );
}

/** Selectable page card (Remove / Extract / Rotate). */
export function PageCard({
  doc,
  n,
  selected,
  tone = "blue",
  rotate,
  onToggle,
  badge,
  extra,
}: {
  doc: PdfDoc | null;
  n: number;
  selected?: boolean;
  tone?: "blue" | "red";
  rotate?: number;
  onToggle?: (e: { shiftKey: boolean }) => void;
  badge?: ReactNode;
  extra?: ReactNode;
}) {
  return (
    <div className={cx(s.page, selected && (tone === "red" ? s.pageRed : s.pageOn))}>
      <button type="button" className={s.pageHit} onClick={onToggle} aria-pressed={onToggle ? Boolean(selected) : undefined} aria-label={`Page ${n}`}>
        <PageThumb doc={doc} n={n} rotate={rotate} />
      </button>
      {badge && <span className={s.pageBadge}>{badge}</span>}
      <span className={s.pageNo}>{n}</span>
      {extra}
    </div>
  );
}

/** Big preview of one page with an overlay; `overlay(k)` gets CSS px per PDF point. */
export function PagePreview({ doc, n, overlay, width = 360 }: { doc: PdfDoc | null; n: number; overlay?: (k: number, size: { w: number; h: number }) => ReactNode; width?: number }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!doc) return;
    let alive = true;
    let made: string | null = null;
    (async () => {
      const { pageSize, pageThumb } = await import("@/lib/pdf/pdfjs");
      const sz = await pageSize(doc, n);
      const t = await pageThumb(doc, n, width);
      made = t.url;
      if (!alive) return URL.revokeObjectURL(t.url);
      setSize(sz);
      setUrl(t.url);
    })().catch(() => undefined);
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [doc, n, width]);
  // The box shrinks on small screens (max `width`), so overlays scale with its real width.
  const [boxW, setBoxW] = useState(0);
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const k = size ? (boxW || width) / size.w : 1;
  return (
    <div ref={box} className={s.preview} style={{ width: "100%", maxWidth: width, aspectRatio: size ? `${size.w} / ${size.h}` : "1 / 1.414" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt={`Preview of page ${n}`} draggable={false} /> : <span className={s.thumbSkel} />}
      {size && overlay && <div className={s.overlay}>{overlay(k, size)}</div>}
    </div>
  );
}
