"use client";

import { useRef, useState } from "react";
import { addSavedSig, loadSigs, rememberSigs, removeSavedSig, setRememberSigs } from "@/lib/pdf/savedSigs";
import { CalendarDays, PenTool, Stamp, Type, UserRound } from "lucide-react";
import { readFileBytes, runEditOp } from "@/lib/pdf/client";
import { pagesOf, parseRanges } from "@/lib/pdf/ranges";
import type { EditObj } from "@/lib/pdf/edit/types";
import { apiFetch } from "@/lib/api";
import type { TextObj } from "@/lib/pdf/edit/types";
import { PdfEditor } from "../../editor/PdfEditor";
import { EditorPanel } from "../../editor/EditorPanel";
import { SignatureDialog, type SigKind, type Signature } from "../../editor/SignatureDialog";
import { type EditorTool, objId, useEditor } from "../../editor/store";
import edStyles from "../../editor/Editor.module.css";
import { SinglePdfTool } from "../frame";
import { useRunnerMode } from "../mode";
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

type CopyMode = "all" | "all-but-last" | "last" | "custom";

/** BUG-1666: target pages for "Copy to pages" (never the page the item is already on). */
export function copyTargets(mode: CopyMode, total: number, from: number, custom: string): number[] {
  const all = Array.from({ length: total }, (_, i) => i + 1);
  const list = mode === "all" ? all : mode === "all-but-last" ? all.slice(0, -1) : mode === "last" ? [total] : pagesOf(parseRanges(custom, total));
  return list.filter((p) => p !== from);
}

