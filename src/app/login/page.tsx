import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthSlider } from "@/components/auth/AuthSlider";

/** SEO: account pages are not search landing pages (noindex, follow). Robots.txt does not block them, so crawlers can read this. */
export const metadata: Metadata = {
  title: "Sign in to CVotter | Your resume builder account",
  description: "Sign in to your CVotter account to edit your resumes, track job applications and download ATS-friendly PDFs.",
  alternates: { canonical: "/login" },
  robots: { index: false, follow: true },
};

/** Round 12: sign-in lives in the Midnight Aurora slider (sign-in logic: components/auth/LoginPanel). */
export default function LoginPage() {
  return (
    <Suspense fallback={<div className="auth-page min-h-screen" />}>
      <AuthSlider initialMode="login" />
    </Suspense>
  );
}
