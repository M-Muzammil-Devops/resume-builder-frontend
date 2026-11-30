"use client";

import { useEffect, useState } from "react";
import { ImagePlus } from "lucide-react";
import { readFileBytes, runPdfOp } from "@/lib/pdf/client";
import { prepareImage } from "@/lib/pdf/images";
import type { FontFamily, WmPos } from "@/lib/pdf/ops";
import { SinglePdfTool } from "../frame";
import { PagePreview } from "../pages";
import { Field, Seg, cx, runnerStyles as s } from "../kit";
import { StyleButtons, cssFamily } from "./common";
import { paintsBackground } from "@/lib/pdf/background";
import type { PdfDoc } from "@/lib/pdf/pdfjs";

const GRID: WmPos[] = ["tl", "tc", "tr", "ml", "center", "mr", "bl", "bc", "br"];

export default function WatermarkTool() {
  const [mode, setMode] = useState<"text" | "image">("text");
  const [text, setText] = useState("CONFIDENTIAL");
  const [size, setSize] = useState(48);
  const [color, setColor] = useState("#e5484d");
  const [bold, setBold] = useState(true);
  const [image, setImage] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [scale, setScale] = useState(40);
  const [opacity, setOpacity] = useState(35);
  const [angle, setAngle] = useState<"0" | "45" | "-45" | "90" | "180" | "270">("45");
  // BUG-1671 / BUG-1670
  const [family, setFamily] = useState<FontFamily>("helvetica");
  const [italic, setItalic] = useState(false);
  const [underline, setUnderline] = useState(false);
  const [layer, setLayer] = useState<"over" | "below">("over");
  const [position, setPosition] = useState<WmPos>("center");
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(0);
  const [last, setLast] = useState(0); // page count of the previewed file ("to the last page" in a batch)

  useEffect(() => {
    if (!image) return;
    const u = URL.createObjectURL(image);
    const f = requestAnimationFrame(() => setImageUrl(u));
    return () => {
      cancelAnimationFrame(f);
      URL.revokeObjectURL(u);
      setImageUrl(null);
    };
  }, [image]);

  const stamp = (k: number, page: { w: number; h: number }) => {
    const style: React.CSSProperties = { opacity: opacity / 100, transform: `translate(-50%, -50%) rotate(${-Number(angle)}deg)` };
    const node =
      mode === "text" ? (
        <span className={s.wmText} style={{ ...style, fontSize: size * k, color, fontWeight: bold ? 700 : 400, fontFamily: cssFamily(family), fontStyle: italic ? "italic" : "normal", textDecoration: underline ? "underline" : "none" }}>
          {text || " "}
        </span>
      ) : imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt="" className={s.wmImg} style={{ ...style, maxWidth: `${scale}%`, maxHeight: `${scale}%` }} />
      ) : null;
    if (!node) return null;
    const spot = (pos: WmPos): [string, string] => {
      const pad = 36 * k;
      const x = pos.endsWith("l") ? `calc(${pad}px + 12%)` : pos.endsWith("r") ? `calc(88% - ${pad}px)` : "50%";
      const y = pos.startsWith("t") ? `calc(${pad}px + 6%)` : pos.startsWith("b") ? `calc(94% - ${pad}px)` : "50%";
      return [x, y];
    };
    if (position === "tile") {
      const cols = Math.max(2, Math.round(page.w / 220));
      const rows = Math.max(2, Math.round(page.h / 160));
      return Array.from({ length: cols * rows }, (_, i) => (
        <span key={i} className={s.wmSpot} style={{ left: `${((i % cols) + 0.5) * (100 / cols)}%`, top: `${(Math.floor(i / cols) + 0.5) * (100 / rows)}%` }}>
          {node}
        </span>
      ));
    }
    const [x, y] = spot(position);
    return (
      <span className={s.wmSpot} style={{ left: x, top: y }}>
        {node}
      </span>
    );
  };

  return (
    <SinglePdfTool
      slug="watermark"
      actionLabel="Add watermark"
      onPages={(pages) => {
        setFrom(1);
        setTo(pages);
        setLast(pages);
      }}
      canRun={() => (mode === "text" ? text.trim().length > 0 : Boolean(image))}
      main={({ doc, pages }) => (
        <div className={s.previewWrap}>
          <PagePreview doc={doc} n={Math.max(1, Math.min(pages, from))} overlay={stamp} />
          <p className={s.muted}>Preview (approximate)</p>
        </div>
      )}
      side={({ pages, doc }) => (
        <>
          <p className={s.sideTitle}>Watermark options</p>
          <Seg label="Watermark type" value={mode} options={[["text", "Text"], ["image", "Image"]]} onChange={setMode} />
          {mode === "text" ? (
            <>
              <Field label="Text">
                <input className={s.input} value={text} maxLength={120} onChange={(e) => setText(e.target.value)} />
              </Field>
              <div className={s.two}>
                <Field label="Font size">
                  <input className={s.input} type="number" min={8} max={200} value={size} onChange={(e) => setSize(Math.max(8, Math.min(200, Number(e.target.value) || 48)))} />
                </Field>
                <Field label="Color">
                  <input className={cx(s.input, s.color)} type="color" value={color} onChange={(e) => setColor(e.target.value)} />
                </Field>
              </div>
              <Field label="Font">
                <Seg label="Font" value={family} options={[["helvetica", "Arial"], ["times", "Times"], ["courier", "Courier"]]} onChange={setFamily} />
              </Field>
              <StyleButtons bold={bold} italic={italic} underline={underline} onBold={setBold} onItalic={setItalic} onUnderline={setUnderline} />
            </>
          ) : (
            <>
              <label className={s.ghostBtn}>
                <ImagePlus size={16} aria-hidden="true" /> {image ? "Change image" : "Choose image"}
                <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => setImage(e.target.files?.[0] ?? null)} />
              </label>
              {image && <p className={s.muted}>{image.name}</p>}
              <Field label={`Size: ${scale}% of the page`}>
                <input type="range" min={5} max={100} value={scale} onChange={(e) => setScale(Number(e.target.value))} />
              </Field>
            </>
          )}
          <div className={s.field}>
            <span>Position</span>
            <div className={s.posGrid3} role="radiogroup" aria-label="Position">
              {GRID.map((v) => (
                <button key={v} type="button" role="radio" aria-checked={position === v} aria-label={v} className={cx(s.posCell, position === v && s.posOn)} onClick={() => setPosition(v)} />
              ))}
            </div>
            <label className={s.check}>
              <input type="checkbox" checked={position === "tile"} onChange={(e) => setPosition(e.target.checked ? "tile" : "center")} /> Repeat across the page (tile)
            </label>
          </div>
          <Field label={`Opacity: ${opacity}%`}>
            <input type="range" min={5} max={100} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} />
          </Field>
          <Field label="Rotation">
            <Seg label="Rotation" value={angle} options={[["0", "0°"], ["45", "45°"], ["-45", "-45°"], ["90", "90°"], ["180", "180°"], ["270", "270°"]]} onChange={setAngle} />
          </Field>
          <Field label="Layer">
            <Seg label="Layer" value={layer} options={[["over", "Over the content"], ["below", "Below the content"]]} onChange={setLayer} />
          </Field>
          {layer === "below" && <BelowNote doc={doc} n={Math.max(1, from)} />}
          <div className={s.two}>
            <Field label="From page">
              <input className={s.input} type="number" min={1} max={pages} value={from} onChange={(e) => setFrom(Math.max(1, Math.min(pages, Number(e.target.value) || 1)))} />
            </Field>
            <Field label="To page">
              <input className={s.input} type="number" min={from} max={pages} value={to || pages} onChange={(e) => setTo(Math.max(from, Math.min(pages, Number(e.target.value) || pages)))} />
            </Field>
          </div>
        </>
      )}
      batch={async (f) => {
        const img = mode === "image" && image ? await prepareImage(image) : undefined;
        return runPdfOp(
          "watermark",
          { name: f.name, bytes: await readFileBytes(f) },
          { mode, text, size, color, bold, image: img, scale: scale / 100, opacity: opacity / 100, angle: Number(angle), position, from, to: !to || to >= last ? 100000 : to, family, italic, underline, layer }
        );
      }}
      onRun={({ file, pages, task }) =>
        void task.run([file], async () => {
          const img = mode === "image" && image ? await prepareImage(image) : undefined;
          return runPdfOp(
            "watermark",
            { name: file.name, bytes: await readFileBytes(file) },
            { mode, text, size, color, bold, image: img, scale: scale / 100, opacity: opacity / 100, angle: Number(angle), position, from, to: to || pages, family, italic, underline, layer }
          );
        })
      }
    />
  );
}

/** BUG-1732: "Below the content" is hidden on pages that paint their own background: say so before the run. */
function BelowNote({ doc, n }: { doc: PdfDoc | null; n: number }) {
  const [opaque, setOpaque] = useState<{ doc: PdfDoc; n: number; yes: boolean } | null>(null);
  useEffect(() => {
    if (!doc) return;
    let alive = true;
    paintsBackground(doc, n)
      .then((yes) => alive && setOpaque({ doc, n, yes }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [doc, n]);
  if (opaque && opaque.doc === doc && opaque.n === n && opaque.yes)
    return (
      <p className={s.warn} role="alert" data-testid="wm-below-hidden">
        Page {n} of this PDF has its own white background (like PDFs exported from a browser, Word or a scanner), so a watermark below the content will not show. Choose &quot;Over the content&quot; and lower the opacity instead.
      </p>
    );
  return <p className={s.muted}>Below the content, the watermark only shows where the page has no background of its own.</p>;
}
