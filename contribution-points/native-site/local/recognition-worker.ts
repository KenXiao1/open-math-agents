export default {
  async fetch(request: Request, env: { RECOGNITION_ORIGIN: string; RECOGNITION_TOKEN: string }) {
    const url = new URL(request.url);
    if (request.method !== "GET" || url.origin !== "https://recognition.internal" || (url.pathname !== "/v1/public-view" && url.pathname !== "/v1/activation-review") ||
      url.search.length > 1024 || !/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(env.RECOGNITION_ORIGIN) ||
      !/^[A-Za-z0-9_-]{32,128}$/.test(env.RECOGNITION_TOKEN)) {
      return new Response(null, {status:404,headers:{"Cache-Control":"private, no-store"}});
    }
    return fetch(env.RECOGNITION_ORIGIN + url.pathname + url.search, {
      method:"GET", redirect:"manual", headers:{"x-lts-local-recognition":env.RECOGNITION_TOKEN},
    });
  },
};
