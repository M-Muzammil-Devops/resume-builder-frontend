"use client";

import Link from "next/link";
import { popularPdfTools, remainingPdfGroups } from "./tools";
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

const POPULAR = popularPdfTools();
const GROUPS = remainingPdfGroups();

/**
 * PDF block for the phone/tablet burger menus: Popular tools first, then the rest by category.
 * No link to the retired /tools hub. CSP-safe (classes only).
 */
export function MobilePdfLinks({ onNavigate, pathname }: { onNavigate?: () => void; pathname?: string }) {
  return (
    <div className={s.block}>
      <div className={s.head}>
        <span>Popular</span>
        <em className={s.soon}>New</em>
      </div>
      <div className={s.grid}>
        {POPULAR.map((tool) => (
          <Link
            key={tool.slug}
            href={tool.href}
            className={`${s.link} ${s.pop}`}
            onClick={onNavigate}
            aria-current={pathname === tool.href ? "page" : undefined}
          >
            <span className={s.ico} aria-hidden="true">
              <PdfIcon name={tool.icon} size={13} />
            </span>
            <span className={s.text}>{tool.title}</span>
          </Link>
        ))}
      </div>
      {GROUPS.map((group) => (
        <div key={group.id} className={`${s.group} ${GROUP_CLASS[group.id] ?? ""}`}>
          <p className={s.groupTitle}>{group.title}</p>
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
                  <PdfIcon name={tool.icon} size={13} />
                </span>
                <span className={s.text}>{tool.title}</span>
              </Link>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
