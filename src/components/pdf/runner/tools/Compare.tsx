"use client";

import { useMemo, useState } from "react";
import { ArrowLeftRight, Download, FileText, X } from "lucide-react";
import { downloadBytes, readFileBytes, runEditOp } from "@/lib/pdf/client";
import { diffTokens } from "@/lib/pdf/diff";
import type { DiffBox } from "@/lib/pdf/edit/types";
import { formatBytes } from "@/lib/pdf/limits";
import type { PdfDoc } from "@/lib/pdf/pdfjs";
import type { OutFile } from "@/lib/pdf/zip";
import { pageText, words } from "@/lib/pdf/text";
import { findPdfTool } from "@/components/nav/tools";
import e from "../../editor/Editor.module.css";
import { ActionButton, Dropzone, ErrorNote, LimitLine, UpgradeDialog, Working, cx, useTask, useToolLimits, runnerStyles as s } from "../kit";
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

const short = (t: string) => (t.length > 140 ? `${t.slice(0, 140)}…` : t);

export default function Compare() {
  const slug = "compare";
  const tool = findPdfTool(slug)!;
  const limits = useToolLimits(slug);
  const task = useTask(slug, limits.limits, limits.reload);
  const [files, setFiles] = useState<File[]>([]);
  const [res, setRes] = useState<Result | null>(null);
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
        <LimitLine plan={limits.limits?.plan} t={limits.tool} multi={false} />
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
            {ready && (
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
            {!res && <p className={s.muted}>Finds words that were removed (red, left) or added (green, right). Works on PDFs with real text, not scans.</p>}
            {res?.same && <p className={s.count}>No text differences found. ✅</p>}
            {res && !res.same && (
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
            <ActionButton disabled={!ready || st.phase === "working"} onClick={run}>
              {res ? "Compare again" : "Compare PDF"}
            </ActionButton>
          </aside>
        </div>
      )}
    </div>
  );
}
