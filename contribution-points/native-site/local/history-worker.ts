export default {
  async fetch(request: Request, env: { HISTORY_ORIGIN: string; HISTORY_CAPABILITY: string; REVIEW_COVERAGE: string; REVIEW_COVERAGE_SHA: string; RECONSTRUCTION_ORIGIN: string; RECONSTRUCTION_CAPABILITY: string }) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.origin === "https://history.internal" && url.pathname === "/v1/reconstruction" &&
        url.search.length <= 420 && /^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(env.RECONSTRUCTION_ORIGIN) &&
        /^[a-f0-9]{64}$/.test(env.RECONSTRUCTION_CAPABILITY)) {
      return fetch(env.RECONSTRUCTION_ORIGIN + url.pathname + url.search, {
        method:"GET", redirect:"manual", headers:{authorization:"Bearer "+env.RECONSTRUCTION_CAPABILITY},
      });
    }
    if (request.method === "GET" && url.origin === "https://history.internal" && url.pathname === "/v1/review-coverage" &&
        !url.search && /^[a-f0-9]{64}$/.test(env.REVIEW_COVERAGE_SHA) && env.REVIEW_COVERAGE.length <= 43692) {
      const bytes = Uint8Array.from(atob(env.REVIEW_COVERAGE), byte => byte.charCodeAt(0));
      return new Response(bytes, { headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store",
        "X-LTS-Coverage-SHA256": env.REVIEW_COVERAGE_SHA } });
    }
    if (request.method !== "GET" || url.origin !== "https://history.internal" || url.pathname !== "/v1/timeline" ||
        url.search.length > 200 || !/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(env.HISTORY_ORIGIN) ||
        !/^[a-f0-9]{64}$/.test(env.HISTORY_CAPABILITY)) {
      return new Response(null, {status:404,headers:{"Cache-Control":"private, no-store"}});
    }
    return fetch(env.HISTORY_ORIGIN + "/v1/timeline" + url.search, {
      method:"GET", redirect:"manual", headers:{authorization:"Bearer "+env.HISTORY_CAPABILITY},
    });
  },
};
