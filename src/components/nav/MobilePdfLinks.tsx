"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PDF_TOOL_GROUPS } from "./tools";
import { PdfIcon } from "./PdfIcon";
import s from "./MobilePdfLinks.module.css";

const GROUP_CLASS: Record<string, string | undefined> = {
  organize: s.gOrganize,
  optimize: s.gOptimize,
  "convert-to": s.gConvertTo,
  "convert-from": s.gConvertFrom,
  edit: s.gEdit,
  security: s.gSecurity,
};

const PDF_GROUPS = PDF_TOOL_GROUPS.map((g) => ({
  id: g.id,
  title: g.title,
  className: GROUP_CLASS[g.id],
  tools: g.tools
    .filter((t) => t.live)
    .map((t) => ({ slug: t.slug, title: t.title, icon: t.icon, href: `/tools/pdf/${t.slug}` })),
})).filter((g) => g.tools.length > 0);

/**
 * PDF block for the phone/tablet burger menus (landing, tool pages, public pages):
 * every live PDF tool, grouped by category, matching the desktop Tools mega-menu.
 * CSP-safe (classes only).
 */
export function MobilePdfLinks({ onNavigate, pathname }: { onNavigate?: () => void; pathname?: string }) {
  return (
    <div className={s.block}>
      <div className={s.head}>
        <span>PDF tools</span>
        <em className={s.soon}>New</em>
      </div>
      {PDF_GROUPS.map((group) => (
        <div key={group.id} className={`${s.group} ${group.className ?? ""}`}>
          <Link href={`/tools#${group.id}`} className={s.groupTitle} onClick={onNavigate}>
            {group.title}
          </Link>
          <div className={s.grid}>
            {group.tools.map((tool) => (
              <Link
                key={tool.slug}
                href={tool.href}
                className={s.link}
                onClick={onNavigate}
                aria-current={pathname === tool.href ? "page" : undefined}
              >
                <span className={s.ico} aria-hidden="true">
                  <PdfIcon name={tool.icon} size={14} />
                </span>
                <span className={s.text}>{tool.title}</span>
              </Link>
            ))}
          </div>
        </div>
      ))}
      <div className={s.grid}>
        <Link
          href="/tools"
          className={`${s.link} ${s.all}`}
          onClick={onNavigate}
          aria-current={pathname === "/tools" ? "page" : undefined}
        >
          <span className={s.text}>All PDF tools</span>
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
