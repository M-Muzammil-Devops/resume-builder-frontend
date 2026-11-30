"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import e from "./Editor.module.css";

export type Signature = { src: string; w: number; h: number };
type Tab = "draw" | "type" | "upload";
const cx = (...n: Array<string | false | null | undefined>) => n.filter(Boolean).join(" ");
const INKS = ["#111827", "#1d4ed8", "#b91c1c"];
const FONTS = [
  ["RBSigGreat", "Great Vibes"],
  ["RBSigSacramento", "Sacramento"],
  ["RBSigCaveat", "Caveat"],
] as const;

/** Trims transparent edges of a canvas and returns a PNG (with a small margin). */
function trimmed(c: HTMLCanvasElement): Signature | null {
  const ctx = c.getContext("2d")!;
  const { width, height } = c;
  const data = ctx.getImageData(0, 0, width, height).data;
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data[(y * width + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return null;
  const m = 6;
  x0 = Math.max(0, x0 - m);
  y0 = Math.max(0, y0 - m);
  x1 = Math.min(width - 1, x1 + m);
  y1 = Math.min(height - 1, y1 + m);
  const out = document.createElement("canvas");
  out.width = x1 - x0 + 1;
  out.height = y1 - y0 + 1;
  out.getContext("2d")!.drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  const sig = { src: out.toDataURL("image/png"), w: out.width, h: out.height };
  out.width = out.height = 0;
  return sig;
}

function DrawPad({ ink, padRef }: { ink: string; padRef: React.RefObject<HTMLCanvasElement | null> }) {
  const last = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const c = padRef.current;
    if (!c) return;
    const r = c.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(r.width * dpr);
    c.height = Math.round(r.height * dpr);
  }, [padRef]);
  const at = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    const c = ev.currentTarget;
    const r = c.getBoundingClientRect();
    return { x: ((ev.clientX - r.left) / r.width) * c.width, y: ((ev.clientY - r.top) / r.height) * c.height };
  };
  return (
    <canvas
      ref={padRef}
      className={e.pad}
      aria-label="Draw your signature here"
      onPointerDown={(ev) => {
        ev.currentTarget.setPointerCapture(ev.pointerId);
        last.current = at(ev);
      }}
      onPointerMove={(ev) => {
        if (!last.current) return;
        const c = ev.currentTarget;
        const ctx = c.getContext("2d")!;
        const p = at(ev);
        ctx.strokeStyle = ink;
        ctx.lineWidth = Math.max(2, c.width / 220);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(last.current.x, last.current.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        last.current = p;
      }}
      onPointerUp={() => (last.current = null)}
      onPointerCancel={() => (last.current = null)}
    />
  );
}

async function typedSignature(text: string, font: string, ink: string): Promise<Signature | null> {
  await document.fonts.load(`96px ${font}`, text).catch(() => undefined);
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  ctx.font = `96px ${font}`;
  const w = Math.ceil(ctx.measureText(text).width) + 60;
  c.width = Math.min(2400, w);
  c.height = 180;
  ctx.font = `96px ${font}`;
  ctx.fillStyle = ink;
  ctx.textBaseline = "middle";
  ctx.fillText(text, 30, 95);
  const out = trimmed(c);
  c.width = c.height = 0;
  return out;
}

async function uploadedSignature(file: File, clearWhite: boolean): Promise<Signature | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, c.width, c.height);
    if (clearWhite) {
      const d = ctx.getImageData(0, 0, c.width, c.height);
      for (let i = 0; i < d.data.length; i += 4) {
        const l = 0.299 * d.data[i] + 0.587 * d.data[i + 1] + 0.114 * d.data[i + 2];
        if (l > 215) d.data[i + 3] = 0;
        else if (l > 170) d.data[i + 3] = Math.round(((215 - l) / 45) * d.data[i + 3]);
      }
      ctx.putImageData(d, 0, 0);
    }
    const out = trimmed(c);
    c.width = c.height = 0;
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function SignatureDialog({ onClose, onDone }: { onClose: () => void; onDone: (s: Signature) => void }) {
  const [tab, setTab] = useState<Tab>("draw");
  const [ink, setInk] = useState(INKS[0]);
  const [name, setName] = useState("");
  const [font, setFont] = useState<string>(FONTS[0][0]);
  const [file, setFile] = useState<File | null>(null);
  const [clearWhite, setClearWhite] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const pad = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const k = (ev: KeyboardEvent) => ev.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const done = async () => {
    setErr(null);
    let sg: Signature | null = null;
    if (tab === "draw" && pad.current) sg = trimmed(pad.current);
    if (tab === "type" && name.trim()) sg = await typedSignature(name.trim(), font, ink);
    if (tab === "upload" && file) sg = await uploadedSignature(file, clearWhite).catch(() => null);
    if (!sg) return setErr(tab === "draw" ? "Draw your signature first." : tab === "type" ? "Type your name first." : "Choose an image of your signature.");
    onDone(sg);
  };
  return createPortal(
    <div className={e.dlgBack} onPointerDown={(ev) => ev.target === ev.currentTarget && onClose()}>
      <div className={e.dlg} role="dialog" aria-modal="true" aria-label="Create signature">
        <div className={e.row} style={{ justifyContent: "space-between" }}>
          <h3>Your signature</h3>
          <button type="button" className={e.btn} style={{ height: 34, padding: "0 10px" }} onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className={e.tabs} role="tablist">
          {(["draw", "type", "upload"] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className={cx(e.tabBtn, tab === t && e.tabOn)} onClick={() => setTab(t)}>
              {t === "draw" ? "Draw" : t === "type" ? "Type" : "Upload"}
            </button>
          ))}
        </div>
        {tab !== "upload" && (
          <div className={e.row} role="radiogroup" aria-label="Ink color">
            {INKS.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={ink === c} aria-label={`Ink ${c}`} className={cx(e.dot, ink === c && e.dotOn)} style={{ background: c }} onClick={() => setInk(c)} />
            ))}
          </div>
        )}
        {tab === "draw" && (
          <>
            <DrawPad ink={ink} padRef={pad} />
            <div className={e.row}>
              <button
                type="button"
                className={e.btn}
                onClick={() => {
                  const c = pad.current;
                  c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
                }}
              >
                Clear
              </button>
            </div>
          </>
        )}
        {tab === "type" && (
          <>
            <input className={e.typed} value={name} maxLength={60} placeholder="Type your name" aria-label="Your name" onChange={(ev) => setName(ev.target.value)} />
            <div className={e.sigFonts} role="radiogroup" aria-label="Style">
              {FONTS.map(([f, label]) => (
                <button key={f} type="button" role="radio" aria-checked={font === f} aria-label={label} className={cx(e.sigFont, font === f && e.sigFontOn)} style={{ fontFamily: f, color: ink }} onClick={() => setFont(f)}>
                  {name.trim() || "Your Name"}
                </button>
              ))}
            </div>
          </>
        )}
        {tab === "upload" && (
          <>
            <input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Signature image" onChange={(ev) => setFile(ev.target.files?.[0] ?? null)} />
            <label className={e.row}>
              <input type="checkbox" checked={clearWhite} onChange={(ev) => setClearWhite(ev.target.checked)} /> Remove white background
            </label>
          </>
        )}
        {err && <p style={{ margin: 0, color: "#e5484d", fontWeight: 700, fontSize: 13 }}>{err}</p>}
        <div className={e.dlgActs}>
          <button type="button" className={e.btn} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={cx(e.btn, e.btnMain)} onClick={() => void done()}>
            Use signature
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
