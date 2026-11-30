"use client";

import { useState } from "react";
import { CalendarDays, PenTool } from "lucide-react";
import { readFileBytes, runEditOp } from "@/lib/pdf/client";
import type { TextObj } from "@/lib/pdf/edit/types";
import { PdfEditor } from "../../editor/PdfEditor";
import { EditorPanel } from "../../editor/EditorPanel";
import { SignatureDialog, type Signature } from "../../editor/SignatureDialog";
import { type EditorTool, objId, useEditor } from "../../editor/store";
import edStyles from "../../editor/Editor.module.css";
import { SinglePdfTool } from "../frame";
import { runnerStyles as s } from "../kit";

const TOOLS: EditorTool[] = ["select", "text"];

/** The page most visible in the editor right now (for "Add date"). */
function visiblePage(): number {
  let best = 1;
  let bestArea = 0;
  document.querySelectorAll<HTMLElement>("[data-page]").forEach((el) => {
    const r = el.getBoundingClientRect();
    const h = Math.max(0, Math.min(window.innerHeight, r.bottom) - Math.max(0, r.top));
    if (h > bestArea) {
      bestArea = h;
      best = Number(el.dataset.page) || 1;
    }
  });
  return best;
}

export default function SignPdf() {
  const store = useEditor("select");
  const [open, setOpen] = useState(false);
  const [sigs, setSigs] = useState<Signature[]>([]);
  const signed = store.objs.some((o) => o.kind === "image" && o.role === "signature");
  const place = (sg: Signature) => {
    const w = 150;
    store.setPending({ src: sg.src, mime: "image/png", w, h: (sg.h / sg.w) * w, role: "signature" });
    store.setTool("place");
  };
  const addDate = () => {
    const d = new Date();
    const text = d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
    const o: TextObj = { id: objId(), page: visiblePage(), kind: "text", x: 60, y: 60, w: 140, h: 14 * 1.3, text, font: "sans", size: 12, color: "#111827", bold: false, align: "left" };
    store.add(o);
    store.setTool("select");
  };
  return (
    <SinglePdfTool
      slug="sign"
      actionLabel="Sign PDF"
      canRun={store.objs.length > 0}
      onFile={() => store.reset()}
      main={({ doc, pages }) =>
        doc && (
          <PdfEditor
            doc={doc}
            pages={pages}
            store={store}
            tools={TOOLS}
            toolbarExtra={
              <>
                <button type="button" className={edStyles.tool} onClick={() => setOpen(true)} aria-label="Signature">
                  <PenTool size={17} />
                  <span>Signature</span>
                </button>
                <button type="button" className={edStyles.tool} onClick={addDate} aria-label="Date">
                  <CalendarDays size={17} />
                  <span>Date</span>
                </button>
              </>
            }
          />
        )
      }
      side={() => (
        <>
          <p className={s.sideTitle}>Sign PDF</p>
          <button type="button" className={edStyles.btn + " " + edStyles.btnMain} onClick={() => setOpen(true)}>
            {sigs.length ? "New signature" : "Create your signature"}
          </button>
          {sigs.length > 0 && (
            <>
              <p className={edStyles.label}>Your signatures · click, then click on the page</p>
              <div className={edStyles.sigList}>
                {sigs.map((sg, i) => (
                  <button key={i} type="button" className={edStyles.sigItem} onClick={() => place(sg)} aria-label={`Place signature ${i + 1}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={sg.src} alt="" />
                  </button>
                ))}
              </div>
            </>
          )}
          <EditorPanel store={store} compact />
          <p className={s.muted}>
            {signed ? "Drag the signature to move it, corners to resize. " : ""}This is a simple electronic signature (an image of your signature), not a certificate-based digital signature.
          </p>
          {open && (
            <SignatureDialog
              onClose={() => setOpen(false)}
              onDone={(sg) => {
                setSigs((l) => [sg, ...l].slice(0, 4));
                setOpen(false);
                place(sg);
              }}
            />
          )}
        </>
      )}
      onRun={({ file, task }) =>
        void task.run([file], async (progress) => {
          progress("Signing your PDF…");
          return runEditOp("applyEdits", { name: file.name, bytes: await readFileBytes(file) }, store.objs, { suffix: "signed" });
        })
      }
    />
  );
}