/** BUG-1666: copy the selected signature / initials / stamp / text to other pages (same place). */
function CopyToPages({ obj, total, onCopy }: { obj: EditObj; total: number; onCopy: (pages: number[]) => void }) {
  const [mode, setMode] = useState<CopyMode>("all");
  const [custom, setCustom] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  if (total < 2) return null;
  const go = () => {
    try {
      const pages = copyTargets(mode, total, obj.page, custom);
      if (!pages.length) return setMsg("It is already on that page.");
      onCopy(pages);
      setMsg(`Copied to ${pages.length} page${pages.length === 1 ? "" : "s"}. Each copy can be moved or deleted on its own; Undo removes them all.`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Check the pages.");
    }
  };
  return (
    <div data-testid="sign-copy">
      <label className={edStyles.label} htmlFor="sign-copy-mode">
        Copy the selected item to
      </label>
      <div className={edStyles.row}>
        <select id="sign-copy-mode" className={s.input} value={mode} onChange={(e) => setMode(e.target.value as CopyMode)}>
          <option value="all">All pages</option>
          <option value="all-but-last">All pages but the last</option>
          <option value="last">Last page</option>
          <option value="custom">Custom pages…</option>
        </select>
        <button type="button" className={edStyles.btn} onClick={go} data-testid="sign-copy-go">
          Copy
        </button>
      </div>
      {mode === "custom" && <input className={s.input} value={custom} placeholder={`e.g. 1-3, ${total}`} aria-label="Pages to copy to" onChange={(e) => setCustom(e.target.value)} data-testid="sign-copy-pages" />}
      {msg && (
        <p className={s.muted} role="status">
          {msg}
        </p>
      )}
    </div>
  );
}

export default function SignPdf() {
  const store = useEditor("select");
  const [open, setOpen] = useState<SigKind | null>(null);
  // BUG-1692: saved signatures come back after a reload (this device, this account). The list is only
  // shown once a PDF is open (client only), so reading localStorage here cannot cause a hydration mismatch.
  const [remember, setRemember] = useState(() => typeof window !== "undefined" && rememberSigs());
  // BUG-1750: saved signatures always show; Remember only decides whether a NEW one is saved.
  const [sigs, setSigs] = useState<Signature[]>(() => (typeof window !== "undefined" ? loadSigs() : []));
  const addSig = (sg: Signature) => {
    setSigs((l) => [sg, ...l].slice(0, 6));
    if (remember) addSavedSig(sg);
  };
  const removeSig = (i: number) => {
    const sg = sigs[i];
    setSigs((l) => l.filter((_, k) => k !== i));
    if (sg) removeSavedSig(sg.src);
  };
  const [fullName, setFullName] = useState("");
  // BUG-1665: optional certificate-based signature (self-signed, PAdES), made on the server
  // The certificate signature needs an account (the certificate belongs to the account); the drawn/typed signature is free for everyone.
  const guestMode = useRunnerMode() === "guest";
  const [digital, setDigital] = useState(false);
  // BUG-1734: a PDF that is already digitally signed (any signer): saving it again breaks that signature.
  const [alreadySigned, setAlreadySigned] = useState(false);
  const sigFile = useRef<File | null>(null);
  const [reason, setReason] = useState("");
  const [certMsg, setCertMsg] = useState<string | null>(null);
  const downloadCert = async () => {
    setCertMsg(null);
    try {
      const c = await apiFetch<{ certPem: string; fingerprint: string; subject: string }>("/pdf-tools/sign/certificate");
      const url = URL.createObjectURL(new Blob([c.certPem], { type: "application/x-pem-file" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "my-self-signed-certificate.pem";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      setCertMsg(`Certificate for ${c.subject}. SHA-256 fingerprint ${c.fingerprint}`);
    } catch (err) {
      setCertMsg(err instanceof Error ? err.message : "The certificate could not be loaded.");
    }
  };
  const signed = store.objs.some((o) => o.kind === "image" && o.role === "signature");
  const place = (sg: Signature) => {
    const w = sg.kind === "initials" ? 60 : sg.kind === "stamp" ? 110 : 150;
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
  // BUG-1664: Name field (typed full name as text)
  const addName = () => {
    const text = fullName.trim();
    if (!text) {
      document.getElementById("sign-full-name")?.focus();
      return;
    }
    const o: TextObj = { id: objId(), page: visiblePage(), kind: "text", x: 60, y: 90, w: Math.max(120, text.length * 8.5 + 24), h: 14 * 1.3, text, font: "sans", size: 12, color: "#111827", bold: false, align: "left" };
    store.add(o);
    store.setTool("select");
  };
  return (
    <SinglePdfTool
      slug="sign"
      actionLabel="Sign PDF"
      canRun={store.objs.length > 0 || digital}
      onFile={(f) => {
        store.reset();
        setAlreadySigned(false);
        sigFile.current = f ?? null;
        if (f)
          void hasSignature(f)
            .then((yes) => {
              if (sigFile.current !== f) return; // another file was chosen meanwhile
              setAlreadySigned(yes);
              if (yes) setDigital(false);
            })
            .catch(() => undefined);
      }}
      main={({ doc, pages }) =>
        doc && (
          <PdfEditor
            doc={doc}
            pages={pages}
            store={store}
            tools={TOOLS}
            toolbarExtra={
              <>
                <button type="button" className={edStyles.tool} onClick={() => setOpen("signature")} aria-label="Signature">
                  <PenTool size={17} />
                  <span>Signature</span>
                </button>
                <button type="button" className={edStyles.tool} onClick={() => setOpen("initials")} aria-label="Initials">
                  <Type size={17} />
                  <span>Initials</span>
                </button>
                <button type="button" className={edStyles.tool} onClick={() => setOpen("stamp")} aria-label="Company stamp">
                  <Stamp size={17} />
                  <span>Stamp</span>
                </button>
                <button type="button" className={edStyles.tool} onClick={addName} aria-label="Name">
                  <UserRound size={17} />
                  <span>Name</span>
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
      side={({ pages }) => (
        <>
          <p className={s.sideTitle}>Sign PDF</p>
          <button type="button" className={edStyles.btn + " " + edStyles.btnMain} onClick={() => setOpen("signature")}>
            {sigs.length ? "New signature" : "Create your signature"}
          </button>
          <label className={s.check}>
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => {
                setRemember(e.target.checked);
                setRememberSigs(e.target.checked, sigs);
              }}
              data-testid="sig-remember"
            />{" "}
            Remember new signatures on this device
          </label>
          {sigs.length > 0 && (
            <>
              <p className={edStyles.label}>Your signatures, initials and stamps · click, then click on the page</p>
              <div className={edStyles.sigList}>
                {sigs.map((sg, i) => (
                  <span key={i} className={edStyles.sigWrap}>
                    <button type="button" className={edStyles.sigItem} onClick={() => place(sg)} aria-label={`Place ${sg.kind ?? "signature"} ${i + 1}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={sg.src} alt="" />
                    </button>
                    <button type="button" className={edStyles.sigDel} onClick={() => removeSig(i)} aria-label={`Remove saved ${sg.kind ?? "signature"} ${i + 1}`} data-testid="sig-remove">
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </>
          )}
          <label className={edStyles.label} htmlFor="sign-full-name">
            Name field
          </label>
          <div className={edStyles.row}>
            <input id="sign-full-name" className={s.input} value={fullName} maxLength={80} placeholder="Your full name" onChange={(e) => setFullName(e.target.value)} data-testid="sign-name" />
            <button type="button" className={edStyles.btn} onClick={addName}>
              Add
            </button>
          </div>
          {store.sel && (store.sel.kind === "image" || store.sel.kind === "text") && (
            <CopyToPages key={store.sel.id} obj={store.sel} total={pages} onCopy={(list) => store.addMany(list.map((page) => ({ ...store.sel!, id: objId(), page }) as EditObj))} />
          )}
          <EditorPanel store={store} compact />
          {alreadySigned && (
            <p className={s.warn} role="alert" data-testid="sign-already-signed">
              This PDF already has a digital signature. Signing it here saves a new copy, so readers will show the existing signature as invalid (changed after signing). A second digital signature cannot be added to it.
            </p>
          )}
          {guestMode ? (
            <p className={s.muted} data-testid="sign-digital-guest">
              A certificate-based digital signature needs a free account. <a href="/register?next=/user/pdf-tools/sign">Create one</a> to add it.
            </p>
          ) : (
            <label className={s.check}>
              <input type="checkbox" checked={digital} disabled={alreadySigned} onChange={(e) => setDigital(e.target.checked)} data-testid="sign-digital" /> Also add a digital signature (self-signed certificate)
            </label>
          )}
          {digital && !guestMode && (
            <>
              <label className={edStyles.label} htmlFor="sign-reason">
                Reason (optional)
              </label>
              <input id="sign-reason" className={s.input} value={reason} maxLength={120} placeholder="e.g. I approve this document" onChange={(e) => setReason(e.target.value)} />
              <p className={s.muted} data-testid="sign-digital-note">
                The file is signed on our server with a <b>self-signed certificate</b> made for your account (your name and email). It proves the PDF was not changed after signing. It is <b>not</b> issued by a certificate authority, so PDF readers show the signer as &quot;unknown&quot; or &quot;not trusted&quot; unless you trust the certificate yourself. It is not a qualified electronic signature. The file is not stored.{" "}
                <button type="button" className={s.linkBtn} onClick={() => void downloadCert()}>
                  Download my certificate
                </button>
              </p>
              {certMsg && <p className={s.muted}>{certMsg}</p>}
            </>
          )}
          <p className={s.muted}>
            {signed ? "Drag the signature to move it, corners to resize. " : ""}The signature you draw or type is a simple electronic signature (an image of your signature){digital ? "; the digital signature is added on top." : ", not a certificate-based digital signature. It is not a legally certified e-signature."}
          </p>
          {open && (
            <SignatureDialog
              kind={open}
              onClose={() => setOpen(null)}
              onDone={(sg) => {
                addSig(sg);
                setOpen(null);
                place(sg);
              }}
            />
          )}
        </>
      )}
      onRun={({ file, task }) =>
        void task.run([file], async (progress) => {
          progress("Signing your PDF…");
          const r = store.objs.length
            ? await runEditOp("applyEdits", { name: file.name, bytes: await readFileBytes(file) }, store.objs, { suffix: "signed" })
            : { file: { name: file.name.replace(/\.pdf$/i, "") + "-signed.pdf", bytes: await readFileBytes(file), type: "application/pdf" }, count: 1 };
          if (!digital) return r;
          progress("Adding the digital signature…");
          const body = new FormData();
          if (reason.trim()) body.append("reason", reason.trim());
          body.append("file", new Blob([r.file.bytes.slice().buffer as ArrayBuffer], { type: "application/pdf" }), r.file.name);
          const res = await apiFetch<Response>("/pdf-tools/sign/digital", { method: "POST", body });
          const bytes = new Uint8Array(await res.arrayBuffer());
          return {
            file: { ...r.file, bytes },
            count: 1,
            note: "Digitally signed with your self-signed certificate. PDF readers show the signature as valid but the signer as not trusted (self-signed). Editing the file later breaks the signature.",
          };
        })
      }
    />
  );
}

const BYTE_RANGE = new TextEncoder().encode("/ByteRange");

/** BUG-1734: a signature dictionary (/ByteRange) anywhere in the file. */
async function hasSignature(f: File): Promise<boolean> {
  try {
    const b = new Uint8Array(await f.arrayBuffer());
    const n = BYTE_RANGE.length;
    outer: for (let i = b.indexOf(0x2f); i >= 0 && i <= b.length - n; i = b.indexOf(0x2f, i + 1)) {
      for (let k = 1; k < n; k++) if (b[i + k] !== BYTE_RANGE[k]) continue outer;
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
