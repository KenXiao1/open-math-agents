import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const [stagedApp] = process.argv.slice(2);
if (!stagedApp) throw new Error("Specify an owned, reconciled upstream app staging directory.");
const edgeCache = resolve(stagedApp, "lib/edgecache.ts");
const source = readFileSync(edgeCache, "utf8");
const native = /export function edgeCache\(\): Cache \| null \{\n  try \{\n    return \(globalThis as unknown as \{ caches\?: \{ default\?: Cache \} \}\)\.caches\?\.default \?\? null;\n  \} catch \{\n    return null;\n  \}\n\}/g;
if ([...source.matchAll(native)].length !== 1) throw new Error("Review the current upstream shared-cache implementation before assembling.");
for (const [file, target] of [
  ["cloudflare.config.ts", "cloudflare.config.ts"],
  ["cloudflare-entry.ts", "worker/contribution-preview.ts"],
  ["boundary.mjs", "worker/contribution-preview-boundary.mjs"],
]) copyFileSync(new URL(file, import.meta.url), resolve(stagedApp, target));
writeFileSync(edgeCache, source.replace(native, "export function edgeCache(): Cache | null {\n  return null;\n}"));
