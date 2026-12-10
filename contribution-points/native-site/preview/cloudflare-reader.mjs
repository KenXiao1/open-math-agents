import snapshot from "../../team-history/SNAPSHOT.json" with { type: "json" };

const readerPaths = new Set(["/v1/public-view", "/v1/activation-review"]);
const hostnamePattern = /^lts-contribution-points-reader\.[a-z0-9.-]+$/;
const credentialsPattern = /^[A-Za-z0-9_-]{32,128}$/;
const historyTokenPattern = /^[a-f0-9]{64}$/;
const historyLimit = 65536;
const headers = {"Content-Type":"application/json","Cache-Control":"private, no-store","X-Robots-Tag":"noindex"};
const withheld = () => Response.json({status:"unavailable"}, {status:503, headers});

async function historyResponse(response) {
  const reader = response.body?.getReader();
  if (!reader) return withheld();
  const bytes = new Uint8Array(historyLimit);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > historyLimit) return withheld();
      bytes.set(value, length);
      length += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  const body = bytes.subarray(0, length);
  const page = JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(body));
  if (page?.profile !== "lts-public-reconstruction/1" || page.revision !== snapshot.revision ||
      page.nonposting !== true || !Array.isArray(page.records) || page.records.length > 25) return withheld();
  return new Response(body, {headers});
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const history = url.origin === "https://history.internal" && url.pathname === "/v1/reconstruction";
    const fictional = url.origin === "https://recognition.internal" && readerPaths.has(url.pathname);
    if (request.method !== "GET" || (!history && !fictional) || url.search.length > (history ? 420 : 1024)) {
      return new Response(null, {status:404});
    }
    const host = env.PREVIEW_READER_HOSTNAME;
    const token = history ? env.PREVIEW_HISTORY_TOKEN : env.PREVIEW_READER_TOKEN;
    const tokenPattern = history ? historyTokenPattern : credentialsPattern;
    if (!hostnamePattern.test(host ?? "") || !tokenPattern.test(token ?? "") ||
        !env.PREVIEW_ACCESS_CLIENT_ID || !env.PREVIEW_ACCESS_CLIENT_SECRET) return withheld();
    try {
      const response = await fetch("https://" + host + url.pathname + url.search, {
        method:"GET",
        cache:"no-store",
        redirect:"manual",
        signal:AbortSignal.timeout(3000),
        headers:{
          Accept:"application/json",
          ...(history ? {Authorization:"Bearer " + token} : {"x-lts-local-recognition":token}),
          "CF-Access-Client-Id":env.PREVIEW_ACCESS_CLIENT_ID,
          "CF-Access-Client-Secret":env.PREVIEW_ACCESS_CLIENT_SECRET,
        },
      });
      if (history && response.status === 400) return new Response(null, {status:400, headers});
      if (!response.ok || !(response.headers.get("content-type") ?? "").startsWith("application/json")) return withheld();
      if (history) return await historyResponse(response);
      return new Response(response.body, {headers});
    } catch {
      return withheld();
    }
  },
};
