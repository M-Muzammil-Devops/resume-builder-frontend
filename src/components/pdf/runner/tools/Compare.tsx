"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, Download, FileText, X } from "lucide-react";
import { downloadBytes, readFileBytes, runEditOp } from "@/lib/pdf/client";
import { diffTokens } from "@/lib/pdf/diff";
import type { DiffBox } from "@/lib/pdf/edit/types";
import { formatBytes } from "@/lib/pdf/limits";
import { renderPage, type PdfDoc } from "@/lib/pdf/pdfjs";
import type { OutFile } from "@/lib/pdf/zip";
import { pageText, words } from "@/lib/pdf/text";
import { findPdfTool } from "@/components/nav/tools";
import e from "../../editor/Editor.module.css";
import { ActionButton, Dropzone, ErrorNote, LimitLine, Seg, UpgradeDialog, Working, cx, useTask, useToolLimits, runnerStyles as s } from "../kit";
import { PagePreview, usePdfDoc } from "../pages";

type Tok = { text: string; page: number; x: number; y: number; w: number; h: number };
type Hunk = { del: string; ins: string; pageA: number; pageB: number };
type Result = { boxesA: DiffBox[]; boxesB: DiffBox[]; hunks: Hunk[]; same: boolean; rough: boolean; report: OutFile | null };

async function tokens(doc: PdfDoc): Promise<Tok[]> {
  const out: Tok[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const items = await pageText(doc, n);
    const sorted = [...items].sort((a, b) => (Math.abs(a.y - b.y) < Math.min(a.h, b.h) * 0.5 ? a.x - b.x : a.y - b.y));
    for (const w of words(sorted)) out.push({ ...w, page: n });
  }
  return out;
}

/** Merges boxes that sit next to each other on the same line. */
function mergeBoxes(list: DiffBox[]): DiffBox[] {
  const out: DiffBox[] = [];
  for (const b of list) {
    const l = out[out.length - 1];
    if (l && l.page === b.page && Math.abs(l.y - b.y) < b.h * 0.4 && b.x - (l.x + l.w) < b.h * 0.9 && b.x >= l.x) {
      l.w = b.x + b.w - l.x;
      l.h = Math.max(l.h, b.h);
    } else out.push({ ...b });
  }
  return out;
}

async function compare(da: PdfDoc, db: PdfDoc): Promise<Omit<Result, "report">> {
  const ta = await tokens(da);
  const tb = await tokens(db);
  const norm = (t: string) => t.normalize("NFKC").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');
  let ops = diffTokens(ta.map((t) => norm(t.text)), tb.map((t) => norm(t.text)));
  let rough = false;
  if (!ops) {
    // Very different files: compare page by page instead.
    rough = true;
    ops = [];
    const pages = Math.max(da.numPages, db.numPages);
    for (let p = 1; p <= pages; p++) {
      const ia = ta.map((t, i) => ({ t, i })).filter((x) => x.t.page === p);
      const ib = tb.map((t, i) => ({ t, i })).filter((x) => x.t.page === p);
      const sub = diffTokens(ia.map((x) => norm(x.t.text)), ib.map((x) => norm(x.t.text)), 600);
      if (sub) for (const o of sub) ops.push({ t: o.t, a: ia[o.a]?.i ?? -1, b: ib[o.b]?.i ?? -1 });
      else {
        for (const x of ia) ops.push({ t: "del", a: x.i, b: -1 });
        for (const x of ib) ops.push({ t: "ins", a: -1, b: x.i });
      }
    }
  }
  const boxesA: DiffBox[] = [];
  const boxesB: DiffBox[] = [];
  const hunks: Hunk[] = [];
  let cur: Hunk | null = null;
  let lastA = 1;
  let lastB = 1;
  for (const o of ops) {
    if (o.t === "eq") {
      lastA = ta[o.a]?.page ?? lastA;
      lastB = tb[o.b]?.page ?? lastB;
      if (cur) hunks.push(cur);
      cur = null;
      continue;
    }
    cur ??= { del: "", ins: "", pageA: lastA, pageB: lastB };
    if (o.t === "del") {
      const t = ta[o.a];
      if (!t) continue;
      boxesA.push({ page: t.page, x: t.x, y: t.y, w: t.w, h: t.h });
      cur.del += (cur.del ? " " : "") + t.text;
      cur.pageA = t.page;
    } else {
      const t = tb[o.b];
      if (!t) continue;
      boxesB.push({ page: t.page, x: t.x, y: t.y, w: t.w, h: t.h });
      cur.ins += (cur.ins ? " " : "") + t.text;
      cur.pageB = t.page;
    }
  }
  if (cur) hunks.push(cur);
  return { boxesA: mergeBoxes(boxesA), boxesB: mergeBoxes(boxesB), hunks, same: hunks.length === 0, rough };
}

