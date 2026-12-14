"use client";

import { confirmDialog, noticeDialog } from "@/components/a11y/ConfirmDialog";
import dynamic from "next/dynamic";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useEscapeClose } from "@/hooks/useEscapeClose";
import {
  CheckCircle2,
  ClipboardList,
  Download,
  Eye,
  Link2,
  ListOrdered,
  Minus,
  LayoutTemplate,
  Palette,
  Plus,
  Redo2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";
import clsx from "clsx";
import { ResumeCanvas } from "@/components/resume/ResumeCanvas";
import { SiteLogo } from "@/components/brand/SiteLogo";
import { TextFormatToolbar } from "@/components/resume/TextFormatToolbar";
import { ImproveTextPanel } from "@/components/editor/ImproveTextPanel";
import { AtsModal } from "@/components/editor/AtsModal";
import { GuidePanel } from "@/components/editor/GuidePanel";
import { AtsPanel, useAtsScore } from "@/components/editor/AtsPanel";
import { ColourDock } from "@/components/editor/ColourDock";
import { EditorTour } from "@/components/editor/EditorTour";
import { AddSectionModal } from "@/components/editor/AddSectionModal";
import { PreviewModal } from "@/components/editor/PreviewModal";
import { SharePanel } from "@/components/editor/SharePanel";
import { SidePanelFrame } from "@/components/editor/SidePanelFrame";
import { DownloadModal } from "@/components/editor/DownloadModal";
import { SampleBanner } from "@/components/editor/SampleBanner";
import { ProfileMenu } from "@/components/editor/ProfileMenu";
import { GenerateLetterDialog } from "@/components/coverLetters/GenerateLetterDialog";
import { roleFromHeadline } from "@/lib/coverLetters";
import { ChevronUp, Mail, Pencil } from "lucide-react";
import { ApiError, apiFetch } from "@/lib/api";
import { fallbackResumeTitle, useEditorStore } from "@/store/editorStore";
import type { ResumeDocument } from "@/shared";

const DesignStudio = dynamic(() => import("@/components/editor/DesignStudio").then((m) => m.DesignStudio), {
  ssr: false,
  loading: () => <div className="h-full w-full bg-white" aria-busy="true" />,
});

const RearrangePanel = dynamic(() => import("@/components/editor/RearrangePanel").then((m) => m.RearrangePanel), {
  ssr: false,
  loading: () => <div className="h-full w-full bg-white" aria-busy="true" />,
});
// The visual two-column layout dialog is only needed when opened from the Rearrange panel.
const RearrangeModal = dynamic(() => import("@/components/editor/RearrangeModal").then((m) => m.RearrangeModal), { ssr: false });

type Props = {
  documentId: string;
};

function sameResume(a: ResumeDocument, b: ResumeDocument) {
  return JSON.stringify({ ...a, updatedAt: "" }) === JSON.stringify({ ...b, updatedAt: "" });
}

export function EditorShell({ documentId }: Props) {
  // Named resumeDoc (not `document`) so the DOM global is never shadowed (BUG-917).
  const resumeDoc = useEditorStore((s) => s.document);
  const activePanel = useEditorStore((s) => s.activePanel);
  const atsScore = useAtsScore((s) => s.byDoc[documentId]);
  const modal = useEditorStore((s) => s.modal);
  const setActivePanel = useEditorStore((s) => s.setActivePanel);
  const setModal = useEditorStore((s) => s.setModal);
  const dirty = useEditorStore((s) => s.dirty);
  const saveStatus = useEditorStore((s) => s.saveStatus);
  const pastCount = useEditorStore((s) => s.past.length);
  const futureCount = useEditorStore((s) => s.future.length);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const setSaveStatus = useEditorStore((s) => s.setSaveStatus);
  const updateTitle = useEditorStore((s) => s.updateTitle);
  const setDocument = useEditorStore((s) => s.setDocument);
  const setSelectedSectionId = useEditorStore((s) => s.setSelectedSectionId);
  const setSelectedItemId = useEditorStore((s) => s.setSelectedItemId);
  const selectedItemId = useEditorStore((s) => s.selectedItemId);
  const canvasZoom = useEditorStore((s) => s.canvasZoom);
  const setCanvasZoom = useEditorStore((s) => s.setCanvasZoom);
  const editorToast = useEditorStore((s) => s.editorToast);
  const setEditorToast = useEditorStore((s) => s.setEditorToast);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveVersion = useRef(0);
  const inflight = useRef<AbortController | null>(null);
  const pauseAutosave = useRef(false);
  const canvasInnerRef = useRef<HTMLDivElement>(null);
  const [completing, setCompleting] = useState(false);
  const [letterDialog, setLetterDialog] = useState<"finalized" | "open" | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [canvasSize, setCanvasSize] = useState({ w: 794, h: 1123 });
  // Phones (<=720px): Edit = guided form, Preview = the page. Ignored on wider screens.
  const [mobileTab, setMobileTab] = useState<"edit" | "preview">("edit");
  /** Phone: the Guided edit form opens over the page (from the Guided tool or "Edit <section>"). */
  const [mobileGuide, setMobileGuide] = useState(false);
  const [titleFocused, setTitleFocused] = useState(false);
  const selectedSectionId = useEditorStore((s) => s.selectedSectionId);

  // BUG-1302: layout effects run before the first paint, so zoom, page size and the hint
  // strip are already final when the editor appears (no visible shift).
  useLayoutEffect(() => {
    const width = window.innerWidth;
    if (width <= 480) setCanvasZoom(0.45);
    else if (width <= 820) setCanvasZoom(0.8);
  }, [setCanvasZoom]);

  const closeOverlays = useCallback(() => {
    if (modal) setModal(null);
    else if (activePanel) setActivePanel(null);
    else if (selectedItemId) setSelectedItemId(null);
    else setSelectedSectionId(null);
  }, [
    modal,
    activePanel,
    selectedItemId,
    setModal,
    setActivePanel,
    setSelectedItemId,
    setSelectedSectionId,
  ]);

  useEscapeClose(closeOverlays, true, { base: true });

  // Lock page scroll so browser zoom never clips the left sidebar off-screen
  useEffect(() => {
    const html = window.document.documentElement;
    const body = window.document.body;
    const prevHtml = html.style.overflow;
    const prevBody = body.style.overflow;
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    return () => {
      html.style.overflow = prevHtml;
      body.style.overflow = prevBody;
    };
  }, []);

  // Click empty canvas / chrome (not a section/entry/toolbar) → unselect
  useEffect(() => {
    function onPointerDown(e: PointerEvent) {
      const t = e.target as HTMLElement | null;
      if (!t) return;
      if (
        t.closest(
          "[data-section-id], [data-entry-id], .rb-toolbar, .rb-entry-add, .editor-tools-nav, .editor-float-rail, .editor-side-panel, [role='dialog'], .rb-pop"
        )
      ) {
        return;
      }
      const { selectedSectionId, selectedItemId } = useEditorStore.getState();
      if (selectedSectionId || selectedItemId) {
        useEditorStore.setState({ selectedSectionId: null, selectedItemId: null });
      }
    }
    window.document.addEventListener("pointerdown", onPointerDown, true);
    return () => window.document.removeEventListener("pointerdown", onPointerDown, true);
  }, []);

  useLayoutEffect(() => {
    const el = canvasInnerRef.current;
    if (!el) return;
    const sync = () => {
      setCanvasSize({
        w: Math.max(el.offsetWidth, 1),
        h: Math.max(el.offsetHeight, 1),
      });
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [resumeDoc?.id, resumeDoc?.layoutKey, resumeDoc?.design.pageSize, resumeDoc?.design.columnLayout]);

  const saveNow = useCallback(async () => {
    const current = useEditorStore.getState().document;
    if (!current) return;
    const version = ++saveVersion.current;
    const snapshot = current;
    const title = fallbackResumeTitle(snapshot.title);

    inflight.current?.abort();
    const controller = new AbortController();
    inflight.current = controller;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setSaveStatus("error");
      setEditorToast("You're offline. Edits stay on this page and save when you reconnect.");
      return;
    }
    setSaveStatus("saving");
    try {
      const res = await apiFetch<{ resume: typeof current }>(`/resumes/${documentId}`, {
        method: "PUT",
        body: JSON.stringify({
          title,
          templateId: snapshot.templateId,
          layoutKey: snapshot.layoutKey,
          content: snapshot.content,
          design: snapshot.design,
          isComplete: snapshot.isComplete,
        }),
        signal: controller.signal,
      });
      if (version !== saveVersion.current) return;
      const latest = useEditorStore.getState().document;
      if (!latest || !sameResume(latest, snapshot)) return;
      useEditorStore.setState({
        document: {
          ...latest,
          title,
          updatedAt: res.resume.updatedAt,
        },
        dirty: false,
        saveStatus: "saved",
      });
      try {
        localStorage.setItem(`rb-tab:${documentId}`, String(Date.now()));
      } catch {
        /* private mode can block storage */
      }
    } catch (err) {
      if (version !== saveVersion.current) return;
      if (err instanceof Error && err.name === "AbortError") return;
      const latest = useEditorStore.getState().document;
      if (!latest || !sameResume(latest, snapshot)) return;
      setSaveStatus("error");
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setEditorToast("You're offline. Edits stay on this page and save when you reconnect.");
      } else if (err instanceof ApiError && err.status === 401) {
        setEditorToast("Your session expired. Sign in again. The text on this page is still here.");
      }
    }
  }, [documentId, setEditorToast, setSaveStatus]);

  useEffect(() => {
    if (!resumeDoc || !dirty || pauseAutosave.current) return;

    if (timer.current) clearTimeout(timer.current);
    setSaveStatus("saving");
    timer.current = setTimeout(() => {
      void saveNow();
    }, 500);

    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [resumeDoc, dirty, saveNow, setSaveStatus]);

  useEffect(() => {
    function flush() {
      window.dispatchEvent(new Event("rb-flush-fields"));
      if (useEditorStore.getState().dirty) void saveNow();
    }
    function onLeave(event: BeforeUnloadEvent) {
      flush();
      if (!useEditorStore.getState().dirty) return;
      event.preventDefault();
      event.returnValue = "";
    }
    function onHide() {
      if (document.visibilityState === "hidden") flush();
    }
    window.addEventListener("beforeunload", onLeave);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("beforeunload", onLeave);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [saveNow]);

  useLayoutEffect(() => {
    try {
      if (!localStorage.getItem("rb-editor-hint")) setShowHint(true);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    function reconnect() {
      if (useEditorStore.getState().dirty) void saveNow();
    }
    function otherTab(event: StorageEvent) {
      if (event.key !== `rb-tab:${documentId}` || !event.newValue) return;
      setEditorToast("This resume changed in another tab. Refresh before more edits so you don't overwrite it.");
    }
    window.addEventListener("online", reconnect);
    window.addEventListener("storage", otherTab);
    return () => {
      window.removeEventListener("online", reconnect);
      window.removeEventListener("storage", otherTab);
    };
  }, [documentId, saveNow, setEditorToast]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const meta = event.ctrlKey || event.metaKey;
      if (!meta) return;
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        undo();
      } else if (key === "y" || (key === "z" && event.shiftKey)) {
        event.preventDefault();
        redo();
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [undo, redo]);

  async function markComplete() {
    const existing = useEditorStore.getState().document;
    if (!existing) return;
    if (existing.isComplete) {
      if (!(await confirmDialog({ title: "Move this resume back to Draft?", body: "Your cover letters stay saved.", confirmLabel: "Move to Draft" }))) return;
      setCompleting(true);
      try {
        await apiFetch(`/resumes/${documentId}`, {
          method: "PUT",
          body: JSON.stringify({ isComplete: false }),
        });
        useEditorStore.getState().commitDocument({ ...useEditorStore.getState().document!, isComplete: false });
        useEditorStore.getState().markSaved();
      } catch (err) {
        void noticeDialog("Could not move the resume back to Draft", err instanceof Error ? err.message : undefined);
      } finally {
        setCompleting(false);
      }
      return;
    }
    pauseAutosave.current = true;
    if (timer.current) clearTimeout(timer.current);
    inflight.current?.abort();
    saveVersion.current += 1;
    setCompleting(true);
    try {
      if (!useEditorStore.getState().document?.title.trim()) {
        useEditorStore.getState().blurTitle();
      }
      const current = useEditorStore.getState().document;
      if (!current) return;
      const preserved = {
        title: current.title,
        templateId: current.templateId,
        layoutKey: current.layoutKey,
        content: current.content,
        design: current.design,
      };
      await apiFetch(`/resumes/${documentId}`, {
        method: "PUT",
        body: JSON.stringify(preserved),
      });
      await apiFetch(`/resumes/${documentId}/complete`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      const latest = useEditorStore.getState().document;
      if (!latest) return;
      useEditorStore.getState().commitDocument({
        ...latest,
        isComplete: true,
      });
      const same =
        latest.title === preserved.title &&
        latest.templateId === preserved.templateId &&
        latest.layoutKey === preserved.layoutKey &&
        latest.content === preserved.content &&
        latest.design === preserved.design;
      if (same) useEditorStore.getState().markSaved();
      // Batch 2: finalizing offers an automatic cover letter (optional, "Skip for now").
      setLetterDialog("finalized");
    } catch (err) {
      void noticeDialog("Could not finalize the resume", err instanceof Error ? err.message : undefined);
    } finally {
      pauseAutosave.current = false;
      setCompleting(false);
      if (useEditorStore.getState().dirty) void saveNow();
    }
  }

  if (!resumeDoc) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-600">
        No resume loaded.
      </div>
    );
  }

  const saveLabel =
    saveStatus === "saving"
      ? "Saving…"
      : saveStatus === "saved"
        ? "Saved"
        : saveStatus === "error"
          ? "Save failed"
          : dirty
            ? "Unsaved changes"
            : "All changes saved";

  const sidePanel =
    activePanel === "improve" ? (
      <ImproveTextPanel />
    ) : activePanel === "templates" || activePanel === "design" ? (
      // Plan A · Presets Studio: Looks first, then Template & colour, Font & spacing, Page setup, Alignments.
      <DesignStudio startOn={activePanel} />
    ) : activePanel === "share" ? (
      <SharePanel documentId={documentId} />
    ) : activePanel === "guide" ? (
      <GuidePanel />
    ) : activePanel === "ats" ? (
      <AtsPanel />
    ) : activePanel === "rearrange" ? (
      <RearrangePanel />
    ) : null;

  const frameW = canvasSize.w * canvasZoom;
  const frameH = canvasSize.h * canvasZoom;

  return (
    <div className="editor-shell fixed inset-0 z-0 flex flex-col overflow-hidden bg-[var(--rb-bg)]">
      {/* The print @page rule comes from ResumeCanvas (it always overrode this one). */}
      {/* App chrome · Plan A: dark navy bar (logo, title, undo/redo, saved, Upgrade, Finalize, account) */}
      <header className="editor-top editor-top--navy z-40 flex h-[52px] shrink-0 items-center gap-2.5 bg-[#1e1b4b] px-4 text-white">
        <Link href="/user/dashboard" className="inline-flex shrink-0 items-center" aria-label="CVotter dashboard">
          <SiteLogo height={26} variant="white" />
        </Link>
        <label className="editor-title-box group relative flex min-w-0 shrink items-center gap-1.5 rounded-lg border-[1.5px] border-white/25 bg-white/10 px-2.5 py-1 focus-within:border-white/60 hover:border-white/40" title={resumeDoc.title || "Untitled resume"}>
          <input
            value={resumeDoc.title}
            aria-label="Resume title"
            maxLength={100}
            onChange={(e) => updateTitle(e.target.value)}
            onFocus={() => setTitleFocused(true)}
            onBlur={() => {
              setTitleFocused(false);
              useEditorStore.getState().blurTitle();
            }}
            className="editor-title-input min-w-0 flex-1 truncate bg-transparent text-[13.5px] font-bold text-white outline-none placeholder:text-white/60"
          />
          <Pencil size={12} aria-hidden="true" className="shrink-0 text-white/70" />
          {titleFocused && resumeDoc.title.length >= 80 && (
            <span className="pointer-events-none absolute left-2 top-full z-50 mt-1 rounded-md bg-slate-900 px-2 py-1 text-[10.5px] font-semibold text-white shadow-lg" aria-live="polite">
              {resumeDoc.title.length}/100 characters
            </span>
          )}
        </label>
        <div className="editor-top-edit flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            aria-label="Undo"
            title="Undo"
            disabled={pastCount === 0}
            onClick={() => undo()}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 disabled:opacity-35"
          >
            <Undo2 size={15} />
          </button>
          <button
            type="button"
            aria-label="Redo"
            title="Redo"
            disabled={futureCount === 0}
            onClick={() => redo()}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 disabled:opacity-35"
          >
            <Redo2 size={15} />
          </button>
          <span
            data-testid="save-status"
            className={clsx(
              "editor-save-pill rounded-full px-2.5 py-1 text-[12px] font-bold",
              saveStatus === "error" ? "bg-red-500/20 text-red-200" : saveStatus === "saved" || (!dirty && saveStatus !== "saving") ? "bg-green-400/15 text-green-200" : "bg-white/10 text-indigo-100"
            )}
          >
            {saveLabel === "Saved" || saveLabel === "All changes saved" ? "Saved ✓" : saveLabel}
          </span>
          {saveStatus === "error" && (
            <button
              type="button"
              onClick={() => void saveNow()}
              className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-xs font-semibold text-red-200 hover:bg-white/10"
            >
              <RotateCcw size={12} />
              Retry
            </button>
          )}
        </div>
        <div className="ml-auto flex min-w-0 items-center gap-2 whitespace-nowrap text-xs">
          {resumeDoc.isComplete && (
            <button
              type="button"
              onClick={() => setLetterDialog("open")}
              aria-label="Generate cover letter"
              title="Generate a cover letter from this resume"
              className="editor-top-desktop inline-flex items-center gap-1 rounded-lg border-[1.5px] border-white/30 px-2.5 py-1.5 font-semibold text-white hover:bg-white/10"
            >
              <Mail size={14} />
              <span className="max-lg:hidden">Cover letter</span>
            </button>
          )}
          <ProfileMenu
            beforeAccount={
              <span className="editor-top-desktop inline-flex">
                <FinalizeButton isComplete={Boolean(resumeDoc.isComplete)} completing={completing} onClick={markComplete} />
              </span>
            }
          />
        </div>
      </header>

      {/* Phone: Edit | Preview switch with Saved and Finalize (Plan A mobile) */}
      <div className="editor-mobile-tabs">
        <div role="tablist" aria-label="Editor view" className="editor-mobile-switch">
          {(["edit", "preview"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={mobileTab === tab}
              data-testid={`mobile-tab-${tab}`}
              onClick={() => {
                setMobileTab(tab);
                if (tab === "preview") setMobileGuide(false);
              }}
              className={clsx("editor-mobile-tab", mobileTab === tab && "is-active")}
            >
              {tab === "edit" ? "Edit" : "Preview"}
            </button>
          ))}
        </div>
        <span className={clsx("editor-mobile-saved", saveStatus === "error" && "is-error")}>{saveStatus === "error" ? "Save failed" : dirty ? "Saving…" : "Saved ✓"}</span>
        <FinalizeButton isComplete={Boolean(resumeDoc.isComplete)} completing={completing} onClick={markComplete} compact />
      </div>

      {/* Plan A: full-width tool tabs under the top bar (desktop and tablet; phones use the bottom tool bar) */}
      <nav aria-label="Editor tools" className="editor-tools-bar editor-tools-row z-30 flex h-12 shrink-0 items-center gap-1.5 overflow-x-auto border-b border-[#cbd5e1] bg-white px-3.5">
        {TOOL_TABS.map((t) => {
          const on = (t.panels as readonly string[]).includes(activePanel ?? "");
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              data-testid={`tool-${t.id}`}
              aria-pressed={on}
              onClick={() => setActivePanel(on ? null : t.panels[0])}
              className={clsx(
                "editor-tool-btn inline-flex shrink-0 items-center gap-1.5 rounded-[9px] px-3 py-2 text-[13px] font-bold transition",
                on ? "bg-[#1e1b4b] text-white" : "text-[#1e1b4b] hover:bg-[#eef2ff]"
              )}
            >
              <Icon size={15} aria-hidden="true" />
              {t.id === "ats" && typeof atsScore === "number" ? (
                <>
                  ATS Checker <span data-testid="tool-ats-score" className={clsx("rounded-md px-1.5 text-[11.5px]", on ? "bg-white/20" : "bg-[#eef2ff]")}>{atsScore}</span>
                </>
              ) : (
                t.label
              )}
            </button>
          );
        })}
      </nav>

      {/* Workspace: sidebar | (tools above resume + canvas) */}
      <div className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
        {mobileGuide && (
          <div className="editor-mobile-edit" data-testid="mobile-edit">
            <GuidePanel onClose={() => setMobileGuide(false)} />
          </div>
        )}
        {sidePanel ? (
          <SidePanelFrame
            panel={activePanel ?? ""}
            className={clsx(
              "editor-side-panel relative z-30 flex h-full shrink-0 flex-col overflow-hidden border-r border-[#e4e7ec] bg-white shadow-[4px_0_24px_rgba(30,35,42,0.06)]",
              activePanel === "guide" ? "editor-side-panel--guide" : activePanel === "ats" ? "editor-side-panel--ats" : activePanel === "design" || activePanel === "templates" || activePanel === "rearrange" || activePanel === "improve" ? "editor-side-panel--studio" : "w-[300px]"
            )}
          >
            {sidePanel}
          </SidePanelFrame>
        ) : null}

        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[var(--rb-bg)]">
          {showHint && (
            <div className="flex items-center justify-between gap-3 border-b border-[#d7ebe7] bg-[#f3faf8] px-4 py-2 text-[12px] text-[#24574f]">
              <p>Click any text to edit. Changes save automatically. Use Undo if you need the previous version.</p>
              <button
                type="button"
                className="shrink-0 rounded-md px-2 py-1 font-semibold hover:bg-white"
                onClick={() => {
                  setShowHint(false);
                  try {
                    localStorage.setItem("rb-editor-hint", "1");
                  } catch {
                    /* ignore */
                  }
                }}
              >
                Got it
              </button>
            </div>
          )}
          {editorToast && (
            <div className="absolute left-1/2 top-14 z-40 flex -translate-x-1/2 items-center gap-2 rounded-lg border border-[#f0d9a8] bg-[#fff6e5] px-3 py-2 text-[13px] font-medium text-[#8a5a12] shadow-md">
              <span>{editorToast}</span>
              <button
                type="button"
                className="rounded p-0.5 hover:bg-[#fde9c3]"
                aria-label="Dismiss notice"
                onClick={() => setEditorToast(null)}
              >
                <X size={14} />
              </button>
            </div>
          )}

          <SampleBanner documentId={documentId} />

          <main aria-label="Resume" className="rb-scroll relative min-h-0 flex-1 overflow-x-auto overflow-y-auto">
            <div className="editor-canvas-stage">
              <div
                className="editor-canvas-cluster"
                style={{ width: frameW, height: frameH }}
              >
                <div className="editor-canvas-frame" style={{ width: frameW, height: frameH }}>
                  <div
                    ref={canvasInnerRef}
                    className="editor-canvas-scale origin-top-left"
                    style={{ transform: `scale(${canvasZoom})` }}
                  >
                    <ResumeCanvas />
                  </div>
                </div>

                {/* Float actions stay beside the page (outside scale) */}
                <div className="editor-float-rail">
                  <button
                    type="button"
                    aria-label="Preview resume"
                    title="Preview resume"
                    onClick={() => setModal("preview")}
                    className="rb-float-btn"
                  >
                    <Eye size={18} strokeWidth={1.75} />
                  </button>
                  <button
                    type="button"
                    aria-label="Download"
                    title="Download"
                    onClick={() => setModal("download")}
                    className="rb-float-btn"
                  >
                    <Download size={18} strokeWidth={1.75} />
                  </button>
                  <button
                    type="button"
                    aria-label="Share link"
                    title="Share link"
                    onClick={() =>
                      setActivePanel(activePanel === "share" ? null : "share")
                    }
                    className="rb-float-btn"
                  >
                    <Link2 size={18} strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            </div>
          </main>

          {activePanel === "templates" && (
            <div className="pointer-events-none absolute bottom-14 left-1/2 z-30 -translate-x-1/2 max-[720px]:hidden">
              <ColourDock />
            </div>
          )}

          {selectedSectionId && !sidePanel && (
            <button
              type="button"
              data-testid="mobile-edit-section"
              onClick={() => {
                setMobileTab("edit");
                setMobileGuide(true);
              }}
              className="editor-mobile-only absolute bottom-[4.5rem] right-3 z-30 items-center gap-1.5 rounded-full bg-slate-900 px-3.5 py-2 text-[12px] font-semibold text-white shadow-lg"
            >
              Edit {sectionLabel(resumeDoc, selectedSectionId)}
            </button>
          )}

          {/* Plan A bottom bar: zoom on the left; Share and Download on the right. On phones it is the Preview-mode bar. */}
          <div role="region" aria-label="Zoom and export" className={clsx("editor-zoom-bar flex h-[46px] shrink-0 items-center gap-2.5 border-t border-[#cbd5e1] bg-white px-3.5", mobileTab === "preview" && "is-mobile-preview")}>
            <div className="flex items-center overflow-hidden rounded-[9px] border-[1.5px] border-[#cbd5e1] text-[12.5px] font-bold text-[#1e1b4b]">
              <button
                type="button"
                aria-label="Zoom out"
                title="Zoom out"
                disabled={canvasZoom <= 0.4}
                onClick={() => setCanvasZoom(Number((canvasZoom - 0.1).toFixed(1)))}
                className="px-2.5 py-1.5 hover:bg-[#eef2ff] disabled:opacity-40"
              >
                <Minus size={14} />
              </button>
              <span className="min-w-[3.4rem] border-x-[1.5px] border-[#e2e8f0] py-1.5 text-center tabular-nums" aria-live="polite">
                {Math.round(canvasZoom * 100)}%
              </span>
              <button
                type="button"
                aria-label="Zoom in"
                title="Zoom in"
                disabled={canvasZoom >= 1.3}
                onClick={() => setCanvasZoom(Number((canvasZoom + 0.1).toFixed(1)))}
                className="px-2.5 py-1.5 hover:bg-[#eef2ff] disabled:opacity-40"
              >
                <Plus size={14} />
              </button>
              <button
                type="button"
                aria-label="Reset zoom"
                title="Reset zoom to 100%"
                onClick={() => setCanvasZoom(1)}
                className="editor-zoom-reset inline-flex items-center gap-1 border-l-[1.5px] border-[#e2e8f0] px-2.5 py-1.5 hover:bg-[#eef2ff]"
              >
                <RotateCcw size={12} aria-hidden="true" />
                Reset
              </button>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                data-testid="bottom-share"
                aria-label="Share link"
                onClick={() => setActivePanel(activePanel === "share" ? null : "share")}
                className="inline-flex items-center gap-1.5 rounded-[9px] border-[1.5px] border-[#cbd5e1] bg-white px-3 py-1.5 text-[12.5px] font-bold text-[#1e1b4b] hover:bg-[#eef2ff]"
              >
                <Link2 size={14} aria-hidden="true" />
                Share
              </button>
              <button
                type="button"
                data-testid="bottom-download"
                aria-label="Download"
                onClick={() => setModal("download")}
                className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#1e1b4b] px-3.5 py-1.5 text-[12.5px] font-bold text-white hover:bg-[#2e2a6b]"
              >
                <Download size={14} aria-hidden="true" />
                Download
                <ChevronUp size={13} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Phone, Edit mode: the 5 tools at the bottom (thumb-reachable) */}
      {mobileTab === "edit" && (
        <nav className="editor-mobile-bar" aria-label="Editor tools" data-testid="mobile-bar">
          {TOOL_TABS.map((t) => {
            const Icon = t.icon;
            const on = t.id === "guided" ? mobileGuide : (t.panels as readonly string[]).includes(activePanel ?? "");
            return (
              <button
                key={t.id}
                type="button"
                data-testid={`mobile-bar-${t.id}`}
                aria-pressed={on}
                className={clsx(on && "is-active")}
                onClick={() => {
                  if (t.id === "guided") {
                    setActivePanel(null);
                    setMobileGuide(!mobileGuide);
                    return;
                  }
                  setMobileGuide(false);
                  setActivePanel(on ? null : t.panels[0]);
                }}
              >
                <Icon size={17} aria-hidden="true" />
                {t.short}
              </button>
            );
          })}
        </nav>
      )}


      <TextFormatToolbar />
      <EditorTour />

      {modal === "ats" && <AtsModal />}
      {modal === "rearrange" && <RearrangeModal />}
      {modal === "addSection" && <AddSectionModal />}
      {modal === "preview" && <PreviewModal />}
      {modal === "download" && <DownloadModal documentId={documentId} />}
      {letterDialog && (
        <GenerateLetterDialog
          resumes={[{ id: documentId, title: resumeDoc.title || "Resume", isComplete: true }]}
          initialResumeId={documentId}
          defaultRole={roleFromHeadline(
            (resumeDoc.content?.sections?.find((sec) => sec.type === "header") as { title?: string } | undefined)?.title
          )}
          justFinalized={letterDialog === "finalized"}
          showResult
          onClose={() => setLetterDialog(null)}
        />
      )}
    </div>
  );
}

function sectionLabel(doc: { content?: { sections?: { id: string; type: string; title?: string }[] } }, id: string): string {
  const sec = doc.content?.sections?.find((x) => x.id === id);
  if (!sec) return "section";
  if (sec.type === "header") return "contact";
  let t = (typeof sec.title === "string" && sec.title.replace(/<[^>]*>/g, "").trim()) || sec.type;
  if (t === t.toUpperCase()) t = t.charAt(0) + t.slice(1).toLowerCase();
  return t.length > 18 ? `${t.slice(0, 18)}…` : t;
}

const TOOL_TABS = [
  { id: "guided", label: "Guided edit", short: "Guided", icon: ClipboardList, panels: ["guide"] },
  { id: "improve", label: "Improve Text", short: "Improve", icon: Sparkles, panels: ["improve"] },
  { id: "ats", label: "ATS Checker", short: "ATS", icon: ShieldCheck, panels: ["ats"] },
  { id: "rearrange", label: "Rearrange", short: "Arrange", icon: ListOrdered, panels: ["rearrange"] },
  { id: "design", label: "Design & Font", short: "Design", icon: Palette, panels: ["design", "templates"] },
] as const;

function FinalizeButton({ isComplete, completing, onClick, compact }: { isComplete: boolean; completing: boolean; onClick: () => void; compact?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={completing}
      aria-label={isComplete ? "Finalized — move back to draft" : "Finalize resume"}
      title={isComplete ? "Finalized. Click to move it back to Draft." : "Finalize this resume and create a cover letter"}
      className={clsx(
        "inline-flex shrink-0 items-center gap-1 rounded-[9px] font-bold disabled:opacity-60",
        compact ? "px-3 py-1.5 text-[12.5px]" : "px-4 py-2 text-[13px]",
        isComplete ? "bg-[#dcfce7] text-[#14532d]" : "bg-[#15803d] text-white hover:bg-[#166534]"
      )}
    >
      {isComplete && <CheckCircle2 size={14} aria-hidden="true" />}
      {isComplete ? (completing ? "Updating…" : "Finalized") : completing ? "Finalizing…" : compact ? "Finalize" : "Finalize Resume"}
    </button>
  );
}
