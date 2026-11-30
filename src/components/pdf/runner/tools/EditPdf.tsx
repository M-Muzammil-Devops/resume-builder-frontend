"use client";

import { useCallback, useState } from "react";
import { FileType2 } from "lucide-react";
import { readFileBytes, runEditOp } from "@/lib/pdf/client";
import { editTextHit, fetchPdfLimits, type LimitHit, type ToolLimit } from "@/lib/pdf/limits";
import type { EditObj } from "@/lib/pdf/edit/types";
import { PdfEditor } from "../../editor/PdfEditor";
import { EditorPanel } from "../../editor/EditorPanel";
import { EditTextLayer, type TextEdits } from "../../editor/EditText";
import { type EditorTool, useEditor } from "../../editor/store";
import e from "../../editor/Editor.module.css";
import { SinglePdfTool } from "../frame";
import { UpgradeDialog, runnerStyles as s } from "../kit";

const TOOLS: EditorTool[] = ["select", "text", "image", "rect", "ellipse", "line", "arrow", "pen", "highlight", "underline", "strike", "whiteout", "note"];

export default function EditPdf() {
  const store = useEditor("text");
  const [editText, setEditText] = useState(false);
  const [edits, setEdits] = useState<TextEdits>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [hit, setHit] = useState<{ hit: LimitHit; tool: ToolLimit | null } | null>(null);
  const textCount = Object.keys(edits).length;
  const count = store.objs.length + textCount;

  const toggle = useCallback(async () => {
    if (editText) {
      setEditText(false);
      setEditing(null);
      return;
    }
    // Admin can make Edit Text Pro-only (Settings > PDF Tools). Default: Free under the Edit PDF limits.
    const limits = await fetchPdfLimits().catch(() => null);
    if (limits?.features?.editText && !limits.features.editText.allowed) {
      setHit({ hit: editTextHit(limits.plan), tool: limits.tools["pdf-editor"] ?? null });
      return;
    }
    store.setTool("select");
    store.setSelected(null);
    setEditText(true);
  }, [editText, store]);

  const onChange = useCallback((key: string, ed: TextEdits[string] | null) => {
    setEdits((m) => {
      const next = { ...m };
      if (ed) next[key] = ed;
      else delete next[key];
      return next;
    });
  }, []);

  return (
    <>
      <SinglePdfTool
        slug="pdf-editor"
        actionLabel="Save PDF"
        canRun={count > 0}
        onFile={() => {
          store.reset();
          setEdits({});
          setEditing(null);
        }}
        main={({ doc, pages }) =>
          doc && (
            <PdfEditor
              doc={doc}
              pages={pages}
              store={store}
              tools={TOOLS}
              toolbarExtra={
                <button
                  type="button"
                  className={`${e.tool} ${editText ? e.toolOn : ""}`}
                  aria-pressed={editText}
                  title="Edit Text: change the existing text"
                  aria-label="Edit Text"
                  data-testid="edit-text-toggle"
                  onClick={() => void toggle()}
                >
                  <FileType2 size={17} />
                  <span>Edit Text</span>
                </button>
              }
              extra={editText ? (n, k) => <EditTextLayer doc={doc} n={n} k={k} edits={edits} onChange={onChange} editing={editing} setEditing={setEditing} /> : undefined}
            />
          )
        }
        side={() => (
          <>
            <p className={s.sideTitle}>Edit PDF</p>
            {editText ? (
              <p className={s.muted}>Edit Text is on: click any dashed box to change that text. Press Esc to undo a box, or turn Edit Text off to add items.</p>
            ) : (
              <EditorPanel store={store} />
            )}
            <p className={s.count} data-testid="edit-count">
              {count} change{count === 1 ? "" : "s"}
              {textCount ? ` (${textCount} text edit${textCount === 1 ? "" : "s"})` : ""}
            </p>
            {textCount > 0 && (
              <button type="button" className={e.tool} onClick={() => setEdits({})}>
                Undo all text edits
              </button>
            )}
            <p className={s.muted}>Text supports English and اردو. Edits are merged into the PDF when you save; comments stay as PDF notes.</p>
          </>
        )}
        onRun={({ file, task }) =>
          void task.run(
            [file],
            async (progress) => {
              progress("Saving your edits…");
              const objs: EditObj[] = [...Object.values(edits), ...store.objs];
              return runEditOp("applyEdits", { name: file.name, bytes: await readFileBytes(file) }, objs, { suffix: "edited" });
            },
            textCount ? { feature: "edit-text" } : undefined
          )
        }
      />
      {hit && <UpgradeDialog hit={hit.hit} tool={hit.tool} onClose={() => setHit(null)} />}
    </>
  );
}
