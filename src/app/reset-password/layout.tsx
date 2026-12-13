import type { Metadata } from "next";

/** Token link page: never a search result (noindex, follow). */
export const metadata: Metadata = {
  title: "Choose a new CVotter password",
  description: "Choose a new CVotter password to keep using your CVotter resume builder account.",
  robots: { index: false, follow: true },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
