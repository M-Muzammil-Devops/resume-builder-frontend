"use client";

import Link from "next/link";
import { ArrowLeft, Bell, CheckCircle2 } from "lucide-react";
import { useState } from "react";
import { UserWorkspace } from "@/components/dashboard/UserDashboardShell";
import { PdfNavBar } from "@/components/pdf/PdfNavBar";
import { ToolIcon } from "@/components/pdf/ToolIcon";
import { PdfToolRunner } from "@/components/pdf/runner/PdfToolRunner";
import { findPdfTool } from "@/components/nav/tools";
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

/** /user/pdf-tools/<slug>: the tool itself (live) or its Coming soon card. */
export function PdfToolWorkspace({ slug }: { slug: string }) {
  const tool = findPdfTool(slug)!;
  return (
    <UserWorkspace active="pdf-tools">
      <div>
        <Link href="/user/pdf-tools" className={cx(s.btn, s.sm)}>
          <ArrowLeft size={14} aria-hidden="true" /> All PDF tools
        </Link>
      </div>
      <PdfNavBar inApp />
      {tool.live ? <PdfToolRunner slug={slug} /> : <Soon slug={slug} />}
    </UserWorkspace>
  );
}
