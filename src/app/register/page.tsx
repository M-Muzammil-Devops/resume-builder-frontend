import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthSlider } from "@/components/auth/AuthSlider";

/** SEO: account pages are not search landing pages (noindex, follow). */
export const metadata: Metadata = {
  title: "Create your free CVotter account | ATS resume builder",
  description: "Create a free CVotter account to build an ATS-friendly resume, edit it live and download a PDF that matches the page.",
  alternates: { canonical: "/register" },
  robots: { index: false, follow: true },
};

/** Round 12: create-account lives in the Midnight Aurora slider (logic: components/auth/RegisterPanel). */
export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="auth-page min-h-screen" />}>
      <AuthSlider initialMode="register" />
    </Suspense>
  );
}
