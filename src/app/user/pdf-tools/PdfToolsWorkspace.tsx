"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { FileType2 } from "lucide-react";
import { UserWorkspace, WorkspaceHeader } from "@/components/dashboard/UserDashboardShell";
import { PdfNavBar } from "@/components/pdf/PdfNavBar";
import { PdfToolGrid } from "@/components/pdf/PdfToolGrid";
import { PdfHistory } from "@/components/pdf/PdfHistory";
import { findPdfTool, pdfToolHref } from "@/components/nav/tools";

/** /user/pdf-tools: all PDF tools grouped (iLovePDF style). Old #slug links open /user/pdf-tools/<slug>. */
export function PdfToolsWorkspace() {
  const router = useRouter();
  useEffect(() => {
    const h = window.location.hash.replace(/^#/, "");
    if (h && findPdfTool(h)) router.replace(pdfToolHref(h));
  }, [router]);
  return (
    <UserWorkspace active="pdf-tools">
      <WorkspaceHeader
        icon={<FileType2 size={22} />}
        title="PDF Tools"
        sub="Merge, split, organize, convert and edit PDFs. Most tools run in your browser, so your files never leave your device."
      />
      <PdfNavBar inApp />
      <PdfToolGrid inApp headingLevel={3} />
      <PdfHistory />
    </UserWorkspace>
  );
}
