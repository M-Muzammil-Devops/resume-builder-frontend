"use client";

import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { AlertTriangle, Check, Download, X } from "lucide-react";
import { flattenResumeText } from "@/lib/atsEngine";
import { scrubPlaceholders, withProvenance } from "@/lib/placeholders";
import { resumeToDocxBlob } from "@/lib/resumeDocx";
import { getApiUrl, getToken } from "@/lib/api";
import { useEditorStore } from "@/store/editorStore";
import { useEscapeClose } from "@/hooks/useEscapeClose";
import { countResumeSections, sectionLimitBlocked } from "@/shared/sectionLimit";
import { UpgradeSectionsDialog, sectionLimitFromBody } from "@/components/plan/UpgradeSectionsDialog";
import { countUneditedSamples } from "@/lib/sampleReminder";
import { isLetterPage, type ResumeDocument } from "@/shared";
import { useAtsScore } from "@/components/editor/AtsPanel";

type Format = "pdf" | "ats" | "docx" | "txt";
const FORMATS: { id: Format; badge: string; title: string; note: string; tag?: string; tagClass?: string }[] = [
  { id: "pdf", badge: "PDF", title: "PDF", note: "Looks exactly like the preview. Real, selectable text.", tag: "Recommended", tagClass: "bg-emerald-50 text-emerald-700" },
  { id: "ats", badge: "ATS", title: "Plain ATS version", note: "Same content in one simple column, for strict job portals.", tag: "New", tagClass: "bg-sky-50 text-sky-700" },
  { id: "docx", badge: "DOC", title: "Word (DOCX)", note: "Editable in Word or Google Docs." },
  { id: "txt", badge: "TXT", title: "Text (TXT)", note: "Plain text for pasting into forms." },
];
const EXT: Record<Format, string> = { pdf: ".pdf", ats: ".pdf", docx: ".docx", txt: ".txt" };

/** One simple column for strict portals: every section in reading order, no photo, plain header. */
export function atsVersion(doc: ResumeDocument): Pick<ResumeDocument, "content" | "design"> {
  const ids = [...(doc.content.leftColumnIds || []), ...(doc.content.rightColumnIds || [])];
  return {
    content: {
      ...doc.content,
      leftColumnIds: ids,
      rightColumnIds: [],
      sections: doc.content.sections.map((s) =>
        s.type === "header" ? ({ ...s, settings: { ...(s.settings || {}), photo: false } } as typeof s) : s
      ),
    },
    design: {
      ...doc.design,
      columnLayout: "single",
      headerStyle: "default",
      headerAlign: "left",
      background: "white",
      sectionHeadingStyle: "underline",
      entryLayout: doc.design.entryLayout === "date-left" ? "side-meta" : doc.design.entryLayout,
      skillsArrangement: "comma",
    },
  };
}

/** Pages the live page needs, measured from the editor canvas (unscaled height / sheet height). */
function measurePages(letter: boolean): number | null {
  if (typeof window === "undefined") return null;
  const el = window.document.querySelector(".editor-canvas-scale .resume-page") as HTMLElement | null;
  if (!el) return null;
  const sheet = letter ? 1056 : 1123;
  return Math.max(1, Math.ceil((el.scrollHeight - 4) / sheet));
}

function snapshotHtml(): string {
  if (typeof window === "undefined") return "";
  const el = window.document.querySelector(".editor-canvas-scale .resume-page") as HTMLElement | null;
  return el ? el.outerHTML : "";
}

function sanitizeFileName(raw: string) {
  return raw.replace(/[^\w\s-]/g, "").replace(/\s+/g, " ").trim() || "Resume";
}

