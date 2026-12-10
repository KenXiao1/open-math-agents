const readerPaths = new Set(["/v1/public-view", "/v1/activation-review"]);
const hostnamePattern = /^lts-contribution-points-reader\.[a-z0-9.-]+$/;
const credentialsPattern = /^[A-Za-z0-9_-]{32,128}$/;
const withheld = () => Response.json({status:"unavailable"}, {status:503, headers:{"Cache-Control":"private, no-store"}});

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== "GET" || url.origin !== "https://recognition.internal" ||
        !readerPaths.has(url.pathname) || url.search.length > 1024) return new Response(null, {status:404});
    const host = env.PREVIEW_READER_HOSTNAME;
    if (!hostnamePattern.test(host ?? "") || !credentialsPattern.test(env.PREVIEW_READER_TOKEN ?? "") ||
        !env.PREVIEW_ACCESS_CLIENT_ID || !env.PREVIEW_ACCESS_CLIENT_SECRET) return withheld();
    try {
      const response = await fetch("https://" + host + url.pathname + url.search, {
        method:"GET",
        cache:"no-store",
        redirect:"manual",
        signal:AbortSignal.timeout(3000),
        headers:{
          Accept:"application/json",
          "x-lts-local-recognition":env.PREVIEW_READER_TOKEN,
          "CF-Access-Client-Id":env.PREVIEW_ACCESS_CLIENT_ID,
          "CF-Access-Client-Secret":env.PREVIEW_ACCESS_CLIENT_SECRET,
        },
      });
      if (!response.ok || !(response.headers.get("content-type") ?? "").startsWith("application/json")) return withheld();
      return new Response(response.body, {
        headers:{"Content-Type":"application/json","Cache-Control":"private, no-store","X-Robots-Tag":"noindex"},
      });
    } catch {
      return withheld();
    }
  },
};
