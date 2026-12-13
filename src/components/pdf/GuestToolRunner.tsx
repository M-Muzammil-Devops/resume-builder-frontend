"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { RunnerModeContext } from "./runner/mode";
import { useSignedIn } from "./links";
import { runsOnServer } from "@/components/nav/tools";
import { useToolStatus } from "./toolStatus";
import g from "./GuestToolRunner.module.css";

// The runner (pdf-lib / pdf.js tools) is loaded only when a visitor opens the tool, never with the SEO page itself.
const PdfToolRunner = dynamic(() => import("./runner/PdfToolRunner").then((m) => m.PdfToolRunner), {
  ssr: false,
  loading: () => <p className={g.loading} role="status">Loading the tool…</p>,
});

/**
 * Signed-out use of a PDF tool on its public page (/tools/pdf/<slug>#use). Rendered only while guest mode is on
 * (the server says so in GET /pdf-tools/status) and the visitor is signed out. Signed-in users keep the dashboard tool.
 */
export function GuestToolRunner({ slug, title }: { slug: string; title: string }) {
  const signedIn = useSignedIn();
  const status = useToolStatus();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLElement>(null);

  useEffect(() => {
    const sync = () => setOpen(window.location.hash === "#use");
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  const show = open && signedIn === false && status.guestOn && !status.isOff(slug);
  useEffect(() => {
    if (show) box.current?.scrollIntoView({ block: "start" });
  }, [show]);
  if (!show) return null;

  const server = runsOnServer(slug);
  return (
    <section id="use" ref={box} className={g.wrap} aria-label={`${title}, free without an account`} data-testid="guest-runner">
      <RunnerModeContext.Provider value="guest">
        <PdfToolRunner slug={slug} />
      </RunnerModeContext.Provider>
      <p className={g.note}>
        <ShieldCheck size={16} aria-hidden="true" />{" "}
        {server
          ? "Your file is sent over HTTPS, processed right away and deleted as soon as the result is ready. We never keep it."
          : "This tool runs in your browser. Your file never leaves your device."}{" "}
        <Link href="/register?next=/user/pdf-tools">Free account</Link> for bigger files and more tasks.
      </p>
    </section>
  );
}
