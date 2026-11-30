"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Crop as CropIcon, RotateCw } from "lucide-react";
import { runPdfOp } from "@/lib/pdf/client";
import { prepareImage } from "@/lib/pdf/images";
import type { PageSize } from "@/lib/pdf/ops";
import { MultiFileTool } from "../frame";
import { SortableGrid } from "../Sortable";
import { Field, Seg, cx, runnerStyles as s } from "../kit";
import { CropBox, type M } from "./Crop";
import { newId } from "./common";

type Filter = "color" | "gray" | "scan" | "bw";
type Item = { id: string; file: File; url: string | null; crop: M; rotate: number; auto: boolean };
const NONE: M = { top: 0, right: 0, bottom: 0, left: 0 };

/** Light document finder: Otsu threshold + largest bright region on a 320 px copy. Returns margins in %. */
function detectPaper(img: HTMLImageElement): M | null {
  const k = 320 / Math.max(img.naturalWidth, img.naturalHeight);
  const w = Math.max(8, Math.round(img.naturalWidth * k));
  const h = Math.max(8, Math.round(img.naturalHeight * k));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  c.width = c.height = 0;
  const g = new Uint8Array(w * h);
  const hist = new Uint32Array(256);
  for (let i = 0; i < w * h; i++) {
    const v = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8;
    g[i] = v;
    hist[v]++;
  }
  // Otsu
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let t = 128;
  const total = w * h;
  for (let i = 0; i < 256; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) {
      best = between;
      t = i;
    }
  }
  // Largest 4-connected bright region.
  const seen = new Uint8Array(w * h);
  const q = new Int32Array(w * h);
  let bestBox: [number, number, number, number] | null = null;
  let bestArea = 0;
  for (let s0 = 0; s0 < w * h; s0++) {
    if (seen[s0] || g[s0] <= t) continue;
    let head = 0;
    let tail = 0;
    q[tail++] = s0;
    seen[s0] = 1;
    let x0 = w;
    let y0 = h;
    let x1 = 0;
    let y1 = 0;
    while (head < tail) {
      const p = q[head++];
      const x = p % w;
      const y = (p / w) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
      for (const n of nb) {
        if (n >= 0 && !seen[n] && g[n] > t) {
          seen[n] = 1;
          q[tail++] = n;
        }
      }
    }
    if (tail > bestArea) {
      bestArea = tail;
      bestBox = [x0, y0, x1, y1];
    }
  }
  if (!bestBox || bestArea < total * 0.15) return null;
  const [x0, y0, x1, y1] = bestBox;
  const bw = (x1 - x0 + 1) / w;
  const bh = (y1 - y0 + 1) / h;
  if (bw > 0.97 && bh > 0.97) return null;
  const pct = (v: number) => Math.max(0, Math.round(v * 1000) / 10);
  return { left: pct(x0 / w + 0.005), top: pct(y0 / h + 0.005), right: pct(1 - (x1 + 1) / w + 0.005), bottom: pct(1 - (y1 + 1) / h + 0.005) };
}

/** Crop, rotate and filter one photo -> JPEG bytes. */
async function render(it: Item, filter: Filter): Promise<Uint8Array> {
  const img = new Image();
  img.src = it.url!;
  await img.decode();
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const sx = (it.crop.left / 100) * W;
  const sy = (it.crop.top / 100) * H;
  const sw = Math.max(1, W - sx - (it.crop.right / 100) * W);
  const sh = Math.max(1, H - sy - (it.crop.bottom / 100) * H);
  const k = Math.min(1, 2600 / Math.max(sw, sh));
  const cw = Math.round(sw * k);
  const ch = Math.round(sh * k);
  const turned = it.rotate === 90 || it.rotate === 270;
  const c = document.createElement("canvas");
  c.width = turned ? ch : cw;
  c.height = turned ? cw : ch;
  const ctx = c.getContext("2d", { willReadFrequently: filter !== "color" })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((it.rotate * Math.PI) / 180);
  ctx.drawImage(img, sx, sy, sw, sh, -cw / 2, -ch / 2, cw, ch);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (filter !== "color") {
    const d = ctx.getImageData(0, 0, c.width, c.height);
    const px = d.data;
    const hist = new Uint32Array(256);
    for (let i = 0; i < px.length; i += 4) {
      const v = (px[i] * 77 + px[i + 1] * 150 + px[i + 2] * 29) >> 8;
      px[i] = v;
      hist[v]++;
    }
    // Levels: 4% darkest -> black, 70% point -> white (removes the grey paper look).
    const n = px.length / 4;
    let acc = 0;
    let lo = 0;
    let hi = 255;
    for (let i = 0; i < 256; i++) {
      acc += hist[i];
      if (acc < n * 0.04) lo = i;
      if (acc < n * 0.7) hi = i;
    }
    hi = Math.max(lo + 30, Math.min(255, hi + 10));
    for (let i = 0; i < px.length; i += 4) {
      let v = px[i];
      if (filter !== "gray") v = Math.max(0, Math.min(255, ((v - lo) * 255) / (hi - lo)));
      if (filter === "bw") v = v > 150 ? 255 : 0;
      px[i] = px[i + 1] = px[i + 2] = v;
    }
    ctx.putImageData(d, 0, 0);
  }
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", filter === "bw" ? 0.8 : 0.85));
  c.width = c.height = 0;
  if (!blob) throw new Error("Could not process a photo.");
  return new Uint8Array(await blob.arrayBuffer());
}

