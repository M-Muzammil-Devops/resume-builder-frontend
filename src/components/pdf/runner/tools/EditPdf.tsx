"use client";

import { useCallback, useEffect, useState } from "react";
import { FileType2 } from "lucide-react";
import { readFileBytes, runEditOp } from "@/lib/pdf/client";
import { editTextHit, fetchPdfLimits, type LimitHit, type ToolLimit } from "@/lib/pdf/limits";
import { ATTACH_MAX, RTL_RE, editChanged, type Attachment, type Bookmark, type EditObj, type TextEditObj } from "@/lib/pdf/edit/types";
import { pagesWithOldText, renderForFlatten } from "@/lib/pdf/edit/verify";
import { PdfEditor } from "../../editor/PdfEditor";
import { EditorPanel } from "../../editor/EditorPanel";
import { EditTextLayer, type TextEdits } from "../../editor/EditText";
import { type EditorTool, useEditor } from "../../editor/store";
import e from "../../editor/Editor.module.css";
import { SinglePdfTool } from "../frame";
import { UpgradeDialog, runnerStyles as s } from "../kit";

const TOOLS: EditorTool[] = ["select", "text", "image", "rect", "ellipse", "line", "arrow", "pen", "highlight", "marker", "underline", "squiggly", "strike", "whiteout", "note", "symbol", "link"];

