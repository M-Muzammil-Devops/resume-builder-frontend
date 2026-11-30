"use client";

import { type ReactNode, useState } from "react";
import { Eye, EyeOff, FileSpreadsheet, FileText, ServerCog, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatBytes } from "@/lib/pdf/limits";
import { Head, States } from "../frame";
import { ActionButton, Dropzone, Field, runnerStyles as s, uploadHit, useTask, useToolLimits } from "../kit";

type Ctx = { file: File };

/** Uploads one file to POST /pdf-tools/run/:slug (the server checks the plan, records the task, processes, deletes). */
async function runOnServer(slug: string, file: File, fields: Record<string, string>) {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.append(k, v);
  body.append("file", file, file.name);
  const res = await apiFetch<Response>(`/pdf-tools/run/${slug}`, { method: "POST", body });
  const bytes = new Uint8Array(await res.arrayBuffer());
  const cd = res.headers.get("content-disposition") || "";
  const star = /filename\*=UTF-8''([^;]+)/i.exec(cd);
  const plain = /filename="([^"]+)"/i.exec(cd);
  const name = star ? decodeURIComponent(star[1]) : plain ? plain[1] : `${file.name.replace(/\.[^.]+$/, "")}.pdf`;
  return { bytes, name, note: res.headers.get("x-pdf-note") || "" };
}

/**
 * One-file server tool: pick a file, options on the side, upload → result. No pdf.js preview, so it also
 * accepts files the browser cannot open (damaged or password-protected PDFs, Office files).
 */
function ServerFileTool({
  slug,
  accept,
  kind,
  actionLabel,
  side,
  fields,
  canRun = true,
  doneNote,
}: {
  slug: string;
  accept: string;
  kind: string;
  actionLabel: string;
  side: (ctx: Ctx) => ReactNode;
  fields: () => Record<string, string>;
  canRun?: boolean;
  doneNote?: (serverNote: string) => string | undefined;
}) {
  const limits = useToolLimits(slug);
  const task = useTask(slug, limits.limits, limits.reload);
  const [file, setFile] = useState<File | null>(null);
  const pick = (f: File | null) => {
    task.reset();
    const hit = f ? uploadHit(limits.limits, slug, [f]) : null;
    if (hit) {
      task.showHit(hit);
      return;
    }
    setFile(f);
  };
  const Icon = slug === "excel-to-pdf" ? FileSpreadsheet : FileText;
  const run = () => {
    if (!file) return;
    void task.run(
      [file],
      async (progress) => {
        progress(slug.endsWith("-to-pdf") ? "Uploading and converting… this can take up to a minute." : "Uploading and processing…");
        const out = await runOnServer(slug, file, fields());
        return { file: { name: out.name, bytes: out.bytes, type: "application/pdf" }, count: 1, note: doneNote?.(out.note) };
      },
      { serverRecords: true }
    );
  };
  return (
    <div className={s.tool} data-tool={slug}>
      <Head slug={slug} limits={limits} multi={false} />
      <States slug={slug} task={task} limits={limits} onReset={() => pick(null)}>
        {!file ? (
          <Dropzone accept={accept} multiple={false} label={`Select ${kind} file`} hint={limits.tool ? `${kind} up to ${limits.tool.maxMb} MB` : undefined} onFiles={(f) => pick(f[0])} />
        ) : (
          <div className={s.work}>
            <div className={s.main}>
              <div className={s.fileBar}>
                <Icon size={18} aria-hidden="true" />
                <span className={s.fileName}>{file.name}</span>
                <small>{formatBytes(file.size)}</small>
                <button type="button" className={s.iconBtn} aria-label="Remove file" onClick={() => pick(null)}>
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
              <p className={s.muted} data-testid="server-note">
                <ServerCog size={15} aria-hidden="true" className={s.inlineIco} /> This tool runs on our server. Your file is sent over HTTPS, processed right away and deleted as soon as the result is sent back.
              </p>
            </div>
            <aside className={s.side} aria-label="Options">
              {side({ file })}
              <ActionButton disabled={!canRun} onClick={run}>
                {actionLabel}
              </ActionButton>
            </aside>
          </div>
        )}
      </States>
    </div>
  );
}

