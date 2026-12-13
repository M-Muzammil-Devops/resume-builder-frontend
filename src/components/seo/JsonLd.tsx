import { jsonLdString } from "@/lib/seo";

/** Inline JSON-LD. application/ld+json is a data block (never executed), so the CSP does not need a nonce for it. */
export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(data) }} />;
}
