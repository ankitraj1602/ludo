// The few pages the game server has for people to read in a browser: the
// privacy policy and the rules for voice notes. Plain pages with no script,
// no pictures and nothing loaded from anywhere else, so that they open on any
// phone and on a slow network.

export const APP = 'Ludo Baithak';

export const safe = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

const STYLE = `
  :root { color-scheme: light dark; }
  body { font: 17px/1.6 system-ui, sans-serif; max-width: 42rem; margin: 0 auto; padding: 1.5rem 1.25rem 4rem; }
  h1 { font-size: 1.7rem; line-height: 1.25; margin-bottom: 0.25rem; }
  h2 { font-size: 1.2rem; margin-top: 2.2rem; }
  .date { opacity: 0.7; margin-top: 0; }
  .short { border-left: 4px solid #f5a623; padding: 0.25rem 0 0.25rem 1rem; }
  li { margin: 0.35rem 0; }
`;

/** A whole page. `body` is HTML that its writer has made safe. */
export function pageOf(title: string, updated: string, body: string): Response {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safe(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<h1>${safe(title)}</h1>
<p class="date">Last changed on ${safe(updated)}</p>
${body}
</body>
</html>
`;
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

/** Who answers complaints and how soon, as whole sentences. The times are the ones the rules for such services in India set. */
export const complaintsOf = (env: { CONTACT?: unknown; OFFICER?: unknown }): string => {
  const officer = String(env.OFFICER ?? '').trim();
  return `To complain, ${reachOf(env.CONTACT)}${officer ? `. Complaints are answered by ${safe(officer)}, the grievance officer` : ''}.
We say within 24 hours that we have received it, and settle it within 7 days.`;
};

/** How to reach whoever runs the game, as a piece of a sentence. */
export const reachOf = (contact: unknown): string => {
  const address = String(contact ?? '').trim();
  return address
    ? `write to <a href="mailto:${safe(address)}">${safe(address)}</a>`
    : `use the developer contact shown on the app's page in the app store`;
};