function PasswordInput({ value, onChange, label, hint, testId, autoComplete }: { value: string; onChange: (v: string) => void; label: string; hint?: string; testId: string; autoComplete: string }) {
  const [show, setShow] = useState(false);
  return (
    <Field label={label} hint={hint}>
      <span className={s.pwWrap}>
        <input
          className={s.input}
          type={show ? "text" : "password"}
          value={value}
          maxLength={120}
          autoComplete={autoComplete}
          data-testid={testId}
          onChange={(e) => onChange(e.target.value.replace(/[\r\n]/g, ""))}
        />
        <button type="button" className={s.pwEye} aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow(!show)}>
          {show ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
        </button>
      </span>
    </Field>
  );
}

export function Repair() {
  return (
    <ServerFileTool
      slug="repair"
      accept="application/pdf,.pdf"
      kind="PDF"
      actionLabel="Repair PDF"
      fields={() => ({})}
      side={() => (
        <>
          <p className={s.sideTitle}>Repair PDF</p>
          <p className={s.muted}>Rebuilds the file structure (cross-reference table, broken objects) so the PDF opens again. Pages and text that are truly lost cannot come back.</p>
        </>
      )}
    />
  );
}

export function Protect() {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [print, setPrint] = useState(true);
  const [copy, setCopy] = useState(false);
  const [edit, setEdit] = useState(false);
  const short = pw.length > 0 && pw.length < 4;
  const mismatch = pw2.length > 0 && pw !== pw2;
  return (
    <ServerFileTool
      slug="protect"
      accept="application/pdf,.pdf"
      kind="PDF"
      actionLabel="Protect PDF"
      canRun={pw.length >= 4 && pw === pw2}
      fields={() => ({ password: pw, allowPrint: print ? "1" : "0", allowCopy: copy ? "1" : "0", allowEdit: edit ? "1" : "0" })}
      doneNote={() => "Keep your password safe. Nobody, including us, can recover it."}
      side={() => (
        <>
          <p className={s.sideTitle}>Set a password</p>
          <PasswordInput label="Password" value={pw} onChange={setPw} testId="pw" autoComplete="new-password" hint={short ? "At least 4 characters." : undefined} />
          <PasswordInput label="Repeat password" value={pw2} onChange={setPw2} testId="pw2" autoComplete="new-password" hint={mismatch ? "Passwords do not match." : undefined} />
          <p className={s.sideTitle}>Allow</p>
          <label className={s.check}>
            <input type="checkbox" checked={print} onChange={(e) => setPrint(e.target.checked)} /> Printing
          </label>
          <label className={s.check}>
            <input type="checkbox" checked={copy} onChange={(e) => setCopy(e.target.checked)} /> Copying text
          </label>
          <label className={s.check}>
            <input type="checkbox" checked={edit} onChange={(e) => setEdit(e.target.checked)} /> Editing
          </label>
          <p className={s.muted}>AES-256 encryption. The password is needed to open the file.</p>
        </>
      )}
    />
  );
}

export function Unlock() {
  const [pw, setPw] = useState("");
  return (
    <ServerFileTool
      slug="unlock"
      accept="application/pdf,.pdf"
      kind="PDF"
      actionLabel="Unlock PDF"
      fields={() => ({ password: pw })}
      doneNote={(n) => (n === "not-locked" ? "This PDF had no password; it was saved as is." : "The password and restrictions were removed.")}
      side={() => (
        <>
          <p className={s.sideTitle}>Remove password</p>
          <PasswordInput label="Password" value={pw} onChange={setPw} testId="pw" autoComplete="current-password" hint="Needed when the PDF asks for a password to open. Leave empty to remove print / copy limits only." />
          <p className={s.muted}>Only unlock files you own or have the right to open.</p>
        </>
      )}
    />
  );
}

export function WordToPdf() {
  return (
    <ServerFileTool
      slug="word-to-pdf"
      accept=".doc,.docx,.odt,.rtf,.txt"
      kind="Word"
      actionLabel="Convert to PDF"
      fields={() => ({})}
      side={() => (
        <>
          <p className={s.sideTitle}>Word to PDF</p>
          <p className={s.muted}>DOC, DOCX, ODT, RTF or TXT. Converted with LibreOffice; fonts that are not on our server are replaced by close matches.</p>
        </>
      )}
    />
  );
}

export function ExcelToPdf() {
  return (
    <ServerFileTool
      slug="excel-to-pdf"
      accept=".xls,.xlsx,.ods,.csv"
      kind="Excel"
      actionLabel="Convert to PDF"
      fields={() => ({})}
      side={() => (
        <>
          <p className={s.sideTitle}>Excel to PDF</p>
          <p className={s.muted}>XLS, XLSX, ODS or CSV. Every sheet is printed using its own print area and page setup.</p>
        </>
      )}
    />
  );
}
