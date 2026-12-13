"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, LayoutGrid } from "lucide-react";
import { PDF_TOOL_GROUPS, findPdfTool } from "@/components/nav/tools";
import { ToolIcon } from "./ToolIcon";
import { toolLink, useSignedIn } from "./links";
import { useToolStatus } from "./toolStatus";
import s from "./PdfNav.module.css";

const cx = (...n: Array<string | false | null | undefined>) => n.filter(Boolean).join(" ");
type MenuId = "convert" | "all" | null;

/**
 * PDF section header (iLovePDF style): MERGE PDF · SPLIT PDF · CONVERT PDF ▾ · ALL PDF TOOLS ▾.
 * Desktop: hover/click mega-menu (6 grouped columns, coloured icons). Phone: one button opens an accordion.
 * `inApp` = inside the user dashboard (links go straight to /user/pdf-tools/<slug>).
 */
export function PdfNavBar({ inApp = false, className }: { inApp?: boolean; className?: string }) {
  const pathname = usePathname() || "";
  const signedIn = useSignedIn();
  const status = useToolStatus();
  const [open, setOpen] = useState<MenuId>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [acc, setAcc] = useState<string | null>(PDF_TOOL_GROUPS[0].id);
  const root = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef<number | undefined>(undefined);
  const ids = { convert: useId(), all: useId(), mobile: useId() };

  useEffect(() => {
    if (!open && !mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(null);
        setMobileOpen(false);
      }
    };
    const onDown = (e: PointerEvent) => {
      if (root.current && e.target instanceof Node && !root.current.contains(e.target)) {
        setOpen(null);
        setMobileOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open, mobileOpen]);

  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);

  const hover = (id: MenuId) => {
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setOpen(id), id ? 90 : 160);
  };
  const close = () => {
    setOpen(null);
    setMobileOpen(false);
  };
  const href = (slug: string) => {
    const t = findPdfTool(slug);
    return toolLink(slug, Boolean(t?.live), signedIn, inApp, status.guestOn);
  };
  const isCur = (slug: string) => pathname.endsWith(`/${slug}`);
  const convertGroups = PDF_TOOL_GROUPS.filter((g) => g.id === "convert-to" || g.id === "convert-from");

  const toolItem = (slug: string) => {
    const t = findPdfTool(slug)!;
    if (status.isOff(slug)) return null; // BUG-1517: switched off by the admin
    return (
      <li key={slug}>
        <Link href={href(slug)} className={cx(s.mItem, isCur(slug) && s.mCur)} onClick={close} aria-current={isCur(slug) ? "page" : undefined}>
          <ToolIcon tool={t} size={26} />
          <span className={s.mName}>{t.title}</span>
          {!t.live && <em className={s.soon}>Soon</em>}
        </Link>
      </li>
    );
  };

  return (
    <div ref={root} className={cx(s.bar, inApp && s.inApp, className)}>
      <nav className={s.row} aria-label="PDF tools">
        <Link href={href("merge")} className={cx(s.top, isCur("merge") && s.topCur)}>Merge PDF</Link>
        <Link href={href("split")} className={cx(s.top, isCur("split") && s.topCur)}>Split PDF</Link>
        <div className={s.dd} onPointerEnter={(e) => e.pointerType === "mouse" && hover("convert")} onPointerLeave={(e) => e.pointerType === "mouse" && hover(null)}>
          <button type="button" className={cx(s.top, open === "convert" && s.topOn)} aria-expanded={open === "convert"} aria-controls={ids.convert} onClick={() => setOpen((v) => (v === "convert" ? null : "convert"))}>
            Convert PDF <ChevronDown size={14} aria-hidden="true" className={cx(s.chev, open === "convert" && s.chevUp)} />
          </button>
          <div id={ids.convert} className={cx(s.panel, s.panelSm, open === "convert" && s.panelOpen)} hidden={open !== "convert"}>
            {convertGroups.map((g) => (
              <div key={g.id} className={s.col}>
                <p className={s.colHead}>{g.title}</p>
                <ul role="list">{g.tools.map((t) => toolItem(t.slug))}</ul>
              </div>
            ))}
          </div>
        </div>
        <div className={cx(s.dd, s.ddAll)} onPointerEnter={(e) => e.pointerType === "mouse" && hover("all")} onPointerLeave={(e) => e.pointerType === "mouse" && hover(null)}>
          {/* BUG-1873: a real link to the all-tools grid; mouse hover still opens the panel below. */}
          <Link href="/user/pdf-tools" className={cx(s.top, open === "all" && s.topOn)} onClick={() => setOpen(null)}>
            All PDF Tools <ChevronDown size={14} aria-hidden="true" className={cx(s.chev, open === "all" && s.chevUp)} />
          </Link>
          <div id={ids.all} className={cx(s.panel, s.panelAll, open === "all" && s.panelOpen)} hidden={open !== "all"}>
            {PDF_TOOL_GROUPS.map((g) => (
              <div key={g.id} className={s.col}>
                <p className={s.colHead}>{g.title}</p>
                <ul role="list">{g.tools.map((t) => toolItem(t.slug))}</ul>
              </div>
            ))}
          </div>
        </div>
      </nav>

      {/* Phone / small tablet: one button, grouped accordion. */}
      <div className={s.mobile}>
        <Link href={href("merge")} className={s.top}>Merge</Link>
        <Link href={href("split")} className={s.top}>Split</Link>
        <button type="button" className={cx(s.top, s.allBtn, mobileOpen && s.topOn)} aria-expanded={mobileOpen} aria-controls={ids.mobile} onClick={() => setMobileOpen((v) => !v)}>
          <LayoutGrid size={15} aria-hidden="true" className={s.allIco} /> All PDF tools <ChevronDown size={14} aria-hidden="true" className={cx(s.chev, mobileOpen && s.chevUp)} />
        </button>
        <div id={ids.mobile} className={cx(s.sheet, mobileOpen && s.sheetOpen)} hidden={!mobileOpen}>
          {/* BUG-1873: touch / phone way to reach the all-tools grid (public /tools/pdf/* pages only). */}
          {!inApp && (
            <div className={s.accItem}>
              <Link href="/user/pdf-tools" className={cx(s.accHead, s.accAll)} onClick={() => setMobileOpen(false)}>
                <span>All PDF Tools →</span>
              </Link>
            </div>
          )}
          {PDF_TOOL_GROUPS.map((g) => {
            const on = acc === g.id;
            return (
              <div key={g.id} className={s.accItem}>
                <button
                  type="button"
                  className={s.accHead}
                  aria-expanded={on}
                  onClick={(e) => {
                    setAcc(on ? null : g.id);
                    const item = e.currentTarget.parentElement;
                    if (!on && item) window.requestAnimationFrame(() => item.scrollIntoView({ block: "nearest", behavior: "smooth" }));
                  }}
                >
                  <span>{g.title}</span>
                  <small>{g.tools.length}</small>
                  <ChevronDown size={16} aria-hidden="true" className={cx(s.chev, on && s.chevUp)} />
                </button>
                {on && <ul role="list" className={s.accList}>{g.tools.map((t) => toolItem(t.slug))}</ul>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
