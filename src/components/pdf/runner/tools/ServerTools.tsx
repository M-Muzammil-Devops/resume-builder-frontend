"use client";

import { type ReactNode, useState } from "react";
import { Eye, EyeOff, FileSpreadsheet, FileText, ServerCog, X } from "lucide-react";
import { uploadWithProgress, type UploadProgress } from "@/lib/pdf/serverUpload";
import { formatBytes } from "@/lib/pdf/limits";
import { Head, States } from "../frame";
import { ActionButton, Dropzone, Field, cx, runnerStyles as s, uploadHit, useTask, useToolLimits } from "../kit";

type Ctx = { file: File };

/** Uploads one file to POST /pdf-tools/run/:slug (the server checks the plan, records the task, processes, deletes). */
async function runOnServer(slug: string, file: File, fields: Record<string, string>, onProgress: UploadProgress) {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.append(k, v);
  body.append("file", file, file.name);
  // BUG-1752: upload / download progress with an ETA (XHR)
  const res = await uploadWithProgress(`/pdf-tools/run/${slug}`, body, onProgress, slug.endsWith("-to-pdf") ? "Converting on our server… this can take up to a minute." : "Processing on our server…");
  const cd = res.headers("content-disposition") || "";
  const star = /filename\*=UTF-8''([^;]+)/i.exec(cd);
  const plain = /filename="([^"]+)"/i.exec(cd);
  const name = star ? decodeURIComponent(star[1]) : plain ? plain[1] : `${file.name.replace(/\.[^.]+$/, "")}.pdf`;
  return { bytes: res.bytes, name, note: res.headers("x-pdf-note") || "" };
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
        progress("Uploading…", 0);
        const out = await runOnServer(slug, file, fields(), progress);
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

