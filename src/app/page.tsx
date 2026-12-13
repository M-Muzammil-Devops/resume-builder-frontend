import type { Metadata } from "next";
import { LandingAurora } from "@/components/landing/aurora/LandingAurora";
import { publicSiteUrl } from "@/lib/siteUrl";
import { SiteFooter } from "@/components/site/SiteFooter";
import { RoleEditorLazy } from "@/components/landing/RoleEditorLazy";
import { FAQS } from "@/components/landing/aurora/data";
import { faqLd } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const site = await publicSiteUrl();
  return {
    metadataBase: site ? new URL(site) : undefined,
    alternates: site ? { canonical: site } : undefined,
    title: "CVotter — ATS-ready resumes in minutes",
    description:
      "Pick a template, edit live, polish with AI (Pro), check the ATS score, and download a PDF that matches the page.",
    keywords: ["resume builder", "ATS resume", "CV template", "AI resume"],
    openGraph: {
      title: "CVotter — ATS-ready resumes in minutes",
      description: "Templates, live editing, AI polish (Pro), and a PDF that matches the editor.",
      type: "website",
      url: site || "/",
      images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "CVotter" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "CVotter — ATS-ready resumes in minutes",
      description: "Templates, live editing, AI polish (Pro), and a PDF that matches the editor.",
      images: ["/og-image.png"],
    },
  };
}

const schema = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "CVotter",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  description: "Build an ATS-ready resume, edit it live, and download a matching PDF.",
};

export default function HomePage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      {/* SEO: FAQPage built from the exact visible FAQ list (landing data FAQS), so it can never drift from the page. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd(FAQS)) }} />
      <LandingAurora
        rows={{ templates: <RoleEditorLazy /> }}
        footer={<SiteFooter />}
      />
    </>
  );
}