export function DownloadModal({ documentId }: { documentId: string }) {
  const document = useEditorStore((s) => s.document);
  const setModal = useEditorStore((s) => s.setModal);
  useEscapeClose(() => setModal(null));
  const [fileName, setFileName] = useState(
    () => sanitizeFileName(document?.title || "Resume")
  );
  const [busy, setBusy] = useState<"pdf" | "ats" | "txt" | "docx" | "email" | null>(null);
  const [format, setFormat] = useState<Format>("pdf");
  const updateDesign = useEditorStore((s) => s.updateDesign);
  const atsScore = useAtsScore((s) => (document ? s.byDoc[document.id] : undefined));
  const letter = isLetterPage(document?.design.pageSize);
  const [pages, setPages] = useState<number | null>(null);
  const [snap, setSnap] = useState("");
  useEffect(() => {
    // Measured after the paper size settles on the canvas.
    const t = window.setTimeout(() => {
      setPages(measurePages(letter));
      setSnap(snapshotHtml());
    }, 120);
    return () => window.clearTimeout(t);
  }, [letter]);
  const plain = useMemo(
    () => (document ? withProvenance(document.content, () => flattenResumeText(scrubPlaceholders(document))) : ""),
    [document]
  );
  const [error, setError] = useState<string | null>(null);
  /** Free plan: max sections for PDF download (0 = unlimited); null until loaded. */
  const [sectionLimit, setSectionLimit] = useState<number | null>(null);
  const [upgrade, setUpgrade] = useState<{ limit: number; count: number } | null>(null);
  // Phase 1: warn before a download that would leave unedited sample text out.
  const samples = countUneditedSamples(document?.content);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let alive = true;
    fetch(`${getApiUrl()}/user/pdf-rules`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { sectionLimit?: unknown } | null) => {
        if (alive && d && typeof d.sectionLimit === "number") setSectionLimit(d.sectionLimit);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  async function downloadPdf(ats = false) {
    if (!document) return;
    const name = sanitizeFileName(fileName) + (ats ? "-ATS" : "");
    const out = ats ? atsVersion(document) : { content: document.content, design: document.design };
    // Free-plan section limit: Header / Personal Info excluded, filled and empty sections count.
    const count = countResumeSections(document.content);
    if (sectionLimit !== null && sectionLimitBlocked(count, sectionLimit)) {
      setUpgrade({ limit: sectionLimit, count });
      return;
    }
    setBusy(ats ? "ats" : "pdf");
    setError(null);
    try {
      const token = getToken();
      if (!token) {
        throw new Error("Please sign in again, then retry download.");
      }

      // Send live editor document so PDF matches what you see (WYSIWYG)
      const res = await fetch(`${getApiUrl()}/export/${documentId}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          filename: name,
          title: document.title,
          content: out.content,
          design: out.design,
          layoutKey: document.layoutKey,
        }),
      });
      const type = res.headers.get("content-type") || "";
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        const blocked = res.status === 402 ? sectionLimitFromBody(data) : null;
        if (blocked) {
          setSectionLimit(blocked.limit);
          setUpgrade(blocked);
          return;
        }
        throw new Error(
          (data && (data.message || data.error)) || `Export failed (${res.status})`
        );
      }
      if (!type.includes("application/pdf")) {
        throw new Error("Server did not return a PDF. Is the API up to date?");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = window.document.createElement("a");
      a.href = url;
      a.download = `${name}.pdf`;
      window.document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setModal(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "PDF export failed.");
    } finally {
      setBusy(null);
    }
  }

  async function downloadDocx() {
    if (!document) return;
    const name = sanitizeFileName(fileName);
    setBusy("docx");
    setError(null);
    try {
      const blob = await withProvenance(document.content, () => resumeToDocxBlob(scrubPlaceholders(document)));
      const url = URL.createObjectURL(blob);
      const a = window.document.createElement("a");
      a.href = url;
      a.download = `${name}.docx`;
      window.document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setModal(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "DOCX export failed.");
    } finally {
      setBusy(null);
    }
  }

  function downloadTxt() {
    if (!document) return;
    const name = sanitizeFileName(fileName);
    setBusy("txt");
    const text = withProvenance(document.content, () => flattenResumeText(scrubPlaceholders(document)));
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = window.document.createElement("a");
    a.href = url;
    a.download = `${name}.txt`;
    window.document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setBusy(null);
    setModal(null);
  }

  function sendEmail() {
    setBusy("email");
    const name = sanitizeFileName(fileName);
    const subject = encodeURIComponent(`${name} resume`);
    const body = encodeURIComponent(
      document
        ? `Hi,\n\nPlease find my resume summary:\n\n${flattenResumeText(document).slice(0, 1200)}\n\n— Sent from CVotter`
        : "Resume"
    );
    window.location.href = `mailto:?subject=${subject}&body=${body}`;
    setBusy(null);
  }

  if (upgrade) {
    return <UpgradeSectionsDialog limit={upgrade.limit} count={upgrade.count} onClose={() => setModal(null)} onEditSections={() => setModal(null)} />;
  }

  const run = () => {
    if (format === "pdf") void downloadPdf();
    else if (format === "ats") void downloadPdf(true);
    else if (format === "docx") void downloadDocx();
    else downloadTxt();
  };
  const fmt = FORMATS.find((f) => f.id === format)!;
  const paperLabel = letter ? "Letter" : "A4";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2a2438]/55 p-4 backdrop-blur-[1px] max-[720px]:items-end max-[720px]:p-0">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="download-title"
        data-testid="download-modal"
        className="rb-pop flex max-h-[92vh] w-full max-w-[880px] overflow-hidden rounded-2xl bg-white shadow-2xl max-[720px]:max-h-[94vh] max-[720px]:flex-col max-[720px]:rounded-b-none"
      >
        <div className="rb-scroll min-w-0 flex-1 overflow-y-auto p-6 max-[720px]:p-4">
          <div className="relative">
            <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#0f5f59]">Last step</div>
            <h2 id="download-title" className="mt-0.5 text-[22px] font-bold text-slate-900">Download your resume</h2>
            <button
              type="button"
              aria-label="Close"
              onClick={() => setModal(null)}
              className="absolute -right-1 -top-1 rounded-md p-1 text-[#9aa3ad] hover:bg-[#f1f3f5]"
            >
              <X size={18} />
            </button>
          </div>

          <label htmlFor="download-file-name" className="mb-1 mt-4 block text-[12px] font-semibold text-slate-700">File name</label>
          <div className="flex items-center rounded-lg border border-[#d5d8dd] pr-3 focus-within:ring-2 focus-within:ring-[var(--rb-teal)]">
            <input
              id="download-file-name"
              data-testid="download-file-name"
              value={fileName}
              onChange={(e) => setFileName(e.target.value.replace(/[^\w\s-]/g, ""))}
              className="min-w-0 flex-1 rounded-lg px-3 py-2.5 text-sm outline-none"
            />
            <span className="text-sm text-[#6b7280]" data-testid="download-ext">{format === "ats" ? "-ATS.pdf" : EXT[format]}</span>
          </div>
          <p className="mt-1 text-[11px] text-[#9aa3ad]">Letters, numbers and spaces only. Other characters are removed.</p>

          <div className="mt-4 space-y-2" role="radiogroup" aria-label="File format">
            {FORMATS.map((f) => {
              const on = format === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  data-testid={`format-${f.id}`}
                  onClick={() => setFormat(f.id)}
                  className={clsx(
                    "flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left transition",
                    on ? "border-[#0f5f59] bg-[#0f5f59]/[0.04] ring-1 ring-[#0f5f59]/40" : "border-slate-200 hover:border-slate-300"
                  )}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-[10px] font-bold text-white">{f.badge}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5 text-[14px] font-semibold text-slate-900">
                      {f.title}
                      {f.tag && <span className={clsx("rounded-full px-2 py-px text-[10.5px] font-semibold", f.tagClass)}>{f.tag}</span>}
                    </span>
                    <span className="block text-[12px] text-slate-500">{f.note}</span>
                  </span>
                  <span className={clsx("flex h-4 w-4 shrink-0 items-center justify-center rounded-full border", on ? "border-[#0f5f59]" : "border-slate-300")}>
                    {on && <span className="h-2 w-2 rounded-full bg-[#0f5f59]" />}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex items-center gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[12px] font-semibold" role="group" aria-label="Paper size">
              {(["A4", "US Letter"] as const).map((size) => {
                const on = size === "A4" ? !letter : letter;
                return (
                  <button
                    key={size}
                    type="button"
                    aria-pressed={on}
                    data-testid={`paper-${size === "A4" ? "a4" : "letter"}`}
                    onClick={() => updateDesign({ pageSize: size })}
                    className={clsx("rounded-md px-3 py-1", on ? "bg-slate-900 text-white" : "text-slate-600")}
                  >
                    {size === "A4" ? "A4" : "Letter"}
                  </button>
                );
              })}
            </div>
            <span className="text-[12px] text-slate-400">Paper size</span>
          </div>

          {error && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
              {error}
            </div>
          )}
        </div>

        <div className="flex w-[300px] shrink-0 flex-col bg-[#f4f5f7] p-5 max-[720px]:w-full max-[720px]:p-4">
          <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-slate-500">Before you download</div>
          <ul className="mt-2 space-y-1.5 rounded-xl bg-white p-3 text-[12.5px] text-slate-700" data-testid="download-checks">
            <li className="flex gap-2">
              {typeof atsScore === "number" ? (
                <>
                  <Check size={14} className="mt-0.5 shrink-0 text-emerald-600" /> ATS score {atsScore}
                </>
              ) : (
                <>
                  <Check size={14} className="mt-0.5 shrink-0 text-slate-300" />
                  <button type="button" className="text-left font-semibold text-[#0f5f59] hover:underline" onClick={() => { setModal(null); useEditorStore.getState().setActivePanel("ats"); }}>
                    Check your ATS score
                  </button>
                </>
              )}
            </li>
            {format !== "txt" && (
              <li className="flex gap-2">
                <Check size={14} className="mt-0.5 shrink-0 text-emerald-600" />
                {format === "docx" ? "Plain paragraphs, no tables or text boxes" : "Text is selectable, fonts are embedded"}
              </li>
            )}
            {(format === "pdf" || format === "ats") && (
              <li className="flex gap-2" data-testid="download-pages">
                <Check size={14} className="mt-0.5 shrink-0 text-emerald-600" />
                {format === "pdf" && pages ? `${pages} ${pages === 1 ? "page" : "pages"}, ${paperLabel}` : paperLabel}
              </li>
            )}
            {samples > 0 && (
              <li className="flex gap-2 text-amber-800" data-sample-warning role="alert">
                <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-600" />
                <span>
                  {samples} {samples === 1 ? "field still has" : "fields still have"} sample text. It is left out of the file.{" "}
                  <button type="button" className="font-semibold text-[#0f5f59] underline" onClick={() => setModal(null)}>
                    Fix
                  </button>
                </span>
              </li>
            )}
          </ul>

          <div className="mt-3 flex flex-1 flex-col items-center max-[720px]:hidden">
            <div className="relative h-[264px] w-[187px] overflow-hidden rounded-md bg-white shadow-md ring-1 ring-black/5" aria-hidden data-testid="download-preview">
              {format === "pdf" && snap ? (
                <div
                  inert
                  className="pointer-events-none origin-top-left"
                  style={{ width: 794, transform: `scale(${187 / 794})` }}
                  dangerouslySetInnerHTML={{ __html: snap }}
                />
              ) : (
                <pre className="whitespace-pre-wrap p-2.5 font-sans text-[5px] leading-[1.35] text-slate-700">{plain.slice(0, 2400)}</pre>
              )}
            </div>
            <div className="mt-1.5 text-[11px] text-slate-500">{format === "pdf" ? "Preview of the selected file" : "What this file contains"}</div>
          </div>

          <div className="mt-4 flex gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={sendEmail}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-[13px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Email to me
            </button>
            <button
              type="button"
              data-testid="download-go"
              disabled={busy !== null}
              onClick={run}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#4d9d92] px-3 py-2.5 text-[13px] font-semibold text-white shadow-sm hover:bg-[#3f877d] disabled:opacity-60"
            >
              <Download size={14} />
              {busy && busy !== "email" ? "Preparing…" : `Download ${fmt.id === "ats" ? "ATS PDF" : fmt.badge === "DOC" ? "DOCX" : fmt.badge}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
