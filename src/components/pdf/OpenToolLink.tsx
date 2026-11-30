"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { toolLink, useSignedIn } from "./links";

/** "Open <tool>" on the public tool page: dashboard when signed in, login first otherwise. */
export function OpenToolLink({ slug, title, className }: { slug: string; title: string; className?: string }) {
  const signedIn = useSignedIn();
  return (
    <Link href={toolLink(slug, true, signedIn)} className={className} data-testid="open-tool">
      {signedIn === false ? `Log in to use ${title}` : `Open ${title}`} <ArrowRight size={16} aria-hidden="true" />
    </Link>
  );
}

/** Card link to another tool (same rule as the grid). */
export function ToolCardLink({ slug, live, className, children }: { slug: string; live: boolean; className?: string; children: React.ReactNode }) {
  const signedIn = useSignedIn();
  return (
    <Link href={toolLink(slug, live, signedIn)} className={className}>
      {children}
    </Link>
  );
}
