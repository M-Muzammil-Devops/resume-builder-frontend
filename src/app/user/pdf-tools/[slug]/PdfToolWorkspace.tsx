"use client";

import Link from "next/link";
import { ArrowLeft, Bell, CheckCircle2 } from "lucide-react";
import { useEffect, useState } from "react";
import { UserWorkspace } from "@/components/dashboard/UserDashboardShell";
import { PdfNavBar } from "@/components/pdf/PdfNavBar";
import { ToolIcon } from "@/components/pdf/ToolIcon";
import { PdfToolRunner } from "@/components/pdf/runner/PdfToolRunner";
import { findPdfTool } from "@/components/nav/tools";
import { TOOL_OFF_MESSAGE, refreshToolStatus, useToolStatus } from "@/components/pdf/toolStatus";
import { cx } from "@/components/dashboard/format";
import s from "@/components/dashboard/Dashboard.module.css";
import w from "@/components/dashboard/Workspace.module.css";

function Soon({ slug }: { slug: string }) {
  const tool = findPdfTool(slug)!;
  const [notified, setNotified] = useState(false);
  return (
    <section className={cx(w.panel, w.soon)} aria-labelledby="pdf-tool-title">
      <ToolIcon tool={tool} size={72} />
      <span className={cx(s.pill, s.a)}>Coming soon</span>
      <h2 id="pdf-tool-title">{tool.title}</h2>
      <p>{tool.blurb} We&apos;re building it now — it will open right here in your dashboard.</p>
      <button type="button" className={cx(s.btn, s.primary)} disabled={notified} onClick={() => setNotified(true)}>
        {notified ? <CheckCircle2 size={16} aria-hidden="true" /> : <Bell size={16} aria-hidden="true" />}
        {notified ? "You're on the list" : "Notify me"}
      </button>
    </section>
  );
}

/** BUG-1517: the admin switched this tool off (the server refuses it too). */
function Off({ slug }: { slug: string }) {
  const tool = findPdfTool(slug)!;
  return (
    <section className={cx(w.panel, w.soon)} aria-labelledby="pdf-tool-title" data-testid="tool-off">
      <ToolIcon tool={tool} size={72} />
      <span className={cx(s.pill, s.a)}>Switched off</span>
      <h2 id="pdf-tool-title">{tool.title}</h2>
      <p role="status">{TOOL_OFF_MESSAGE(tool.title)}</p>
      <Link href="/user/pdf-tools" className={cx(s.btn, s.primary)}>
        All PDF tools
      </Link>
    </section>
  );
}

/** /user/pdf-tools/<slug>: the tool itself (live), its Coming soon card, or the switched-off note. */
export function PdfToolWorkspace({ slug }: { slug: string }) {
  const tool = findPdfTool(slug)!;
  const status = useToolStatus();
  useEffect(() => {
    void refreshToolStatus(true);
  }, [slug]);
  return (
    <UserWorkspace active="pdf-tools">
      <div>
        <Link href="/user/pdf-tools" className={cx(s.btn, s.sm)}>
          <ArrowLeft size={14} aria-hidden="true" /> All PDF tools
        </Link>
      </div>
      <PdfNavBar inApp />
      {!tool.live ? <Soon slug={slug} /> : status.isOff(slug) ? <Off slug={slug} /> : <PdfToolRunner slug={slug} />}
    </UserWorkspace>
  );
}