function Marks({ boxes, n, k, cls }: { boxes: DiffBox[]; n: number; k: number; cls: string }) {
  return (
    <>
      {boxes
        .filter((b) => b.page === n)
        .map((b, i) => (
          <span key={i} className={cx(e.mark, cls)} style={{ left: b.x * k - 1, top: b.y * k - 1, width: b.w * k + 2, height: b.h * k + 2 }} />
        ))}
    </>
  );
}

/**
 * BUG-1682: Content overlay. Both pages are drawn on top of each other: ink only in the original is
 * red, ink only in the changed file is blue, ink in both stays dark. Works for scans and images too.
 */
function OverlayPage({ da, db, n, width, onDiff }: { da: PdfDoc; db: PdfDoc; n: number; width: number; onDiff: (n: number, share: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    let alive = true;
    (async () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const draw = async (d: PdfDoc) => {
        if (n > d.numPages) return null;
        const pg = await d.getPage(n);
        const base = pg.getViewport({ scale: 1 });
        return renderPage(d, n, (width * dpr) / base.width);
      };
      const [ca, cb] = await Promise.all([draw(da), draw(db)]);
      if (!alive || !ref.current) return;
      const W = Math.round(width * dpr);
      const H = Math.max(ca?.height ?? 0, cb?.height ?? 0) || Math.round(W * 1.3);
      const out = ref.current;
      out.width = W;
      out.height = H;
      const ctx = out.getContext("2d")!;
      const read = (c: HTMLCanvasElement | null) => {
        const t = document.createElement("canvas");
        t.width = W;
        t.height = H;
        const x = t.getContext("2d")!;
        x.fillStyle = "#fff";
        x.fillRect(0, 0, W, H);
        if (c) x.drawImage(c, 0, 0, W, (c.height * W) / c.width);
        const data = x.getImageData(0, 0, W, H).data;
        t.width = t.height = 0;
        return data;
      };
      const A = read(ca);
      const B = read(cb);
      if (ca) ca.width = ca.height = 0;
      if (cb) cb.width = cb.height = 0;
      const img = ctx.createImageData(W, H);
      const o = img.data;
      let diff = 0;
      let ink = 0;
      for (let i = 0; i < o.length; i += 4) {
        const a = 1 - (A[i] * 0.299 + A[i + 1] * 0.587 + A[i + 2] * 0.114) / 255;
        const b = 1 - (B[i] * 0.299 + B[i + 1] * 0.587 + B[i + 2] * 0.114) / 255;
        const w0 = (1 - a) * (1 - b), wa = a * (1 - b), wb = b * (1 - a), ab = a * b;
        o[i] = 255 * w0 + 220 * wa + 37 * wb + 30 * ab;
        o[i + 1] = 255 * w0 + 38 * wa + 99 * wb + 30 * ab;
        o[i + 2] = 255 * w0 + 38 * wa + 235 * wb + 30 * ab;
        o[i + 3] = 255;
        if (a > 0.25 || b > 0.25) {
          ink++;
          if (Math.abs(a - b) > 0.35) diff++;
        }
      }
      ctx.putImageData(img, 0, 0);
      onDiff(n, ink ? diff / ink : 0);
      setBusy(false);
    })().catch(() => setBusy(false));
    return () => {
      alive = false;
    };
  }, [da, db, n, width, onDiff]);
  return (
    <div className={s.previewWrap} data-testid="cmp-overlay">
      <canvas ref={ref} style={{ width, maxWidth: "100%", height: "auto", background: "#fff", boxShadow: "0 1px 4px rgba(0,0,0,.15)", opacity: busy ? 0.4 : 1 }} aria-label={`Overlay of page ${n}`} role="img" />
    </div>
  );
}