function Thumb({ it, onEdit, onRotate }: { it: Item; onEdit: () => void; onRotate: () => void }) {
  const m = it.crop;
  return (
    <div className={s.page}>
      <div className={s.thumb} style={{ aspectRatio: "3 / 4" }}>
        {it.url ? (
          <div style={{ position: "relative", maxWidth: "100%", maxHeight: "100%", transform: `rotate(${it.rotate}deg)` }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={it.url} alt={it.file.name} style={{ maxHeight: 180 }} />
            <span style={{ position: "absolute", left: `${m.left}%`, top: `${m.top}%`, right: `${m.right}%`, bottom: `${m.bottom}%`, border: "2px solid #e5484d", boxShadow: "0 0 0 999px rgba(15,23,42,.45)" }} />
          </div>
        ) : (
          <span className={s.thumbSkel} />
        )}
      </div>
      <div className={s.rowBtns} style={{ justifyContent: "center" }}>
        <button type="button" className={s.iconBtn} aria-label="Edit crop" title="Crop" onClick={onEdit} onPointerDown={(ev) => ev.stopPropagation()}>
          <CropIcon size={15} aria-hidden="true" />
        </button>
        <button type="button" className={s.iconBtn} aria-label="Rotate" title="Rotate" onClick={onRotate} onPointerDown={(ev) => ev.stopPropagation()}>
          <RotateCw size={15} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export default function ScanTool() {
  const [items, setItems] = useState<Item[]>([]);
  const [filter, setFilter] = useState<Filter>("scan");
  const [size, setSize] = useState<PageSize>("a4");
  // BUG-1684: orientation, margin and one-PDF-per-scan, like JPG to PDF
  const [orientation, setOrientation] = useState<"auto" | "portrait" | "landscape">("auto");
  const [margin, setMargin] = useState<"0" | "20" | "40">("0");
  const [merge, setMerge] = useState(true);
  const [editing, setEditing] = useState<string | null>(null);
  const cam = useRef<HTMLInputElement>(null);
  const urls = useRef(new Set<string>());
  useEffect(() => {
    const set = urls.current;
    return () => set.forEach((u) => URL.revokeObjectURL(u));
  }, []);
  const files = items.map((i) => i.file);
  // Decode new photos (EXIF upright) and detect the paper.
  useEffect(() => {
    const todo = items.filter((i) => !i.url);
    if (!todo.length) return;
    let alive = true;
    (async () => {
      for (const it of todo) {
        try {
          const p = await prepareImage(it.file);
          const url = URL.createObjectURL(new Blob([p.bytes as BlobPart], { type: p.type === "png" ? "image/png" : "image/jpeg" }));
          urls.current.add(url);
          const img = new Image();
          img.src = url;
          await img.decode();
          const crop = detectPaper(img) ?? NONE;
          if (!alive) return;
          setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, url, crop, auto: crop !== NONE } : x)));
        } catch {
          if (alive) setItems((prev) => prev.filter((x) => x.id !== it.id));
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [items]);
  const setFiles = (f: File[] | ((prev: File[]) => File[])) => {
    const next = typeof f === "function" ? f(files) : f;
    setItems((prev) => next.map((file) => prev.find((p) => p.file === file) ?? { id: newId(), file, url: null, crop: NONE, rotate: 0, auto: false }));
  };
  const cur = items.find((i) => i.id === editing);
  const upd = (id: string, patch: Partial<Item>) => setItems((prev) => prev.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  return (
    <MultiFileTool
      slug="scan"
      accept="image/*"
      pickLabel="Take or select photos"
      hint={(mb, n) => (mb ? `Photos of paper documents · up to ${n} photos, ${mb} MB each` : "Photos of paper documents")}
      files={files}
      setFiles={setFiles}
      minFiles={1}
      actionLabel="Create PDF"
      body={
        <>
          {cur?.url && (
            <div className={s.previewWrap}>
              <div data-crop-host style={{ position: "relative", maxWidth: "100%", width: 420 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={cur.url} alt="Crop the photo" style={{ width: "100%", display: "block" }} draggable={false} />
                <CropBox m={cur.crop} onChange={(m) => upd(cur.id, { crop: m })} />
              </div>
              <div className={s.rowBtns}>
                <button type="button" className={s.ghostBtn} onClick={() => upd(cur.id, { crop: NONE })}>
                  Full photo
                </button>
                <button type="button" className={cx(s.ghostBtn)} onClick={() => setEditing(null)}>
                  Done
                </button>
              </div>
            </div>
          )}
          <SortableGrid
            items={items}
            onChange={setItems}
            label="Scans (drag to reorder)"
            render={(it) => <Thumb it={it} onEdit={() => setEditing(it.id)} onRotate={() => upd(it.id, { rotate: (it.rotate + 90) % 360 })} />}
          />
          <input
            ref={cam}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(ev) => {
              const list = Array.from(ev.target.files ?? []);
              ev.target.value = "";
              if (list.length) setFiles((prev) => [...prev, ...list]);
            }}
          />
          <button type="button" className={s.ghostBtn} onClick={() => cam.current?.click()}>
            <Camera size={16} aria-hidden="true" /> Take a photo
          </button>
        </>
      }
      side={
        <>
          <p className={s.sideTitle}>Scan options</p>
          <Field label="Look">
            <Seg label="Look" value={filter} options={[["scan", "Scan"], ["bw", "B&W"], ["gray", "Gray"], ["color", "Color"]]} onChange={setFilter} />
          </Field>
          <Field label="Page size">
            <Seg label="Page size" value={size} options={[["a4", "A4"], ["letter", "Letter"], ["fit", "Fit photo"]]} onChange={setSize} />
          </Field>
          {size !== "fit" && (
            <>
              <Field label="Orientation">
                <Seg label="Orientation" value={orientation} options={[["auto", "Auto"], ["portrait", "Portrait"], ["landscape", "Landscape"]]} onChange={setOrientation} />
              </Field>
              <Field label="Margin">
                <Seg label="Margin" value={margin} options={[["0", "None"], ["20", "Small"], ["40", "Big"]]} onChange={setMargin} />
              </Field>
            </>
          )}
          {items.length > 1 && (
            <label className={s.check}>
              <input type="checkbox" checked={merge} onChange={(e) => setMerge(e.target.checked)} data-testid="scan-merge" /> Merge all scans in one PDF
            </label>
          )}
          <p className={s.count}>
            {items.length} scan{items.length === 1 ? "" : "s"} · {items.filter((i) => i.auto).length} auto-cropped
          </p>
          <p className={s.muted}>The paper is found automatically on a plain background. Use the crop button to fix it.</p>
        </>
      }
      onRun={(task) =>
        void task.run(files, async (progress) => {
          const images = [];
          for (let i = 0; i < items.length; i++) {
            progress(`Processing scan ${i + 1} of ${items.length}…`, i / items.length);
            if (!items[i].url) throw new Error("Photos are still loading. Try again in a moment.");
            images.push({ name: items[i].file.name.replace(/\.[^.]+$/, "") || "scan", bytes: await render(items[i], filter), type: "jpg" as const });
          }
          progress("Building your PDF…");
          const out = await runPdfOp("imagesToPdf", images, { size, orientation: size === "fit" ? "auto" : orientation, margin: size === "fit" ? 0 : Number(margin), separate: !merge });
          const day = new Date().toISOString().slice(0, 10);
          return { ...out, file: { ...out.file, name: out.file.name.endsWith(".zip") ? `scans-${day}.zip` : `scan-${day}.pdf` } };
        })
      }
    />
  );
}
