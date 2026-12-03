"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type KeyboardEvent as ReactKeyboardEvent, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, AudioLines, ChevronDown } from "lucide-react";
import { PDF_TOOL_GROUPS, TOOL_LINKS } from "./tools";
import { PdfIcon } from "./PdfIcon";
import s from "./ToolsMenu.module.css";

const cx = (...names: Array<string | false | null | undefined>) => names.filter(Boolean).join(" ");

const GROUP_CLASS: Record<string, string | undefined> = {
  organize: s.gOrganize,
  optimize: s.gOptimize,
  "convert-to": s.gConvertTo,
  "convert-from": s.gConvertFrom,
  edit: s.gEdit,
  security: s.gSecurity,
};

/** Live PDF tools only, linked to public /tools/pdf/<slug> pages that actually exist. */
const PDF_GROUPS = PDF_TOOL_GROUPS.map((g) => ({
  id: g.id,
  title: g.title,
  className: GROUP_CLASS[g.id],
  tools: g.tools
    .filter((t) => t.live)
    .map((t) => ({ slug: t.slug, title: t.title, icon: t.icon, href: `/tools/pdf/${t.slug}` })),
})).filter((g) => g.tools.length > 0);

/** Accessible "Tools" dropdown: button + mega-menu, Escape / outside click close, arrow keys move. */
export function ToolsMenu({ className }: { className?: string }) {
  const pathname = usePathname();
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const ddRef = useRef<HTMLDivElement>(null);
  const itemsRef = useRef<Array<HTMLAnchorElement | null>>([]);
  const onTool = pathname === "/tools" || pathname?.startsWith("/tools/");
  const audioTools = TOOL_LINKS.filter((tool) => tool.tone !== "c");

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (rootRef.current && event.target instanceof Node && !rootRef.current.contains(event.target)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Keep the wide mega-menu inside the viewport (the header root clips overflow-x).
  useLayoutEffect(() => {
    const dd = ddRef.current;
    const root = rootRef.current;
    if (!open || !dd || !root) return;
    dd.style.left = "0px";
    const pad = 12;
    const overflowRight = dd.getBoundingClientRect().right - (window.innerWidth - pad);
    if (overflowRight > 0) dd.style.left = `${-overflowRight}px`;
    if (dd.getBoundingClientRect().left < pad) {
      dd.style.left = `${pad - root.getBoundingClientRect().left}px`;
    }
  }, [open]);

  function focusItem(index: number) {
    const items = itemsRef.current.filter(Boolean) as HTMLAnchorElement[];
    if (!items.length) return;
    items[(index + items.length) % items.length].focus();
  }

  function onButtonKey(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      const last = event.key === "ArrowUp";
      requestAnimationFrame(() => focusItem(last ? -1 : 0));
    }
  }

  function onMenuKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    const items = itemsRef.current.filter(Boolean) as HTMLAnchorElement[];
    const index = items.indexOf(document.activeElement as HTMLAnchorElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusItem(index + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusItem(index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusItem(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusItem(-1);
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  }

  let itemIndex = 0;
  const setItem = (index: number) => (el: HTMLAnchorElement | null) => {
    itemsRef.current[index] = el;
  };

  return (
    <div ref={rootRef} className={cx(s.tools, className)}>
      <button
        ref={buttonRef}
        type="button"
        className={cx(s.btn, (open || onTool) && s.on)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onButtonKey}
      >
        Tools <ChevronDown size={14} aria-hidden="true" className={cx(s.chev, open && s.chevOpen)} />
      </button>
      <div
        ref={ddRef}
        id={menuId}
        role="menu"
        aria-label="Tools"
        className={cx(s.dd, open && s.ddOpen)}
        hidden={!open}
        onKeyDown={onMenuKey}
      >
        <p className={s.sec}>Audio</p>
        {audioTools.map((tool) => {
          const index = itemIndex++;
          return (
            <Link
              key={tool.href}
              ref={setItem(index)}
              href={tool.href}
              role="menuitem"
              className={cx(s.item, pathname === tool.href && s.cur)}
              aria-current={pathname === tool.href ? "page" : undefined}
              onClick={() => setOpen(false)}
            >
              <span className={cx(s.ico, s.icA)} aria-hidden="true">
                <AudioLines size={18} />
              </span>
              <span>
                <b>
                  {tool.title} {tool.badge && <em>{tool.badge}</em>}
                </b>
                <small>{tool.blurb}</small>
              </span>
            </Link>
          );
        })}
        <p className={s.sec}>
          PDF tools <span className={s.soon}>New</span>
        </p>
        <div className={s.pdfMega}>
          {PDF_GROUPS.map((group) => (
            <div key={group.id} className={cx(s.col, group.className)} role="group" aria-label={group.title}>
              <Link href={`/tools#${group.id}`} className={s.colHead} onClick={() => setOpen(false)}>
                {group.title}
              </Link>
              {group.tools.map((tool) => {
                const index = itemIndex++;
                return (
                  <Link
                    key={tool.slug}
                    ref={setItem(index)}
                    href={tool.href}
                    role="menuitem"
                    className={cx(s.tool, pathname === tool.href && s.cur)}
                    aria-current={pathname === tool.href ? "page" : undefined}
                    onClick={() => setOpen(false)}
                  >
                    <span className={s.toolIco} aria-hidden="true">
                      <PdfIcon name={tool.icon} size={14} />
                    </span>
                    <span className={s.toolTitle}>{tool.title}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </div>
        <Link
          ref={setItem(itemIndex)}
          href="/tools"
          role="menuitem"
          className={cx(s.all, pathname === "/tools" && s.cur)}
          onClick={() => setOpen(false)}
        >
          All PDF tools <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
