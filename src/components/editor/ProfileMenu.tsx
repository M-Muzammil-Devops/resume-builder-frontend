"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { assistDisabled, setAssistDisabled, subscribeAssist } from "@/lib/writingAssist";
import Link from "next/link";
import { Compass, Globe, LayoutDashboard, LogOut, Mail, MoreVertical, PenLine, Settings, User } from "lucide-react";
import { useEscapeClose } from "@/hooks/useEscapeClose";
import clsx from "clsx";
import { aiInfoLabel, refreshAiAccess, useAiInfo } from "@/lib/aiAccess";
import { apiFetch, logoutSession } from "@/lib/api";

// Same links and icons as the dashboard account menu ("Account" was a second link to Settings, so it is gone).
const ITEMS = [
  { label: "Dashboard", href: "/user/dashboard", Icon: LayoutDashboard },
  { label: "Settings", href: "/user/settings", Icon: Settings },
  { label: "Contact us", href: "/contact", Icon: Mail },
] as const;

/** One row style for every item. `rb-account-item` resets the global unlayered `a { color: inherit }`, which made the
 * link rows take the navy header's white text (the 3 blank rows). */
const ROW =
  "rb-account-item flex w-full items-center gap-2.5 border-b border-[#f0f1f3] px-4 py-2.5 text-left text-[13px] font-medium text-[#3a414a] no-underline transition hover:bg-[#f5f6f8] focus-visible:bg-[#eef0ff] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#6366f1]";
const ICON = "shrink-0 text-[#6b7480]";

