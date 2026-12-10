const permittedApis = new Set([
  "/api/activation-review", "/api/historical-replay", "/api/problems",
  "/api/recognition", "/api/public-reconstruction", "/api/review-coverage", "/api/stats",
]);

export const passwordPattern = /^[A-Za-z0-9_-]{24,128}$/;
export const strippedResponseHeaders = [
  "cache-control", "cdn-cache-control", "cloudflare-cdn-cache-control", "vercel-cdn-cache-control",
  "surrogate-control", "set-cookie", "access-control-allow-origin", "etag", "expires",
];
export const privateHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

export function allowedRequest(method, pathname, authorization, password) {
  const match = /^Basic ([A-Za-z0-9+/=]{1,200})$/i.exec(authorization ?? "");
  if (!passwordPattern.test(password ?? "") || !match) return 401;
  let presented;
  try {
    presented = atob(match[1]);
  } catch {
    return 401;
  }
  const expected = "reviewer:" + password;
  let different = presented.length ^ expected.length;
  for (let i = 0; i < expected.length; i++) different |= (presented.charCodeAt(i) || 0) ^ expected.charCodeAt(i);
  if (different) return 401;

  if (method !== "GET" && method !== "HEAD") return 405;
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return 404;
  }
  if (/[%\\\u0000-\u0020]/.test(decoded)) return 404;
  const path = new URL(decoded, "https://preview.invalid").pathname;
  if (path === "/api" || path.startsWith("/api/")) return permittedApis.has(path) ? 200 : 404;
  if (/^\/(?:cdn-cgi|__lts[^/]*|login|account)(?:\/|$)/.test(path)) return 404;
  return 200;
}

export function refusalHeaders(status) {
  return {
    ...privateHeaders,
    "Content-Type": "text/plain; charset=utf-8",
    ...(status === 401 && {"WWW-Authenticate": 'Basic realm="Contribution Points preview", charset="UTF-8"'}),
    ...(status === 405 && {Allow:"GET, HEAD"}),
  };
}
