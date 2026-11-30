"use client";

import { useRef, useState } from "react";
import { readFileBytes, runPdfOp } from "@/lib/pdf/client";
import { SinglePdfTool } from "../frame";
import { PagePreview } from "../pages";
import { Field, Seg, runnerStyles as s } from "../kit";

export type M = { top: number; right: number; bottom: number; left: number };
type Handle = "move" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
const MIN = 10; // % of the page that must stay

/** Crop box editor: drag the box or its handles (margins in % of the page as the reader sees it). */
export function CropBox({ m, onChange }: { m: M; onChange: (m: M) => void }) {
  const start = useRef<{ x: number; y: number; m: M; h: Handle; w: number; hgt: number } | null>(null);
  const down = (e: React.PointerEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const h = (e.currentTarget.dataset.h || "move") as Handle;
    const host = (e.currentTarget as HTMLElement).closest("[data-crop-host]") as HTMLElement | null;
    if (!host) return;
    const r = host.getBoundingClientRect();
    start.current = { x: e.clientX, y: e.clientY, m, h, w: r.width, hgt: r.height };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    const st = start.current;
    if (!st) return;
    const dx = ((e.clientX - st.x) / st.w) * 100;
    const dy = ((e.clientY - st.y) / st.hgt) * 100;
    const n = { ...st.m };
    const clamp = (v: number) => Math.max(0, Math.min(100 - MIN, v));
    if (st.h === "move") {
      const ddx = Math.max(-st.m.left, Math.min(st.m.right, dx));
      const ddy = Math.max(-st.m.top, Math.min(st.m.bottom, dy));
      n.left = st.m.left + ddx;
      n.right = st.m.right - ddx;
      n.top = st.m.top + ddy;
      n.bottom = st.m.bottom - ddy;
    } else {
      if (st.h.includes("n")) n.top = clamp(Math.min(st.m.top + dy, 100 - st.m.bottom - MIN));
      if (st.h.includes("s")) n.bottom = clamp(Math.min(st.m.bottom - dy, 100 - st.m.top - MIN));
      if (st.h.includes("w")) n.left = clamp(Math.min(st.m.left + dx, 100 - st.m.right - MIN));
      if (st.h.includes("e")) n.right = clamp(Math.min(st.m.right - dx, 100 - st.m.left - MIN));
    }
    onChange(n);
  };
  const up = () => (start.current = null);
  const handles: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
  return (
    <div className={s.cropHost} data-crop-host onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className={s.cropShade} style={{ clipPath: `polygon(0 0,100% 0,100% 100%,0 100%,0 0,${m.left}% ${m.top}%,${m.left}% ${100 - m.bottom}%,${100 - m.right}% ${100 - m.bottom}%,${100 - m.right}% ${m.top}%,${m.left}% ${m.top}%)` }} />
      <div className={s.cropBox} style={{ left: `${m.left}%`, top: `${m.top}%`, right: `${m.right}%`, bottom: `${m.bottom}%` }} data-h="move" onPointerDown={down} role="presentation">
        {handles.map((h) => (
          <span key={h} data-h={h} className={`${s.cropHandle} ${s[`h_${h}`]}`} onPointerDown={down} />
        ))}
      </div>
    </div>
  );
}

export default function CropTool() {
  const [m, setM] = useState<M>({ top: 5, right: 5, bottom: 5, left: 5 });
  const [scope, setScope] = useState<"all" | "one">("all");
  const [page, setPage] = useState(1);
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const setSide = (k: keyof M, v: number) => {
    const opp: Record<keyof M, keyof M> = { top: "bottom", bottom: "top", left: "right", right: "left" };
    setM((prev) => ({ ...prev, [k]: Math.max(0, Math.min(100 - MIN - prev[opp[k]], v || 0)) }));
  };
  return (
    <SinglePdfTool
      slug="crop"
      actionLabel="Crop PDF"
      onFile={() => setPage(1)}
      main={({ doc, pages }) => (
        <div className={s.previewWrap}>
          <PagePreview doc={doc} n={Math.min(page, pages)} width={380} overlay={() => <CropBox m={m} onChange={setM} />} />
          <div className={s.pager}>
            <button type="button" className={s.linkBtn} disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              ‹ Prev
            </button>
            <span>
              Page {Math.min(page, pages)} of {pages}
            </span>
            <button type="button" className={s.linkBtn} disabled={page >= pages} onClick={() => setPage((p) => Math.min(pages, p + 1))}>
              Next ›
            </button>
          </div>
        </div>
      )}
      side={() => (
        <>
          <p className={s.sideTitle}>Crop options</p>
          <p className={s.muted}>Drag the box or its corners on the preview, or type the margins (% of the page).</p>
          <div className={s.two}>
            {(["top", "bottom", "left", "right"] as const).map((k) => (
              <Field key={k} label={`${k[0].toUpperCase()}${k.slice(1)} %`}>
                <input className={s.input} type="number" min={0} max={90} step={0.5} value={r1(m[k])} onChange={(e) => setSide(k, Number(e.target.value))} />
              </Field>
            ))}
          </div>
          <Field label="Apply to">
            <Seg label="Apply to" value={scope} options={[["all", "All pages"], ["one", "This page only"]]} onChange={setScope} />
          </Field>
          <button type="button" className={s.linkBtn} onClick={() => setM({ top: 0, right: 0, bottom: 0, left: 0 })}>
            Reset crop
          </button>
        </>
      )}
      canRun={() => m.top + m.bottom + m.left + m.right > 0}
      onRun={({ file, pages, task }) =>
        void task.run([file], async () =>
          runPdfOp("crop", { name: file.name, bytes: await readFileBytes(file) }, { ...m, unit: "pct" }, scope === "one" ? [Math.min(page, pages)] : [])
        )
      }
    />
  );
}
