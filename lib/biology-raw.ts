/**
 * Reading files of the biology repository at run time (results.json, reviews.json, the open pull requests index) while
 * that repository is PRIVATE (QA, launch day): raw.githubusercontent.com answers 404 to an anonymous read of a private
 * repository, so without a token the site never saw a new result, an open pull request or a review target, and nothing
 * said so (each caller fell back silently). With the Worker secret BIOLOGY_READ_TOKEN (a fine-grained token with
 * read-only "Contents" access to the biology repository only, set with `wrangler secret put BIOLOGY_READ_TOKEN`; it is
 * not declared in cloudflare.config.ts, like SESSION_SECRET, so a deploy keeps it) the read is authenticated. The token is
 * sent only to https://raw.githubusercontent.com (never to an override URL on another host). A failed read is logged
 * once per status and URL per isolate, so a 404 or 401 shows in the Worker's logs instead of being hidden.
 * No imports, so the unit tests load it directly.
 */

const RAW_HOST = "raw.githubusercontent.com";

/** The headers of a read of `url`: Accept JSON, plus the read token when one is set and the host is GitHub's raw host. */
export function biologyRawHeaders(url: string, token = process.env.BIOLOGY_READ_TOKEN): Record<string, string> {
  const h: Record<string, string> = { Accept: "application/json" };
  let host = "";
  try {
    const u = new URL(url);
    host = u.protocol === "https:" ? u.hostname.toLowerCase() : "";
  } catch {
    host = "";
  }
  const t = (token ?? "").trim();
  if (t && host === RAW_HOST && /^[A-Za-z0-9_]{20,255}$/.test(t)) h.Authorization = `token ${t}`;
  return h;
}

const warned = new Set<string>();
/** Logs a failed read once per (status, url) in this isolate; returns true when it logged. Never logs the token. */
export function warnBiologyRead(url: string, status: number | string): boolean {
  const k = `${status} ${url}`;
  if (warned.has(k) || warned.size > 200) return false;
  warned.add(k);
  const hint = status === 404 || status === 401 || status === 403
    ? " (a private biology repository needs the Worker secret BIOLOGY_READ_TOKEN: lib/biology-raw.ts)"
    : "";
  console.error(`biology: could not read ${url}: ${status}${hint}`);
  return true;
}
