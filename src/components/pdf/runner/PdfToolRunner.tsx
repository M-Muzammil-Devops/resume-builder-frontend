"use client";

import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import { Loader2 } from "lucide-react";
import s from "./Runner.module.css";

const Loading = () => (
  <div className={s.working} role="status">
    <Loader2 size={26} className={s.spin} aria-hidden="true" />
    <b>Loading tool…</b>
  </div>
);

/** One lazy chunk per tool: a tool page downloads only its own code (+ pdf.js / pdf-lib on use). */
const TOOLS: Record<string, ComponentType> = {
  merge: dynamic(() => import("./tools/Merge"), { ssr: false, loading: Loading }),
  split: dynamic(() => import("./tools/Split"), { ssr: false, loading: Loading }),
  "remove-pages": dynamic(() => import("./tools/RemovePages"), { ssr: false, loading: Loading }),
  "extract-pages": dynamic(() => import("./tools/ExtractPages"), { ssr: false, loading: Loading }),
  organize: dynamic(() => import("./tools/Organize"), { ssr: false, loading: Loading }),
  rotate: dynamic(() => import("./tools/Rotate"), { ssr: false, loading: Loading }),
  "page-numbers": dynamic(() => import("./tools/PageNumbers"), { ssr: false, loading: Loading }),
  watermark: dynamic(() => import("./tools/Watermark"), { ssr: false, loading: Loading }),
  crop: dynamic(() => import("./tools/Crop"), { ssr: false, loading: Loading }),
  "jpg-to-pdf": dynamic(() => import("./tools/JpgToPdf"), { ssr: false, loading: Loading }),
  "pdf-to-jpg": dynamic(() => import("./tools/PdfToJpg"), { ssr: false, loading: Loading }),
};

export function hasRunner(slug: string) {
  return slug in TOOLS;
}

export function PdfToolRunner({ slug }: { slug: string }) {
  const Tool = TOOLS[slug];
  return Tool ? <Tool /> : null;
}
