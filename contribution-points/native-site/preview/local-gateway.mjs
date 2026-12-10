import http from "node:http";
import { readFileSync, statSync } from "node:fs";
import { allowedRequest, passwordPattern, privateHeaders, refusalHeaders, strippedResponseHeaders } from "./boundary.mjs";

const [upstreamPort, gatewayPort, passwordFile] = process.argv.slice(2);
const portPattern = /^[1-9][0-9]{3,4}$/;
if (!portPattern.test(upstreamPort) || !portPattern.test(gatewayPort) ||
    Number(upstreamPort) > 65535 || Number(gatewayPort) > 65535 || upstreamPort === gatewayPort) {
  throw new Error("Two distinct loopback ports are required.");
}
const permission = statSync(passwordFile);
if (!permission.isFile() || (permission.mode & 0o077)) throw new Error("Password file must be private.");
const password = readFileSync(passwordFile, "utf8").trimEnd();
if (!passwordPattern.test(password)) throw new Error("Expected a random, URL-safe preview password of at least 24 characters.");

const address = "127.0.0.1:" + gatewayPort;
const upstream = "127.0.0.1:" + upstreamPort;
const server = http.createServer((request, response) => {
  const raw = request.url ?? "";
  if (request.headers.host !== address || !raw.startsWith("/") || raw.startsWith("//")) {
    response.writeHead(400, refusalHeaders(400)).end();
    return;
  }
  const url = new URL("http://" + address + raw);
  const status = allowedRequest(request.method, url.pathname, request.headers.authorization, password);
  if (status !== 200) {
    response.writeHead(status, refusalHeaders(status)).end(status === 401 ? "Enter the preview credentials.\n" : "");
    return;
  }
  const headers = {...request.headers, host:upstream};
  for (const header of ["authorization", "proxy-authorization", "cookie", "x-preview-key", "x-lts-local-stage", "connection", "upgrade", "transfer-encoding", "content-length"]) {
    delete headers[header];
  }
  const forwarded = http.request({
    hostname:"127.0.0.1", port:upstreamPort, path:url.pathname + url.search,
    method:request.method, headers, timeout:15000,
  }, (result) => {
    const reply = {...result.headers};
    for (const name of [...strippedResponseHeaders, "x-robots-tag", "referrer-policy", "connection", "transfer-encoding"]) delete reply[name];
    if (reply.location?.startsWith("http://" + upstream + "/")) {
      reply.location = reply.location.slice(("http://" + upstream).length);
    }
    response.writeHead(result.statusCode ?? 502, {...reply, ...privateHeaders});
    result.on("error", () => response.destroy());
    result.pipe(response);
  });
  forwarded.on("timeout", () => forwarded.destroy(new Error("Native preview timed out.")));
  forwarded.on("error", () => {
    if (!response.headersSent) response.writeHead(502, refusalHeaders(502)).end("Native preview unavailable.\n");
    else response.destroy();
  });
  response.on("close", () => forwarded.destroy());
  forwarded.end();
});
server.listen(Number(gatewayPort), "127.0.0.1", () => console.log("Protected preview: http://" + address));
