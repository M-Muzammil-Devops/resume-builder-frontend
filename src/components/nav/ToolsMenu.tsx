"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type KeyboardEvent as ReactKeyboardEvent, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { popularPdfTools, remainingPdfGroups } from "./tools";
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

const POPULAR = popularPdfTools();
/** Taller groups first so the 3x2 card grid is even and short enough for 1280x720. */
const GROUP_ORDER = ["edit", "organize", "security", "convert-from", "convert-to", "optimize"];
const GROUPS = [...remainingPdfGroups()].sort((a, b) => GROUP_ORDER.indexOf(a.id) - GROUP_ORDER.indexOf(b.id));

/** Accessible "Tools" dropdown: button + centered mega-menu, Escape / outside click close, arrow keys move. */
export function ToolsMenu({ className, label = "Tools", href }: { className?: string; label?: string; href?: string }) {
  const pathname = usePathname();
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const linkRef = useRef<HTMLAnchorElement>(null);
  const hoverTimer = useRef<number | undefined>(undefined);
  const ddRef = useRef<HTMLDivElement>(null);
  const itemsRef = useRef<Array<HTMLAnchorElement | null>>([]);
  const onTool = Boolean(pathname?.startsWith("/tools/"));

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (rootRef.current && event.target instanceof Node && !rootRef.current.contains(event.target)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        (buttonRef.current ?? linkRef.current)?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Center on the Tools trigger's getBoundingClientRect (zoom-safe). Clamp only to the
  // viewport with 16px padding, and only when the panel would actually overflow.
  useLayoutEffect(() => {
    const dd = ddRef.current;
    const root = rootRef.current;
    // Homepage variant (href): the trigger is a link, and the panel is centered on the viewport.
    const button = buttonRef.current ?? linkRef.current;
    if (!open || !dd || !root || !button) return;

    const place = () => {
      const pad = 16;
      const cssLeft = (visualDelta: number, scale: number) => {
        const current = Number.parseFloat(dd.style.left || "0") || 0;
        dd.style.left = `${current + visualDelta / (scale || 1)}px`;
      };

      const scaleOf = (el: HTMLElement) => {
        const visual = el.getBoundingClientRect().width;
        const css = el.offsetWidth;
        return css ? visual / css : 1;
      };

      // Visible viewport in the same coordinate space as getBoundingClientRect (CSS zoom / browser zoom).
      const probe = document.createElement("div");
      probe.setAttribute("aria-hidden", "true");
      probe.style.cssText = "position:fixed;inset:0;visibility:hidden;pointer-events:none;";
      document.body.appendChild(probe);
      const view = probe.getBoundingClientRect();
      probe.remove();

      // 1) Center the panel on the trigger in getBoundingClientRect space.
      let scale = scaleOf(dd);
      let trigger = button.getBoundingClientRect();
      let rect = dd.getBoundingClientRect();
      const centerX = href ? view.left + view.width / 2 : trigger.left + trigger.width / 2;
      cssLeft(centerX - (rect.left + rect.width / 2), scale);

      // 2) Clamp only if it overflows the viewport, 16px pad.
      scale = scaleOf(dd);
      rect = dd.getBoundingClientRect();
      const minLeft = view.left + pad;
      const maxRight = view.right - pad;
      if (rect.left < minLeft) cssLeft(minLeft - rect.left, scale);
      else if (rect.right > maxRight) cssLeft(maxRight - rect.right, scale);

      // 3) Scroll internally on short viewports (BUG-1799).
      scale = scaleOf(dd);
      rect = dd.getBoundingClientRect();
      const maxH = Math.max(160, view.bottom - rect.top - pad);
      dd.style.maxHeight = `${maxH / (scale || 1)}px`;
    };

    place();
    window.addEventListener("resize", place);
    window.visualViewport?.addEventListener("resize", place);
    window.visualViewport?.addEventListener("scroll", place);
    return () => {
      window.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("scroll", place);
    };
  }, [open, href]);

  function focusItem(index: number) {
    const items = itemsRef.current.filter(Boolean) as HTMLAnchorElement[];
    if (!items.length) return;
    items[(index + items.length) % items.length].focus();
  }

  function onButtonKey(event: ReactKeyboardEvent<HTMLElement>) {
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

  const hover = (next: boolean) => {
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setOpen(next), next ? 90 : 160);
  };

  let itemIndex = 0;
  const setItem = (index: number) => (el: HTMLAnchorElement | null) => {
    itemsRef.current[index] = el;
  };

  return (
    <div
      ref={rootRef}
      className={cx(s.tools, className)}
      onPointerEnter={href ? (e) => e.pointerType === "mouse" && hover(true) : undefined}
      onPointerLeave={href ? (e) => e.pointerType === "mouse" && hover(false) : undefined}
    >
      {href ? (
        // Homepage (BUG-1875): the label is a real link to the all-tools grid; mouse hover opens the menu.
        <Link
          ref={linkRef}
          href={href}
          className={cx(s.btn, (open || onTool) && s.on)}
          aria-haspopup="menu"
          aria-controls={menuId}
          onClick={() => setOpen(false)}
          onKeyDown={onButtonKey}
        >
          {label} <ChevronDown size={14} aria-hidden="true" className={cx(s.chev, open && s.chevOpen)} />
        </Link>
      ) : (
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
          {label} <ChevronDown size={14} aria-hidden="true" className={cx(s.chev, open && s.chevOpen)} />
        </button>
      )}
      <div
        ref={ddRef}
        id={menuId}
        role="menu"
        aria-label="Tools"
        className={cx(s.dd, open && s.ddOpen)}
        hidden={!open}
        onKeyDown={onMenuKey}
      >
        <p className={s.sec}>
          Popular <span className={s.soon}>New</span>
        </p>
        <div className={s.popular}>
          {POPULAR.map((tool) => {
            const index = itemIndex++;
            return (
              <Link
                key={tool.slug}
                ref={setItem(index)}
                href={tool.href}
                role="menuitem"
                className={cx(s.tool, s.popTool, pathname === tool.href && s.cur)}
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
        <p className={s.sec}>More PDF tools</p>
        <div className={s.pdfMega}>
          {GROUPS.map((group) => (
            <div key={group.id} className={cx(s.card, GROUP_CLASS[group.id])} role="group" aria-label={group.title}>
              <p className={s.colHead}>{group.title}</p>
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
      </div>
    </div>
  );
}
