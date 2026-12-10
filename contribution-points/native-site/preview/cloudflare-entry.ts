import handler from "vinext/server/fetch-handler";
import { allowedRequest, privateHeaders, refusalHeaders, strippedResponseHeaders } from "./contribution-preview-boundary.mjs";
export * from "vinext/server/fetch-handler";

type Context = { waitUntil(promise: Promise<unknown>): void };
type Bindings = { PREVIEW_PASSWORD?: string; ASSETS?: { fetch(request: Request): Promise<Response> } };
type Native = { fetch(request: Request, env: Bindings, context: Context): Promise<Response> };
const native = handler as unknown as Native;

export default {
  async fetch(request: Request, env: Bindings, context: Context) {
    const path = new URL(request.url).pathname;
    const status = allowedRequest(request.method, path, request.headers.get("authorization"), env.PREVIEW_PASSWORD);
    if (status !== 200) return new Response(null, {status, headers:refusalHeaders(status)});
    const headers = new Headers(request.headers);
    for (const name of ["authorization", "proxy-authorization", "cookie", "x-preview-key"]) headers.delete(name);
    const clean = new Request(request, {headers});
    // Match genuine assets before the app fallback, after the password check.
    const asset = env.ASSETS && await env.ASSETS.fetch(clean);
    const app = asset && asset.status !== 404 ? asset : await native.fetch(clean, env, context);
    const result = new Response(app.body, app);
    for (const name of strippedResponseHeaders) result.headers.delete(name);
    for (const [name, value] of Object.entries(privateHeaders)) result.headers.set(name, value);
    return result;
  },
};