/** 1-based page that fills most of the viewport. */
function pageInView(): number {
  let best = 1;
  let area = 0;
  document.querySelectorAll<HTMLElement>("[data-page]").forEach((el) => {
    const r = el.getBoundingClientRect();
    const h = Math.max(0, Math.min(window.innerHeight, r.bottom) - Math.max(0, r.top));
    if (h > area) {
      area = h;
      best = Number(el.dataset.page) || 1;
    }
  });
  return best;
}

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(n < 1024 * 1024 ? 2 : 1)} MB`;

/** BUG-1660: bookmarks (outline) and file attachments saved with the edits. */
function Extras({ pages, marks, setMarks, files, setFiles }: { pages: number; marks: Bookmark[]; setMarks: (f: (l: Bookmark[]) => Bookmark[]) => void; files: File[]; setFiles: (f: File[]) => void }) {
  const [err, setErr] = useState<string | null>(null);
  const total = files.reduce((a, f) => a + f.size, 0);
  return (
    <details className={s.advanced} data-testid="edit-extras">
      <summary>Bookmarks &amp; attachments</summary>
      <p className={e.label}>Bookmarks</p>
      {marks.map((b, i) => (
        <div key={i} className={e.row}>
          <input className={e.typed} style={{ height: 32, flex: 1, minWidth: 0 }} value={b.title} maxLength={200} aria-label={`Bookmark ${i + 1} title`} onChange={(ev) => setMarks((l) => l.map((x, k) => (k === i ? { ...x, title: ev.target.value } : x)))} />
          <input
            className={cx(e.typed, e.small)}
            style={{ height: 32 }}
            type="number"
            min={1}
            max={pages}
            value={b.page}
            aria-label={`Bookmark ${i + 1} page`}
            onChange={(ev) => setMarks((l) => l.map((x, k) => (k === i ? { ...x, page: Math.max(1, Math.min(pages, Number(ev.target.value) || 1)) } : x)))}
          />
          <button type="button" className={e.tool} aria-label={`Remove bookmark ${i + 1}`} onClick={() => setMarks((l) => l.filter((_, k) => k !== i))}>
            ×
          </button>
        </div>
      ))}
      <button
        type="button"
        className={e.tool}
        data-testid="bm-add"
        onClick={() => {
          const p = pageInView();
          setMarks((l) => [...l, { title: `Page ${p}`, page: p }].slice(0, 200));
        }}
      >
        + Bookmark the page in view
      </button>
      <p className={e.label}>Attachments</p>
      {files.map((f, i) => (
        <div key={i} className={e.row}>
          <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {f.name} · {mb(f.size)}
          </span>
          <button type="button" className={e.tool} aria-label={`Remove attachment ${f.name}`} onClick={() => setFiles(files.filter((_, k) => k !== i))}>
            ×
          </button>
        </div>
      ))}
      {files.length < ATTACH_MAX.files && (
        <label className={e.tool}>
          + Attach a file
          <input
            type="file"
            hidden
            multiple
            data-testid="attach-input"
            onChange={(ev) => {
              const add = [...(ev.target.files ?? [])];
              ev.target.value = "";
              const next = [...files, ...add].slice(0, ATTACH_MAX.files);
              if (next.reduce((a, f) => a + f.size, 0) > ATTACH_MAX.bytes) return setErr(`Attachments can be up to ${mb(ATTACH_MAX.bytes)} in total.`);
              setErr(null);
              setFiles(next);
            }}
          />
        </label>
      )}
      {err && (
        <p className={s.bad} role="alert">
          {err}
        </p>
      )}
      <p className={s.muted}>
        Up to {ATTACH_MAX.files} files, {mb(ATTACH_MAX.bytes)} in total{total ? ` (${mb(total)} used)` : ""}. Files are embedded in the PDF and open from your reader&apos;s attachments panel.
      </p>
    </details>
  );
}

const cx = (...n: Array<string | false | null | undefined>) => n.filter(Boolean).join(" ");

export default function EditPdf() {
  const store = useEditor("text");
  const [editText, setEditText] = useState(false);
  // BUG-1794: the R24b QA hook is gone; drop its leftover flag from this tab
  useEffect(() => {
    try {
      sessionStorage.removeItem("rb_qa_noshaper");
    } catch {
      /* storage blocked */
    }
  }, []);
  const [edits, setEdits] = useState<TextEdits>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [hit, setHit] = useState<{ hit: LimitHit; tool: ToolLimit | null } | null>(null);
  const [marks, setMarks] = useState<Bookmark[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const textCount = Object.keys(edits).length;
  const count = store.objs.length + textCount + marks.length + files.length;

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
          setEditText(false); // BUG-1706: a new file starts with Edit Text off
          setMarks([]);
          setFiles([]);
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
        side={({ pages }) => (
          <>
            <p className={s.sideTitle}>Edit PDF</p>
            {editText ? (
              <p className={s.muted}>Edit Text is on: click any dashed box to change that text. Use Start, Left, Center or Right above the box to align it (Start is the right side for Urdu). Press Esc to undo a box, or turn Edit Text off to add items.</p>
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
            <Extras pages={pages} marks={marks} setMarks={setMarks} files={files} setFiles={setFiles} />
            <p className={s.muted}>Text supports English and اردو. Edits are merged into the PDF when you save; comments stay as PDF notes.</p>
          </>
        )}
        onRun={({ file, task }) =>
          void task.run(
            [file],
            async (progress) => {
              progress("Saving your edits…");
              const objs: EditObj[] = [...Object.values(edits), ...store.objs];
              const attachments: Attachment[] = await Promise.all(files.map(async (f) => ({ name: f.name, mime: f.type || "application/octet-stream", bytes: new Uint8Array(await f.arrayBuffer()) })));
              const r = await runEditOp("applyEdits", { name: file.name, bytes: await readFileBytes(file) }, objs, { suffix: "edited", bookmarks: marks, attachments });
              const changed = Object.values(edits).filter(editChanged);
              if (!changed.length) return r;
              // BUG-1722: tell the user where else the old text was replaced
              const also = r.scrubbed?.length ? ` The old text was also replaced in ${r.scrubbed.join(", ").replace(/, ([^,]*)$/, " and $1")}.` : "";
              // BUG-1707: never leave the original text hidden under a white box.
              progress("Checking the original text is gone…");
              const pages = [...new Set([...r.leaks, ...(await pagesWithOldText(r.file.bytes, changed))])].sort((a, b) => a - b);
              if (!pages.length) return also ? { ...r, note: also.trim() } : r;
              progress(`Flattening page${pages.length > 1 ? "s" : ""} ${pages.join(", ")}…`);
              const imgs = await renderForFlatten(r.file.bytes, pages);
              const list = imgs.map((im) => ({ ...im, texts: changed.filter((x) => x.page === im.page) }));
              const f = await runEditOp("flattenPages", { name: r.file.name, bytes: r.file.bytes }, list);
              const which = pages.length > 1 ? `Pages ${pages.join(", ")} were` : `Page ${pages[0]} was`;
              return {
                ...f,
                note: `${which} turned into an image: this PDF stores some of the original text in a way that cannot be edited safely, so it was removed by flattening. Your new text is still searchable; other text on ${pages.length > 1 ? "those pages" : "that page"} can no longer be selected.${also}`,
              };
            },
            {
              ...(textCount ? { feature: "edit-text" as const } : {}),
              // Urdu / Arabic text needs the shaper: if it cannot load, refuse BEFORE the task is counted
              before: async () => {
                const objs: EditObj[] = [...Object.values(edits), ...store.objs];
                if (!objs.some((o) => "text" in o && typeof o.text === "string" && RTL_RE.test(o.text))) return;
                if (!(await runEditOp("shaperReady"))) throw new Error("Urdu / Arabic text could not be prepared because the text shaper did not load. Check your connection, reload the page and save again. Nothing was saved.");
              },
            }
          )
        }
      />
      {hit && <UpgradeDialog hit={hit.hit} tool={hit.tool} onClose={() => setHit(null)} />}
    </>
  );
}
