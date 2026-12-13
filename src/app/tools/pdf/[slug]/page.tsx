import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteShell } from "@/components/site/SiteShell";
import { PdfNavBar } from "@/components/pdf/PdfNavBar";
import { ToolIcon } from "@/components/pdf/ToolIcon";
import { OpenToolLink, ToolCardLink, ToolStateBadge } from "@/components/pdf/OpenToolLink";
import { PDF_TOOLS, findPdfTool, runsOnServer } from "@/components/nav/tools";
import { NotifyButton } from "@/components/site/NotifyButton";
import { GuestToolRunner } from "@/components/pdf/GuestToolRunner";
import { JsonLd } from "@/components/seo/JsonLd";
import { breadcrumbLd } from "@/lib/seo";
import { publicSiteUrl } from "@/lib/siteUrl";
import p from "@/components/site/pages.module.css";
import t from "../../tools.module.css";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

/**
 * "Free, no sign-up needed" is only said when this build has the Turnstile site key AND NEXT_PUBLIC_PDF_GUEST_COPY=1 (set at
 * go-live together with PDF_GUEST_ENABLED on the server). Until then the old copy stays, so the site never says something untrue.
 */
const GUEST = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) && Boolean(process.env.NEXT_PUBLIC_PDF_GUEST_COPY);
const FREE_COPY = GUEST ? "Free, no sign-up needed" : "Free with your CVotter account";

export function generateStaticParams() {
  return PDF_TOOLS.map((x) => ({ slug: x.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const tool = findPdfTool((await params).slug);
  if (!tool) return { title: "Tool not found | CVotter" };
  const title = tool.live ? `${tool.title} — Free online PDF tool` : `${tool.title} — Coming soon`;
  // BUG-1635: social cards (image: ./opengraph-image.tsx)
  const social = {
    openGraph: { title, description: tool.blurb, type: "website" as const, url: `/tools/pdf/${tool.slug}`, siteName: "CVotter" },
    twitter: { card: "summary_large_image" as const, title: `${title} | CVotter`, description: tool.blurb },
  };
  return {
    ...social,
    title: tool.live ? `${tool.title} — Free online PDF tool | CVotter` : `${tool.title} — Coming soon | CVotter`,
    description: tool.live
      ? `${tool.blurb} ${FREE_COPY}. ${runsOnServer(tool.slug) ? "Processed securely on our server and deleted right away." : "Runs in your browser — your file never leaves your device."}`
      : `${tool.blurb} ${tool.title} is coming soon to CVotter's PDF tools.`,
    alternates: { canonical: `/tools/pdf/${tool.slug}` },
  };
}

export default async function PdfToolPage({ params }: Props) {
  const tool = findPdfTool((await params).slug);
  if (!tool) notFound();
  const related = PDF_TOOLS.filter((x) => x.groupId === tool.groupId && x.slug !== tool.slug);
  const more = (related.length >= 2 ? related : PDF_TOOLS.filter((x) => x.live && x.slug !== tool.slug)).slice(0, 4);

  const site = await publicSiteUrl();
  return (
    <SiteShell>
      {site && <JsonLd data={breadcrumbLd(site, [{ name: "Home", path: "/" }, { name: tool.title, path: `/tools/pdf/${tool.slug}` }])} />}
      <section className={p.hero} aria-labelledby="pdf-title">
        <div className={p.wrap}>
          <div className={t.navWrap}>
            <PdfNavBar />
          </div>
          <div className={`${p.panel} ${p.soon}`}>
            <div className={t.bigIco}><ToolIcon tool={tool} size={72} /></div>
            <ToolStateBadge slug={tool.slug} className={tool.live ? `${p.badge} ${p.badgeLive}` : p.badge} offClassName={p.badge}>
              {tool.live ? `Live · ${GUEST ? "Free, no sign-up needed" : "Free with your account"}` : "Coming soon"}
            </ToolStateBadge>
            <h1 id="pdf-title">{tool.title}</h1>
            {tool.live ? (
              <p className={p.lead}>
                {tool.blurb}{" "}
                {runsOnServer(tool.slug)
                  ? "Your file is processed on our server over HTTPS and deleted as soon as the result is ready."
                  : "It runs right in your browser, so your file never leaves your device."}
              </p>
            ) : (
              <p className={p.lead}>{tool.blurb} We&apos;re building it now — it will live right here, free to try{GUEST ? ", no sign-up needed" : " with your CVotter account"}.</p>
            )}
            <div className={p.soonActions}>
              {tool.live ? <OpenToolLink slug={tool.slug} title={tool.title} className={p.cta} /> : <NotifyButton tool={tool.title} />}
            </div>
            <ol className={p.crumbs} aria-label="Breadcrumb">
              <li><Link href="/">Home</Link></li>
              <li aria-hidden="true">/</li>
              <li>{tool.group}</li>
              <li aria-hidden="true">/</li>
              <li aria-current="page">{tool.title}</li>
            </ol>
          </div>

          {tool.live && <GuestToolRunner slug={tool.slug} title={tool.title} />}

          <div className={p.related}>
            <h2>{related.length >= 2 ? `More in ${tool.group}` : "More PDF tools"}</h2>
            <ul className={p.grid} role="list">
              {more.map((x) => (
                <li key={x.slug}>
                  <ToolCardLink slug={x.slug} live={x.live} className={p.card}>
                    <span className={p.cardTop}>
                      <ToolIcon tool={x} size={36} />
                      <span className={x.live ? `${p.badge} ${p.badgeLive}` : p.badge}>{x.live ? "Live" : "Soon"}</span>
                    </span>
                    <h3>{x.title}</h3>
                    <p>{x.blurb}</p>
                  </ToolCardLink>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </SiteShell>
  );
}
