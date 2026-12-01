import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, AudioLines, Crown, Download, MonitorSmartphone, SlidersHorizontal, Upload } from "lucide-react";
import { SiteShell } from "@/components/site/SiteShell";
import { PdfNavBar } from "@/components/pdf/PdfNavBar";
import { PdfToolGrid } from "@/components/pdf/PdfToolGrid";
import { LiveToolCount } from "@/components/pdf/OpenToolLink";
import { PDF_TOOLS } from "@/components/nav/tools";
import p from "@/components/site/pages.module.css";
import t from "./tools.module.css";

export const metadata: Metadata = {
  title: "All PDF Tools — Merge, Split, Convert & Edit PDFs | ResumeBuilder",
  description:
    "Every PDF tool in one place: merge, split, remove and extract pages, organize, rotate, crop, add page numbers and watermarks, JPG to PDF and PDF to JPG. Plus AI background noise removal.",
  alternates: { canonical: "/tools" },
  // BUG-1635: social cards (image: ./opengraph-image.tsx)
  openGraph: {
    title: "All PDF Tools — Merge, Split, Convert & Edit PDFs",
    description: "Every PDF tool in one place — free with your ResumeBuilder account.",
    type: "website",
    url: "/tools",
    siteName: "ResumeBuilder",
  },
  twitter: { card: "summary_large_image", title: "All PDF Tools | ResumeBuilder", description: "Every PDF tool in one place — free with your ResumeBuilder account." },
};

const cx = (...names: Array<string | false | null | undefined>) => names.filter(Boolean).join(" ");

export default function ToolsPage() {
  const liveSlugs = PDF_TOOLS.filter((x) => x.live).map((x) => x.slug);
  return (
    <SiteShell>
      <section className={cx(p.hero, t.hero)} aria-labelledby="tools-title">
        <div className={p.wrap}>
          <span className={p.eyebrow}>✦ PDF tools</span>
          <h1 id="tools-title">
            Every tool you need to work with PDFs, <span className={p.grad}>in one place</span>
          </h1>
          <p className={p.lead}>
            Merge, split, organize, convert, edit and sign PDFs in a few clicks. <LiveToolCount slugs={liveSlugs} /> Most run right in your browser, so
            your files never leave your device.
          </p>
        </div>
      </section>

      <div className={p.wrap}>
        <div className={t.navWrap}>
          <PdfNavBar />
        </div>

        <section className={t.section} aria-label="All PDF tools">
          <PdfToolGrid />
        </section>

        <section className={t.section} aria-labelledby="how-title">
          <h2 id="how-title" className={t.h2}>How it works</h2>
          <ol className={t.steps} role="list">
            <li>
              <span className={t.stepIco} aria-hidden="true"><Upload size={20} /></span>
              <b>1. Upload</b>
              <small>Drop your files. Most tools work on your device; Office, repair and password tools use our server and delete files right away.</small>
            </li>
            <li>
              <span className={t.stepIco} aria-hidden="true"><SlidersHorizontal size={20} /></span>
              <b>2. Choose options</b>
              <small>Pages, order, position, size. You see a preview.</small>
            </li>
            <li>
              <span className={t.stepIco} aria-hidden="true"><Download size={20} /></span>
              <b>3. Download</b>
              <small>Get your new PDF (or a ZIP) in seconds.</small>
            </li>
          </ol>
          <div className={t.plans}>
            <div>
              <MonitorSmartphone size={18} aria-hidden="true" />
              <span><b>Free</b> with your account: every live tool, with fair limits on file size, files per task and tasks per hour.</span>
            </div>
            <div>
              <Crown size={18} aria-hidden="true" />
              <span><b>Pro</b> raises every limit: bigger files, up to 20 files per task and many more tasks per hour.</span>
            </div>
          </div>
        </section>

        <section className={t.section} aria-labelledby="audio-title">
          <h2 id="audio-title" className={t.h2}>Audio</h2>
          <Link href="/tools/audio-noise-remover" className={cx(p.panel, p.feature, t.audio)}>
            <span className={cx(p.ico, p.icoBlue, p.featureIco)} aria-hidden="true"><AudioLines size={28} /></span>
            <div>
              <h3>Remove Background Noise</h3>
              <p>Upload any audio or video file and get a clean, clear voice back in seconds. Files are deleted after 1 hour.</p>
            </div>
            <span className={p.cta}>Open tool <ArrowRight size={16} aria-hidden="true" /></span>
          </Link>
        </section>
      </div>
    </SiteShell>
  );
}
