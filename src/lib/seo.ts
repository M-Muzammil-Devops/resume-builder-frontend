/** SEO helpers: JSON-LD builders (schema.org) shared by the layout and the public pages. No dependencies. */

/** Serialises JSON-LD safely for an inline <script type="application/ld+json"> (a "<" can never close the tag). */
export function jsonLdString(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export const SITE_NAME = "CVotter";

export function organizationLd(site: string) {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${site}/#organization`,
    name: SITE_NAME,
    url: `${site}/`,
    logo: `${site}/icon-512.png`,
  };
}

export function websiteLd(site: string) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${site}/#website`,
    name: SITE_NAME,
    url: `${site}/`,
    inLanguage: "en",
    publisher: { "@id": `${site}/#organization` },
  };
}

export function breadcrumbLd(site: string, items: Array<{ name: string; path: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: `${site}${it.path}` })),
  };
}

export function faqLd(faqs: ReadonlyArray<readonly [string, string]>) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
  };
}

/** CollectionPage whose main entity is a list of links (departments or templates). */
export function collectionLd(site: string, opts: { name: string; description: string; path: string; items: Array<{ name: string; path: string }> }) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: opts.name,
    description: opts.description,
    url: `${site}${opts.path}`,
    isPartOf: { "@id": `${site}/#website` },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: opts.items.length,
      itemListElement: opts.items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, url: `${site}${it.path}` })),
    },
  };
}
