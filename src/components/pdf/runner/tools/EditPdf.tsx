"use client";

import { readFileBytes, runEditOp } from "@/lib/pdf/client";
import { PdfEditor } from "../../editor/PdfEditor";
import { EditorPanel } from "../../editor/EditorPanel";
import { type EditorTool, useEditor } from "../../editor/store";
import { SinglePdfTool } from "../frame";
import { runnerStyles as s } from "../kit";

const TOOLS: EditorTool[] = ["select", "text", "image", "rect", "ellipse", "line", "arrow", "pen", "highlight", "underline", "strike", "whiteout", "note"];

export default function EditPdf() {
  const store = useEditor("text");
  const count = store.objs.length;
  return (
    <SinglePdfTool
      slug="pdf-editor"
      actionLabel="Save PDF"
      canRun={count > 0}
      onFile={() => store.reset()}
      main={({ doc, pages }) => doc && <PdfEditor doc={doc} pages={pages} store={store} tools={TOOLS} />}
      side={() => (
        <>
          <p className={s.sideTitle}>Edit PDF</p>
          <EditorPanel store={store} />
          <p className={s.count}>
            {count} change{count === 1 ? "" : "s"}
          </p>
          <p className={s.muted}>Text supports English and اردو. Edits are merged into the PDF when you save; comments stay as PDF notes.</p>
        </>
      )}
      onRun={({ file, task }) =>
        void task.run([file], async (progress) => {
          progress("Saving your edits…");
          return runEditOp("applyEdits", { name: file.name, bytes: await readFileBytes(file) }, store.objs, { suffix: "edited" });
        })
      }
    />
  );
}