function PasswordInput({ value, onChange, label, hint, testId, autoComplete, limit }: { value: string; onChange: (v: string) => void; label: string; hint?: string; testId: string; autoComplete: string; limit?: number }) {
  const [show, setShow] = useState(false);
  // BUG-1751: no silent cut (no maxLength); the byte count is shown, and over the limit it turns into a warning.
  const used = limit ? new TextEncoder().encode(value).length : 0;
  return (
    <Field label={label} hint={hint}>
      <span className={s.pwWrap}>
        <input
          className={s.input}
          type={show ? "text" : "password"}
          value={value}
          autoComplete={autoComplete}
          data-testid={testId}
          aria-invalid={limit ? used > limit : undefined}
          aria-describedby={limit ? `${testId}-count` : undefined}
          onChange={(e) => onChange(e.target.value.replace(/[\r\n]/g, "").slice(0, 1000))}
        />
        <button type="button" className={s.pwEye} aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow(!show)}>
          {show ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
        </button>
      </span>
      {limit && value.length > 0 && (
        <small id={`${testId}-count`} className={used > limit ? s.bad : undefined} data-testid={`${testId}-count`}>
          {used} / {limit} bytes{used > limit ? " — too long, shorten the password" : ""}
        </small>
      )}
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

/** BUG-1693: password strength (length, upper / lower case, digit, symbol). */
export function passwordStrength(pw: string): { score: 0 | 1 | 2 | 3 | 4; label: string; checks: Array<[string, boolean]> } {
  const checks: Array<[string, boolean]> = [
    ["8 or more characters", pw.length >= 8],
    ["Upper and lower case letters", /[a-z]/.test(pw) && /[A-Z]/.test(pw)],
    ["A number", /\d/.test(pw)],
    ["A symbol (e.g. ! ? # @)", /[^A-Za-z0-9\s]/.test(pw)],
  ];
  let score = checks.filter((c) => c[1]).length;
  if (pw.length >= 14) score += 1;
  if (pw.length < 8) score = Math.min(score, 1);
  if (/^(.)\1+$/.test(pw) || /^(password|12345678|qwerty|letmein)/i.test(pw)) score = 0;
  const sc = Math.max(0, Math.min(4, score)) as 0 | 1 | 2 | 3 | 4;
  return { score: sc, label: ["Very weak", "Weak", "Fair", "Good", "Strong"][sc], checks };
}

function StrengthMeter({ pw }: { pw: string }) {
  if (!pw) return null;
  const st = passwordStrength(pw);
  return (
    <div className={s.meter} data-testid="pw-strength" data-score={st.score}>
      <div className={s.meterBar} aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={cx(s.meterSeg, i < Math.max(1, st.score) && s[`meter${Math.max(1, st.score)}`])} />
        ))}
      </div>
      <p className={s.meterLabel} aria-live="polite">
        Strength: <b>{st.label}</b>
      </p>
      <ul className={s.meterList}>
        {st.checks.map(([t, ok]) => (
          <li key={t} className={ok ? s.meterOk : undefined}>
            {ok ? "✓" : "○"} {t}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** BUG-1733: AES-256 (R6) uses at most 127 UTF-8 bytes of a password (Urdu letters take 2 bytes each). */
const PW_MAX = 127;
const pwBytes = (v: string) => new TextEncoder().encode(v).length;

export function Protect() {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [print, setPrint] = useState(true);
  const [copy, setCopy] = useState(false);
  const [edit, setEdit] = useState(false);
  // BUG-1681: optional permissions (owner) password and separate rights
  const [owner, setOwner] = useState("");
  const [comments, setComments] = useState(false);
  const [forms, setForms] = useState(false);
  const [assemble, setAssemble] = useState(false);
  const short = pw.length > 0 && pw.length < 4;
  const long = pwBytes(pw) > PW_MAX || pwBytes(owner) > PW_MAX;
  const mismatch = pw2.length > 0 && pw !== pw2;
  const ownerBad = owner.length > 0 && (owner.length < 4 || owner === pw);
  return (
    <ServerFileTool
      slug="protect"
      accept="application/pdf,.pdf"
      kind="PDF"
      actionLabel="Protect PDF"
      canRun={pw.length >= 4 && pw === pw2 && !long && !ownerBad}
      fields={() => ({
        password: pw,
        ...(owner ? { ownerPassword: owner } : {}),
        allowPrint: print ? "1" : "0",
        allowCopy: copy ? "1" : "0",
        allowEdit: edit ? "1" : "0",
        allowComments: edit || comments ? "1" : "0",
        allowForms: edit || forms ? "1" : "0",
        allowAssemble: edit || assemble ? "1" : "0",
      })}
      doneNote={() => "Keep your password safe. Nobody, including us, can recover it."}
      side={() => (
        <>
          <p className={s.sideTitle}>Set a password</p>
          <PasswordInput label="Password" value={pw} onChange={setPw} testId="pw" autoComplete="new-password" limit={PW_MAX} hint={short ? "At least 4 characters." : long ? `Too long: at most ${PW_MAX} English characters (about 60 Urdu letters).` : undefined} />
          <StrengthMeter pw={pw} />
          <PasswordInput label="Repeat password" value={pw2} onChange={setPw2} testId="pw2" autoComplete="new-password" hint={mismatch ? "Passwords do not match." : undefined} />
          <p className={s.sideTitle}>Allow</p>
          <label className={s.check}>
            <input type="checkbox" checked={print} onChange={(e) => setPrint(e.target.checked)} /> Printing
          </label>
          <label className={s.check}>
            <input type="checkbox" checked={copy} onChange={(e) => setCopy(e.target.checked)} /> Copying text
          </label>
          <label className={s.check}>
            <input type="checkbox" checked={edit} onChange={(e) => setEdit(e.target.checked)} /> Editing (everything)
          </label>
          <details className={s.advanced}>
            <summary>Advanced: permissions password and more rights</summary>
            <label className={s.check}>
              <input type="checkbox" checked={edit || comments} disabled={edit} onChange={(e) => setComments(e.target.checked)} /> Adding comments
            </label>
            <label className={s.check}>
              <input type="checkbox" checked={edit || forms} disabled={edit} onChange={(e) => setForms(e.target.checked)} /> Filling in forms
            </label>
            <label className={s.check}>
              <input type="checkbox" checked={edit || assemble} disabled={edit} onChange={(e) => setAssemble(e.target.checked)} /> Inserting, rotating or deleting pages
            </label>
            <PasswordInput
              label="Permissions password (optional)"
              value={owner}
              onChange={setOwner}
              testId="pw-owner"
              autoComplete="new-password"
              limit={PW_MAX}
              hint={pwBytes(owner) > PW_MAX ? `Too long: at most ${PW_MAX} English characters (about 60 Urdu letters).` : ownerBad ? (owner === pw ? "Use a different password than the open password." : "At least 4 characters.") : "Lets you change these rights later. Leave empty for a random one nobody knows."}
            />
          </details>
          <p className={s.muted}>AES-256 encryption. The password is needed to open the file. Text extraction for accessibility tools (screen readers) is always allowed in AES-256 PDFs.</p>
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
