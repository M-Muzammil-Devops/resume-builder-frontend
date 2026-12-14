/**
 * BUG-1927: Cloudflare Email Obfuscation rewrites any plain e-mail address it finds in the HTML into
 * "[email protected]" plus a decode script. React then sees different text than it rendered on the
 * server (hydration error #418) and re-renders the whole page on the client, which made /privacy slow.
 * Writing the "@" in its own text node and as %40 in the mailto: link keeps the page identical for
 * people (same text, same link) while leaving nothing for the rewriter to match.
 */
export function EmailLink({ email }: { email: string }) {
  const at = email.indexOf("@");
  if (at < 1) return <a href={`mailto:${email}`}>{email}</a>;
  const user = email.slice(0, at);
  const domain = email.slice(at + 1);
  return (
    <a href={`mailto:${user}%40${domain}`}>
      {user}
      <span>@</span>
      {domain}
    </a>
  );
}