export function ProfileMenu({ beforeAccount }: { beforeAccount?: ReactNode } = {}) {
  const [open, setOpen] = useState(false);
  const [upgrade, setUpgrade] = useState(false);
  const aiInfo = useAiInfo();
  const aiLabel = aiInfoLabel(aiInfo);
  // BUG-1948: Pro (and admin) accounts already have everything the Upgrade dialog offers.
  const paidPlan = aiInfo.tier === "pro" || aiInfo.tier === "admin";
  const assistOff = useSyncExternalStore(subscribeAssist, assistDisabled, () => false);
  const [name, setName] = useState("Account");
  const initials = name && name !== "Account" ? name.replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") : "";
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    apiFetch<{ user: { name: string | null; email: string } | null }>("/auth/me")
      .then((res) => setName(res.user?.name || res.user?.email || "Account"))
      .catch(() => setName("Account"));
  }, []);

  useEffect(() => {
    const openIt = () => {
      refreshAiAccess();
      setUpgrade(true);
    };
    window.addEventListener("rb-open-upgrade", openIt);
    return () => window.removeEventListener("rb-open-upgrade", openIt);
  }, []);

  const upgradeBox = useRef<HTMLDivElement>(null);
  const menuBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!upgrade) return;
    const prev = document.activeElement as HTMLElement | null;
    upgradeBox.current?.querySelector<HTMLElement>("[data-primary]")?.focus();
    const onKey = (event: KeyboardEvent) => {
      // keep Tab inside the dialog (it is modal)
      if (event.key === "Tab") {
        const els = upgradeBox.current?.querySelectorAll<HTMLElement>("button, a[href]");
        if (!els?.length) return;
        const first = els[0];
        const last = els[els.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [upgrade]);

  useEscapeClose(() => setUpgrade(false), upgrade);
  // Esc closes only the menu (not the editor's own Esc) and gives focus back to the avatar.
  useEscapeClose(() => {
    setOpen(false);
    menuBtn.current?.focus();
  }, open && !upgrade);

  // Menu keyboard: focus the first item on open, Arrow Up/Down, Home/End move between items.
  const menuRef = useRef<HTMLDivElement>(null);
  const openedByKey = useRef(false);
  useEffect(() => {
    if (!open) return;
    const items = () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? []).filter((el) => el.offsetParent !== null);
    if (openedByKey.current) items()[0]?.focus();
    openedByKey.current = false;
    const onKey = (event: KeyboardEvent) => {
      const list = items();
      if (!list.length || !menuRef.current?.contains(document.activeElement) && !["ArrowDown", "ArrowUp"].includes(event.key)) return;
      const i = list.indexOf(document.activeElement as HTMLElement);
      let next = -1;
      if (event.key === "ArrowDown") next = i < 0 ? 0 : (i + 1) % list.length;
      else if (event.key === "ArrowUp") next = i < 0 ? list.length - 1 : (i - 1 + list.length) % list.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = list.length - 1;
      else if (event.key === "Tab") setOpen(false);
      if (next >= 0) {
        event.preventDefault();
        list[next].focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  return (
    <div className="relative flex items-center gap-2 max-[480px]:gap-1" ref={ref}>
      <button
        type="button"
        onClick={() => {
          setOpen(false);
          setUpgrade(true);
        }}
        // Hidden with visibility (not removed) for paid plans, so the header keeps its width and nothing shifts
        // when the plan arrives after the first paint.
        aria-hidden={paidPlan || undefined}
        tabIndex={paidPlan ? -1 : undefined}
        disabled={paidPlan}
        className={clsx(
          "editor-upgrade-btn rounded-[9px] border-[1.5px] border-[#fbbf24] px-3 py-1.5 text-[12.5px] font-extrabold text-[#fde68a] transition hover:bg-[#fbbf24]/15",
          paidPlan && "invisible",
        )}
      >
        <span aria-hidden="true">★ </span>Upgrade
      </button>
      {beforeAccount}
      <button
        type="button"
        ref={menuBtn}
        aria-label={initials ? `${initials} – Account menu` : "Account menu"}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " " || event.key === "ArrowDown") {
            openedByKey.current = true;
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setOpen(true);
            }
          }
        }}
        className={clsx(
          "inline-flex h-[34px] w-[34px] items-center justify-center rounded-full bg-[#4f46e5] text-[13px] font-extrabold text-white transition hover:bg-[#4338ca]",
          open && "ring-2 ring-white/60"
        )}
      >
        <span className="editor-menu-avatar inline-flex">{initials ? <span aria-hidden="true">{initials}</span> : <User size={16} aria-hidden="true" />}</span>
        <MoreVertical size={17} aria-hidden="true" className="editor-menu-dots hidden" />
      </button>

      {open && (
        <div ref={menuRef} role="menu" aria-label="Account" data-testid="account-menu" className="rb-pop rb-account-menu absolute right-0 top-full z-50 mt-2 w-60 overflow-hidden rounded-xl border border-[#e4e7ec] bg-white text-[#3a414a] shadow-xl">
          <p className="truncate border-b border-[#f0f1f3] px-4 py-2.5 text-[12px] font-semibold text-[#5a6470]" title={name}>{name}</p>
          {ITEMS.map(({ label, href, Icon }) => (
            <Link key={label} role="menuitem" href={href} onClick={() => setOpen(false)} className={ROW}>
              <Icon size={16} aria-hidden="true" className={ICON} />
              {label}
            </Link>
          ))}
          <button
            type="button"
            role="menuitem"
            data-testid="menu-replay-tour"
            onClick={() => {
              setOpen(false);
              window.dispatchEvent(new Event("rb-start-tour"));
            }}
            className={ROW}
          >
            <Compass size={16} aria-hidden="true" className={ICON} />
            Take the tour
          </button>
          {!paidPlan && (
          <button
            type="button"
            role="menuitem"
            data-testid="menu-upgrade"
            onClick={() => {
              setOpen(false);
              setUpgrade(true);
            }}
            className={clsx(ROW, "editor-menu-upgrade hidden font-semibold !text-[#92400e] hover:!bg-[#fffbeb] max-[720px]:flex")}
          >
            <span aria-hidden="true" className="w-4 text-center">★</span>
            Upgrade
          </button>
          )}
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={!assistOff}
            data-testid="menu-writing-assist"
            onClick={() => setAssistDisabled(!assistOff)}
            className={ROW}
          >
            <PenLine size={16} aria-hidden="true" className={ICON} />
            <span className="flex-1">Writing tips &amp; rewrite</span>
            <span aria-hidden="true" className={clsx("relative h-[18px] w-[32px] shrink-0 rounded-full transition", assistOff ? "bg-[#cfd4db]" : "bg-[#2f7a53]")}>
              <span className={clsx("absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow transition", assistOff ? "left-[2px]" : "left-[16px]")} />
            </span>
          </button>
          <div role="presentation" className="flex w-full items-center gap-2.5 border-b border-[#f0f1f3] px-4 py-2.5 text-left text-[13px] text-[#626b76]">
            <Globe size={16} aria-hidden="true" className={ICON} />
            <span>Language · English</span>
          </div>
          <button
            type="button"
            role="menuitem"
            data-testid="menu-logout"
            onClick={() => {
              setOpen(false);
              void logoutSession().finally(() => window.location.assign("/login"));
            }}
            className={clsx(ROW, "border-b-0 !text-[#b42318] hover:!bg-[#fef3f2]")}
          >
            <LogOut size={16} aria-hidden="true" className="shrink-0" />
            Log out
          </button>
        </div>
      )}
      {upgrade && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4" role="presentation" onClick={() => setUpgrade(false)} onKeyDown={(event) => { if (event.key === "Escape") setUpgrade(false); }}>
          <div ref={upgradeBox} role="dialog" aria-modal="true" aria-labelledby="upgrade-title" aria-describedby="upgrade-desc" data-testid="upgrade-dialog" className="w-full max-w-md whitespace-normal rounded-2xl bg-white p-6 text-slate-800 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h2 id="upgrade-title" className="text-lg font-bold">Upgrade CVotter</h2>
            <p id="upgrade-desc" className="mt-2 text-sm text-slate-600">Pro adds AI tools (job tailoring, rewrites and suggestions), custom domains, and unlimited resumes. Online checkout is not open yet. To ask about Pro, contact us. Your Free plan keeps working as it is.</p>
            {aiLabel && <p data-testid="upgrade-ai-allowance" className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700">{aiLabel}</p>}
            <ul className="mt-4 space-y-2 text-sm">
              <li>Free — PDF export with monthly plan limits, DOCX export, share expiry, ATS checker, rule-based tips (no AI)</li>
              <li>Pro — AI tools (30 runs a day), unlimited resumes</li>
            </ul>
            <Link href="/contact" data-primary className="auth-submit mt-5 block text-center" onClick={() => setUpgrade(false)}>
              Contact us about Pro
            </Link>
            <button type="button" className="mt-2 w-full rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100" onClick={() => setUpgrade(false)}>
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