const short = (t: string) => (t.length > 140 ? `${t.slice(0, 140)}…` : t);

export default function Compare() {
  const slug = "compare";
  const tool = findPdfTool(slug)!;
  const limits = useToolLimits(slug);
  const task = useTask(slug, limits.limits, limits.reload);
  const [files, setFiles] = useState<File[]>([]);
  const [res, setRes] = useState<Result | null>(null);
  const [mode, setMode] = useState<"text" | "overlay">("text");
  const [pageDiff, setPageDiff] = useState<Record<number, number>>({});
  const onDiff = useMemo(() => (n: number, share: number) => setPageDiff((d) => (d[n] === share ? d : { ...d, [n]: share })), []);
  const a = usePdfDoc(files[0] ?? null);
  const b = usePdfDoc(files[1] ?? null);
  const ready = Boolean(a.doc && b.doc);
  const pick = (list: File[]) => {
    setRes(null);
    task.reset();
    setFiles((old) => [...old, ...list].slice(0, 2));
  };
  const run = () =>
    void task.run(files, async (progress) => {
      progress("Reading the text of both files…");
      const r = await compare(a.doc!, b.doc!);
      progress("Building the report…");
      const report = r.same ? null : (await runEditOp("compareReport", { name: files[0].name, bytes: await readFileBytes(files[0]) }, { name: files[1].name, bytes: await readFileBytes(files[1]) }, r.boxesA, r.boxesB)).file;
      setRes({ ...r, report });
      task.setState({ phase: "idle" });
      return { file: report ?? { name: "", bytes: new Uint8Array(), type: "" }, count: 1 };
    });
  const pages = Math.max(a.pages, b.pages);
  const rows = useMemo(() => Array.from({ length: pages }, (_, i) => i + 1), [pages]);
  const st = task.state;
  return (
    <div className={s.tool} data-tool={slug}>
      <div className={s.head}>
        <h2 className={s.title}>{tool.title}</h2>
        <p className={s.blurb}>{tool.blurb}</p>
        <LimitLine plan={limits.limits?.plan} t={limits.tool} multi={false} daily={limits.limits?.daily} />
      </div>
      {st.phase === "working" && <Working note={st.note} progress={st.progress} />}
      {st.phase === "error" && <ErrorNote message={st.message} onClose={task.reset} />}
      {task.hit && <UpgradeDialog hit={task.hit} tool={limits.tool} onClose={task.closeHit} />}
      {files.length < 2 ? (
        <>
          {files[0] && (
            <div className={s.fileBar}>
              <FileText size={18} aria-hidden="true" />
              <span className={s.fileName}>Original: {files[0].name}</span>
              <button type="button" className={s.iconBtn} aria-label="Remove file" onClick={() => setFiles([])}>
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          )}
          <Dropzone
            accept="application/pdf,.pdf"
            multiple={!files.length}
            label={files.length ? "Select the changed PDF" : "Select 2 PDF files"}
            hint={files.length ? "The new version to compare with" : `Original first, then the changed version${limits.tool ? ` · up to ${limits.tool.maxMb} MB each` : ""}`}
            onFiles={pick}
          />
        </>
      ) : (
        <div className={s.work}>
          <div className={s.main}>
            <div className={s.fileBar}>
              <FileText size={18} aria-hidden="true" />
              <span className={s.fileName}>
                {files[0].name} → {files[1].name}
              </span>
              <small>{formatBytes(files[0].size + files[1].size)}</small>
              <button type="button" className={s.iconBtn} aria-label="Swap files" title="Swap" onClick={() => (setRes(null), setFiles(([x, y]) => [y, x]))}>
                <ArrowLeftRight size={16} aria-hidden="true" />
              </button>
              <button type="button" className={s.iconBtn} aria-label="Remove files" onClick={() => (setRes(null), setFiles([]))}>
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            {(a.error || b.error) && <ErrorNote message={(a.error || b.error)!} />}
            {ready && mode === "overlay" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 16, alignItems: "center" }}>
                {rows.map((n) => (
                  <div key={n} id={`cmp-row-${n}`} style={{ display: "grid", gap: 4, justifyItems: "center" }}>
                    <OverlayPage da={a.doc!} db={b.doc!} n={n} width={620} onDiff={onDiff} />
                    <small className={s.muted}>
                      Page {n}
                      {pageDiff[n] !== undefined ? (pageDiff[n] > 0.004 ? " · differences found" : " · looks the same") : ""}
                    </small>
                  </div>
                ))}
              </div>
            )}
            {ready && mode === "text" && (
              <div className="cmpRows" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                {rows.map((n) => (
                  <div key={n} id={`cmp-row-${n}`} className={s.two} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 12, alignItems: "start" }}>
                    {[a, b].map((d, side) =>
                      n <= d.pages ? (
                        <div key={side} className={s.previewWrap}>
                          <PagePreview doc={d.doc} n={n} width={420} overlay={(k) => res && <Marks boxes={side ? res.boxesB : res.boxesA} n={n} k={k} cls={side ? e.markAdd : e.markDel} />} />
                          <small className={s.muted}>
                            {side ? "Changed" : "Original"} · page {n}
                          </small>
                        </div>
                      ) : (
                        <p key={side} className={cx(s.muted, s.center)}>
                          No page {n}
                        </p>
                      )
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          <aside className={s.side} aria-label="Options">
            <p className={s.sideTitle}>Compare</p>
            <Seg
              label="Compare mode"
              value={mode}
              onChange={setMode}
              options={[
                ["text", "Text changes"],
                ["overlay", "Content overlay"],
              ]}
            />
            {mode === "overlay" && (
              <p className={s.muted} data-testid="cmp-legend">
                Both files on top of each other: <b style={{ color: "#dc2626" }}>red</b> = only in the original, <b style={{ color: "#2563eb" }}>blue</b> = only in the changed file, dark = the same. Works for scans and images too.
              </p>
            )}
            {mode === "text" && !res && <p className={s.muted}>Finds words that were removed (red, left) or added (green, right). Works on PDFs with real text, not scans.</p>}
            {mode === "text" && res?.same && <p className={s.count}>No text differences found. ✅</p>}
            {mode === "text" && res && !res.same && (
              <>
                <p className={s.count}>
                  {res.hunks.length} change{res.hunks.length === 1 ? "" : "s"}
                  {res.rough ? " (compared page by page)" : ""}
                </p>
                <ol className="cmpList" style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 8, maxHeight: 360, overflow: "auto" }}>
                  {res.hunks.slice(0, 300).map((h, i) => (
                    <li key={i}>
                      <button
                        type="button"
                        className={s.linkBtn}
                        style={{ textAlign: "left", display: "block", width: "100%" }}
                        onClick={() => document.getElementById(`cmp-row-${h.del ? h.pageA : h.pageB}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}
                      >
                        <small className={s.muted}>p.{h.del ? h.pageA : h.pageB} </small>
                        {h.del && <del style={{ color: "#dc2626" }}>{short(h.del)}</del>} {h.ins && <ins style={{ color: "#16a34a", textDecoration: "none" }}>{short(h.ins)}</ins>}
                      </button>
                    </li>
                  ))}
                </ol>
                {res.report && (
                  <button type="button" className={s.ghostBtn} onClick={() => downloadBytes(res.report!.bytes, res.report!.name, res.report!.type)}>
                    <Download size={16} aria-hidden="true" /> Download report (PDF)
                  </button>
                )}
              </>
            )}
            {mode === "overlay" && (
              <p className={s.count} data-testid="cmp-overlay-summary">
                {Object.keys(pageDiff).length < pages
                  ? "Drawing pages…"
                  : `${Object.values(pageDiff).filter((v) => v > 0.004).length} of ${pages} page${pages === 1 ? "" : "s"} with differences`}
              </p>
            )}
            {mode === "text" && <ActionButton disabled={!ready || st.phase === "working"} onClick={run}>
              {res ? "Compare again" : "Compare PDF"}
            </ActionButton>}
          </aside>
        </div>
      )}
    </div>
  );
}
