"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { assistDisabled, setAssistDisabled, subscribeAssist } from "@/lib/writingAssist";
import Link from "next/link";
import { ChevronDown, Globe, User } from "lucide-react";
import clsx from "clsx";
import { aiInfoLabel, refreshAiAccess, useAiInfo } from "@/lib/aiAccess";
import { apiFetch, logoutSession } from "@/lib/api";

const ITEMS = [
  { label: "Settings", href: "/user/settings" },
  { label: "Account", href: "/user/settings" },
  { label: "Contact Us", href: "/contact" },
] as const;

export function ProfileMenu() {
  const [open, setOpen] = useState(false);
  const [upgrade, setUpgrade] = useState(false);
  const aiLabel = aiInfoLabel(useAiInfo());
  const assistOff = useSyncExternalStore(subscribeAssist, assistDisabled, () => false);
  const [name, setName] = useState("Account");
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
    const onEsc = (event: KeyboardEvent) => {
      if (event.key === "Escape") setUpgrade(false);
    };
    document.addEventListener("keydown", onKey);
    window.addEventListener("keydown", onEsc, true);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("keydown", onEsc, true);
      prev?.focus?.();
    };
  }, [upgrade]);

  useEffect(() => {
    if (!open) return;
    // The editor shell closes overlays on Escape in the capture phase and stops it, so listen there too.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        menuBtn.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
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
        className="rounded-lg bg-[#2f6f4b] px-3 py-1.5 text-xs max-[480px]:px-2 font-semibold text-white shadow-sm transition hover:bg-[#255a3c] hover:shadow"
      >
        Upgrade
      </button>
      <button
        type="button"
        ref={menuBtn}
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={clsx(
          "inline-flex items-center gap-1 rounded-full border border-[#e4e7ec] bg-white px-2 py-1 text-[#5a6470] shadow-sm transition hover:bg-[#f5f6f8]",
          open && "ring-2 ring-[var(--rb-teal)]/30"
        )}
      >
        <User size={16} />
        <ChevronDown size={14} />
      </button>

      {open && (
        <div role="menu" aria-label="Account" className="rb-pop absolute right-0 top-full z-50 mt-2 w-52 overflow-hidden rounded-xl border border-[#e4e7ec] bg-white shadow-xl">
          <p className="truncate border-b border-[#f0f1f3] px-4 py-2.5 text-[12px] font-semibold text-[#5a6470]">{name}</p>
          {ITEMS.map((item) => (
            <Link
              key={item.label}
              role="menuitem"
              href={item.href}
              onClick={() => setOpen(false)}
              className="block border-b border-[#f0f1f3] px-4 py-2.5 text-[13px] text-[#3a414a] transition hover:bg-[#f5f6f8]"
            >
              {item.label}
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
            className="block w-full border-b border-[#f0f1f3] px-4 py-2.5 text-left text-[13px] text-[#3a414a] transition hover:bg-[#f5f6f8]"
          >
            Take the tour
          </button>
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={!assistOff}
            data-testid="menu-writing-assist"
            onClick={() => setAssistDisabled(!assistOff)}
            className="flex w-full items-center justify-between gap-2 border-b border-[#f0f1f3] px-4 py-2.5 text-left text-[13px] text-[#3a414a] transition hover:bg-[#f5f6f8]"
          >
            <span>Writing tips &amp; rewrite</span>
            <span aria-hidden="true" className={clsx("relative h-[18px] w-[32px] shrink-0 rounded-full transition", assistOff ? "bg-[#cfd4db]" : "bg-[#2f7a53]")}>
              <span className={clsx("absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow transition", assistOff ? "left-[2px]" : "left-[16px]")} />
            </span>
          </button>
          <div role="presentation" className="flex w-full items-center justify-between border-b border-[#f0f1f3] px-4 py-2.5 text-left text-[13px] text-[#626b76]">
            <span>Language · English</span>
            <Globe size={14} aria-hidden="true" />
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              void logoutSession().finally(() => window.location.assign("/login"));
            }}
            className="block w-full px-4 py-2.5 text-left text-[13px] text-[#3a414a] hover:bg-[#f5f6f8]"
          >
            Log Out
          </button>
        </div>
      )}
      {upgrade && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4" role="presentation" onClick={() => setUpgrade(false)} onKeyDown={(event) => { if (event.key === "Escape") setUpgrade(false); }}>
          <div ref={upgradeBox} role="dialog" aria-modal="true" aria-labelledby="upgrade-title" aria-describedby="upgrade-desc" data-testid="upgrade-dialog" className="w-full max-w-md whitespace-normal rounded-2xl bg-white p-6 text-slate-800 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h2 id="upgrade-title" className="text-lg font-bold">Upgrade CVotter</h2>
            <p id="upgrade-desc" className="mt-2 text-sm text-slate-600">Pro adds AI tools (job tailoring, rewrites and suggestions), DOCX export, custom domains, and unlimited resumes. Online checkout is not open yet. To ask about Pro, contact us. Your Free plan keeps working as it is.</p>
            {aiLabel && <p data-testid="upgrade-ai-allowance" className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700">{aiLabel}</p>}
            <ul className="mt-4 space-y-2 text-sm">
              <li>Free — PDF export with monthly plan limits, ATS checker, rule-based tips (no AI)</li>
              <li>Pro — AI tools (30 runs a day), unlimited resumes, DOCX, share expiry</li>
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
