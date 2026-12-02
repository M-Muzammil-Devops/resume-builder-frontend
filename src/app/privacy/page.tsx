import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, type LegalSection } from "@/components/site/LegalPage";
import p from "@/components/site/pages.module.css";

export const metadata: Metadata = {
  title: "Privacy Policy | CVotter",
  description:
    "What CVotter collects, including Google Sign-In data, why we use it, how long we keep it, and how to delete your account.",
  alternates: { canonical: "/privacy" },
};

const CONTACT_EMAIL = "linux00011@gmail.com";
const GOOGLE_USER_DATA_POLICY = "https://developers.google.com/terms/api-services-user-data-policy";
const GOOGLE_PERMISSIONS = "https://myaccount.google.com/permissions";

const sections: LegalSection[] = [
  {
    id: "who-we-are",
    title: "Who we are",
    body: (
      <>
        <p>
          CVotter (&quot;we&quot;, &quot;us&quot;) is the resume and career service at{" "}
          <a href="https://cvotter.com">https://cvotter.com</a>. We help you write resumes and cover letters, track job
          applications and clean up audio.
        </p>
        <p>
          For privacy questions, email us at{" "}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> or use our{" "}
          <Link href="/contact">contact form</Link>. We never sell your personal data.
        </p>
      </>
    ),
  },
  {
    id: "data-we-collect",
    title: "Data we collect",
    body: (
      <>
        <h3>Account data</h3>
        <p>
          When you create an account we collect your name and email address. If you sign up with email, we also store a
          securely hashed password (we do not store your password in plain text). If you sign in with Google, see{" "}
          <a href="#google-user-data">Google user data</a> below.
        </p>
        <h3>Resume content and other information you give us</h3>
        <ul>
          <li>
            <strong>Your documents:</strong> resume and cover letter content you enter or upload, photos you add to a
            resume, job applications you track and settings you choose.
          </li>
          <li>
            <strong>Files for tools:</strong> audio or video files you upload to the audio tools, and other files you
            upload to site tools.
          </li>
          <li>
            <strong>Messages:</strong> what you send us through the contact form or by email.
          </li>
        </ul>
        <h3>Usage and log data</h3>
        <p>
          We automatically collect your IP address, approximate location (country / city derived from the IP), browser,
          operating system, device type, and the date and time of sign-ins. If you allow analytics cookies, we also
          collect pages visited and features used.
        </p>
        <h3>Cookies</h3>
        <p>
          We use four types of cookies and similar storage. Only essential cookies are always on; you choose the rest in
          the cookie banner and can change your mind at any time.
        </p>
        <div className={p.cookieGrid}>
          <div className={p.cookie}>
            <b>Essential <small>Always on</small></b>
            <p>Sign-in, session security, fraud prevention and remembering your cookie choice. The site does not work without them.</p>
          </div>
          <div className={p.cookie}>
            <b>Preferences <small>Optional</small></b>
            <p>Remember your language, light / dark theme and editor settings.</p>
          </div>
          <div className={p.cookie}>
            <b>Analytics <small>Optional</small></b>
            <p>Help us see how people use the site so we can make it faster and easier. Off unless you turn them on.</p>
          </div>
          <div className={p.cookie}>
            <b>Marketing <small>Optional</small></b>
            <p>Measure campaigns and show relevant ads on other sites. Off unless you turn them on.</p>
          </div>
        </div>
      </>
    ),
  },
  {
    id: "google-user-data",
    title: "Google user data",
    body: (
      <>
        <p>
          When you choose <strong>Sign in with Google</strong>, we request only these Google scopes:{" "}
          <strong>openid</strong>, <strong>email</strong> and <strong>profile</strong>. Google then shares your name,
          email address and profile picture with us.
        </p>
        <p>We use this Google user data only to:</p>
        <ul>
          <li>Create your CVotter account if you are new.</li>
          <li>Sign you in to your existing account.</li>
          <li>Show your name and profile on the site.</li>
        </ul>
        <p>
          We do not sell Google user data. We do not share it with third parties for advertising. We do not use it to
          train AI models, or for any other purpose.
        </p>
        <p>
          CVotter&apos;s use and transfer of information received from Google APIs will adhere to the{" "}
          <a href={GOOGLE_USER_DATA_POLICY}>Google API Services User Data Policy</a>, including the Limited Use
          requirements.
        </p>
        <p>
          You can revoke CVotter&apos;s access to your Google account at any time at{" "}
          <a href={GOOGLE_PERMISSIONS}>{GOOGLE_PERMISSIONS}</a>. You can also delete your CVotter account as described
          under <a href="#retention">Retention and deletion</a>.
        </p>
      </>
    ),
  },
  {
    id: "how-we-use",
    title: "How we use data",
    body: (
      <ul>
        <li>To create and secure your account, sign you in and keep you signed in.</li>
        <li>To save, display and export your resumes and cover letters (PDF, DOCX, TXT).</li>
        <li>To run the tools you choose, such as background noise removal.</li>
        <li>To send service email: verification, sign-in codes, password resets and replies to your messages.</li>
        <li>To prevent abuse, fraud and security incidents (for example, rate limits and suspicious sign-in checks).</li>
        <li>To understand and improve the product, only with your consent for analytics.</li>
      </ul>
    ),
  },
  {
    id: "sharing",
    title: "Sharing and processors",
    body: (
      <>
        <p>
          We share data only with service providers that help us run CVotter, under contracts that limit how they may
          use it. The processors we use today are:
        </p>
        <ul>
          <li>
            <strong>Amazon Web Services (AWS):</strong> hosting for the application, database and files.
          </li>
          <li>
            <strong>Cloudflare:</strong> DNS, HTTPS and protection of the website. Traffic to cvotter.com passes through
            Cloudflare.
          </li>
          <li>
            <strong>Amazon Simple Email Service (AWS SES):</strong> delivery of service email such as verification and
            sign-in codes.
          </li>
        </ul>
        <p>
          If you sign in with Google, Google also processes that sign-in, as described in{" "}
          <a href="#google-user-data">Google user data</a>. We may also disclose data when the law requires it, or to
          protect the rights and safety of our users.
        </p>
      </>
    ),
  },
  {
    id: "security",
    title: "Storage and security",
    body: (
      <p>
        Your data is stored on our AWS servers. We use HTTPS everywhere, hash passwords, limit access to production
        systems and rate-limit sensitive actions. No method of transmission or storage is 100% secure, but we work hard
        to protect your data.
      </p>
    ),
  },
  {
    id: "retention",
    title: "Retention and deletion",
    body: (
      <>
        <ul>
          <li>Account data and documents are kept while your account is active.</li>
          <li>
            Audio uploads and cleaned results are processed on our server and <strong>deleted automatically after 1 hour</strong>.
            They are never shared, sold or used to train AI models.
          </li>
          <li>Security logs (IP, device, sign-in times) are kept for a limited period for security, then deleted.</li>
          <li>Backups are overwritten on a rolling schedule after account deletion.</li>
        </ul>
        <p>
          You can <strong>delete your account</strong> at any time from{" "}
          <Link href="/user/settings">Settings</Link>. This removes your profile, resumes, cover letters and tracked
          jobs. If you cannot use the in-app option, email{" "}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> and ask us to delete your account or data. We complete
          deletion within 30 days.
        </p>
        <p>
          To stop CVotter from receiving further Google account data, revoke access at{" "}
          <a href={GOOGLE_PERMISSIONS}>https://myaccount.google.com/permissions</a>.
        </p>
      </>
    ),
  },
  {
    id: "your-rights",
    title: "Your rights",
    body: (
      <p>
        You can view and edit your data in your account at any time. Depending on where you live, you may also have the
        right to access, correct, export or restrict the use of your data, and to withdraw consent. To make a request,
        email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> or use our{" "}
        <Link href="/contact">contact form</Link>.
      </p>
    ),
  },
  {
    id: "children",
    title: "Children",
    body: <p>CVotter is not intended for children under 16, and we do not knowingly collect their data.</p>,
  },
  {
    id: "changes",
    title: "Changes to this policy",
    body: (
      <p>
        We may update this policy. The &quot;Last updated&quot; date at the top of this page will change when we do. If
        the changes are significant, we will tell you by email or in the app before they take effect.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      eyebrow="✦ Legal"
      title="Privacy"
      accent="Policy"
      lead="What we collect, why we collect it, and how you stay in control of your data."
      updated="December 2, 2026"
      sections={sections}
      showTemplateNote={false}
    />
  );
}
