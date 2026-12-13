"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { toolLink, useSignedIn } from "./links";
import { TOOL_OFF_MESSAGE, useToolStatus } from "./toolStatus";
import p from "@/components/site/pages.module.css";

/** "Open <tool>" on the public tool page: dashboard when signed in, login first otherwise. */
export function OpenToolLink({ slug, title, className }: { slug: string; title: string; className?: string }) {
  const signedIn = useSignedIn();
  const status = useToolStatus();
  // BUG-1517: switched off by the admin -> a message instead of the button
  if (status.isOff(slug))
    return (
      <p className={p.offNote} role="status" data-testid="tool-off">
        {TOOL_OFF_MESSAGE(title)}
      </p>
    );
  // Signed out + guest mode: a plain in-page anchor (a real hashchange) that opens the tool right here.
  if (signedIn === false && status.guestOn)
    return (
      <a href="#use" className={className} data-testid="open-tool">
        Use {title} free, no sign-up <ArrowRight size={16} aria-hidden="true" />
      </a>
    );
  return (
    <Link href={toolLink(slug, true, signedIn, false, status.guestOn)} className={className} data-testid="open-tool">
      {signedIn === false ? `Log in to use ${title}` : `Open ${title}`} <ArrowRight size={16} aria-hidden="true" />
    </Link>
  );
}

/** Card link to another tool (same rule as the grid); not shown when the tool is switched off. */
export function ToolCardLink({ slug, live, className, children }: { slug: string; live: boolean; className?: string; children: React.ReactNode }) {
  const signedIn = useSignedIn();
  const status = useToolStatus();
  if (status.isOff(slug)) return null;
  return (
    <Link href={toolLink(slug, live, signedIn, false, status.guestOn)} className={className}>
      {children}
    </Link>
  );
}

/** Status badge on the public tool page: "Switched off" when the admin turned the tool off. */
export function ToolStateBadge({ slug, className, offClassName, children }: { slug: string; className: string; offClassName: string; children: React.ReactNode }) {
  const status = useToolStatus();
  return status.isOff(slug) ? <span className={offClassName}>Switched off</span> : <span className={className}>{children}</span>;
}

/** BUG-1771: the /tools hero count leaves out tools the admin switched off. */
export function LiveToolCount({ slugs }: { slugs: string[] }) {
  const status = useToolStatus();
  const on = slugs.filter((x) => !status.isOff(x)).length;
  // BUG-1781: the server render cannot know which tools are off, so it (and the first client render) says
  // only how many tools there are; the live count appears once the status has been fetched.
  if (!status.ready) return <>{`${slugs.length} PDF tools.`}</>;
  return <>{on === slugs.length ? `All ${on} tools are live.` : `${on} of ${slugs.length} tools are live right now.`}</>;
}
