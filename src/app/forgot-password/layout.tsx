import type { Metadata } from "next";

/** The page itself is a client component, so its metadata lives in this layout. noindex, follow (not blocked in robots.txt). */
export const metadata: Metadata = {
  title: "Reset your CVotter password",
  description: "Forgot your CVotter password? Enter your email and we will send you a link to choose a new one.",
  alternates: { canonical: "/forgot-password" },
  robots: { index: false, follow: true },
};

export default function ForgotPasswordLayout({ children }: { children: React.ReactNode }) {
  return children;
}
