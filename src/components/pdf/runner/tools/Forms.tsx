"use client";

import { useEffect, useState } from "react";
import { readFileBytes, runEditOp } from "@/lib/pdf/client";
import type { FieldObj, FormFieldInfo, FormValues } from "@/lib/pdf/edit/types";
import { PdfEditor } from "../../editor/PdfEditor";
import { EditorPanel } from "../../editor/EditorPanel";
import { type EditorTool, useEditor } from "../../editor/store";
import e from "../../editor/Editor.module.css";
import { SinglePdfTool } from "../frame";
import { runnerStyles as s } from "../kit";

const TOOLS: EditorTool[] = ["select", "field-text", "field-check", "field-radio", "field-dropdown", "field-sign"];

/** Fill-in inputs placed over the PDF's own form fields. */
function FieldLayer({ n, k, fields, values, setValue }: { n: number; k: number; fields: FormFieldInfo[]; values: FormValues; setValue: (name: string, v: string | boolean) => void }) {
  return (
    <>
      {fields.flatMap((f) =>
        f.widgets
          .map((w, i) => ({ w, i }))
          .filter(({ w }) => w.page === n)
          .map(({ w, i }) => {
            const style = { left: w.x * k, top: w.y * k, width: Math.max(8, w.w * k), height: Math.max(8, w.h * k), fontSize: Math.max(8, Math.min(w.h * 0.68, 14) * k) };
            const v = values[f.name] ?? f.value;
            const key = `${f.name}#${i}`;
            const ro = f.readOnly ? e.fRO : undefined;
            const stop = { onPointerDown: (ev: React.PointerEvent) => ev.stopPropagation() };
            if (f.type === "text")
              return f.multiline ? (
                <textarea key={key} className={`${e.fInput} ${ro ?? ""}`} style={style} aria-label={f.name} dir="auto" value={String(v)} onChange={(ev) => setValue(f.name, ev.target.value)} {...stop} />
              ) : (
                <input key={key} className={`${e.fInput} ${ro ?? ""}`} style={style} aria-label={f.name} dir="auto" value={String(v)} onChange={(ev) => setValue(f.name, ev.target.value)} {...stop} />
              );
            if (f.type === "checkbox")
              return (
                <input key={key} type="checkbox" className={`${e.fCheck} ${ro ?? ""}`} style={{ ...style, width: style.height, height: style.height }} aria-label={f.name} checked={Boolean(v)} onChange={(ev) => setValue(f.name, ev.target.checked)} {...stop} />
              );
            if (f.type === "radio")
              return (
                <input
                  key={key}
                  type="radio"
                  name={`rb-${f.name}`}
                  className={`${e.fCheck} ${ro ?? ""}`}
                  style={{ ...style, width: style.height, height: style.height }}
                  aria-label={`${f.name}: ${w.option ?? i + 1}`}
                  checked={v === (w.option ?? f.options[i])}
                  onChange={() => setValue(f.name, w.option ?? f.options[i] ?? "")}
                  {...stop}
                />
              );
            if (f.type === "dropdown" || f.type === "list")
              return (
                <select key={key} className={`${e.fInput} ${ro ?? ""}`} style={style} aria-label={f.name} value={String(v)} onChange={(ev) => setValue(f.name, ev.target.value)} {...stop}>
                  <option value="">—</option>
                  {f.options.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              );
            return null;
          })
      )}
    </>
  );
}

export default function Forms() {
  const store = useEditor("select");
  const [file, setFile] = useState<File | null>(null);
  const [info, setInfo] = useState<{ fields: FormFieldInfo[]; xfa: boolean } | null>(null);
  const [infoErr, setInfoErr] = useState<string | null>(null);
  const [values, setValues] = useState<FormValues>({});
  const [flatten, setFlatten] = useState(false);
  const [detected, setDetected] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    if (!file) return;
    readFileBytes(file)
      .then((bytes) => runEditOp("formInfo", { name: file.name, bytes }))
      .then((r) => alive && setInfo(r))
      .catch((err: Error) => alive && setInfoErr(err.message));
    return () => {
      alive = false;
    };
  }, [file]);
  const fields = info?.fields.filter((f) => f.type !== "other") ?? [];
  const changed = Object.keys(values).length;
  const added = store.objs.filter((o): o is FieldObj => o.kind === "field");
  return (
    <SinglePdfTool
      slug="forms"
      actionLabel={added.length && !fields.length ? "Create form" : "Save form"}
      canRun={changed > 0 || added.length > 0 || (flatten && fields.length > 0)}
      onFile={(f) => {
        store.reset();
        setValues({});
        setInfo(null);
        setInfoErr(null);
        setDetected(null);
        setFile(f);
      }}
      main={({ doc, pages }) =>
        doc && (
          <PdfEditor
            doc={doc}
            pages={pages}
            store={store}
            tools={TOOLS}
            extra={(n, k) => <FieldLayer n={n} k={k} fields={fields} values={values} setValue={(name, v) => setValues((old) => ({ ...old, [name]: v }))} />}
          />
        )
      }
      side={({ doc }) => (
        <>
          <p className={s.sideTitle}>PDF Forms</p>
          {!info && !infoErr && <p className={s.muted}>Looking for form fields…</p>}
          {infoErr && <p className={s.bad}>{infoErr}</p>}
          {info && (
            <p className={s.count}>
              {fields.length ? `${fields.length} fillable field${fields.length === 1 ? "" : "s"} found · ${changed} filled` : "No fillable fields in this PDF."}
            </p>
          )}
          {info?.xfa && !fields.length && <p className={s.bad}>This is an XFA form (Adobe LiveCycle). Only its basic fields can be used here.</p>}
          <p className={s.muted}>Type straight into the blue fields. To make your own form, pick a field type (text, checkbox, radio, dropdown, signature) and draw on the page.</p>
          {info && !fields.length && doc && (
            <button
              type="button"
              className={e.btn}
              data-testid="forms-detect"
              onClick={async () => {
                const { detectFields } = await import("@/lib/pdf/edit/detectFields");
                const found = await detectFields(doc, async (n) => (await doc.getPage(n)).getViewport({ scale: 1 }).width);
                found.forEach((f) => store.add(f));
                setDetected(found.length);
              }}
            >
              Detect fields automatically
            </button>
          )}
          {detected !== null && (
            <p className={s.count} role="status">
              {detected ? `${detected} field${detected === 1 ? "" : "s"} found: check, move or rename them, then save.` : "No blanks, boxes or labels to fill were found."}
            </p>
          )}
          {store.sel && <EditorPanel store={store} compact />}
          {added.length > 0 && <p className={s.count}>{added.length} new field{added.length === 1 ? "" : "s"}</p>}
          <label className={e.row}>
            <input type="checkbox" checked={flatten} onChange={(ev) => setFlatten(ev.target.checked)} /> Flatten (lock the answers, no more editing)
          </label>
        </>
      )}
      onRun={({ file: f, task }) =>
        void task.run([f], async (progress) => {
          progress("Saving the form…");
          return runEditOp("fillForm", { name: f.name, bytes: await readFileBytes(f) }, values, added, { flatten });
        })
      }
    />
  );
}
