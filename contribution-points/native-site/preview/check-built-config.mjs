import { lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { createHash } from "node:crypto";
import { relative, resolve, sep } from "node:path";

const stagedRoot = realpathSync(process.cwd());
const output = resolve(stagedRoot, ".cloudflare/output/v0");
const workers = resolve(output, "workers");
const workerDirectory = resolve(workers, "default");
const buildContext = resolve(output, "config.json");
const configFile = resolve(workerDirectory, "worker.config.json");
const worker = "lts-contribution-points-preview";
const repository = "lefttosolve2/open-math-agents";
const ref = "refs/heads/preview/contribution-points";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const branch = process.env.GITHUB_REF;
const commit = process.env.GITHUB_SHA;
const host = process.env.CONTRIBUTION_PREVIEW_HOSTNAME;
const catalogue = process.env.CONTRIBUTION_PREVIEW_D1_ID;
const account = process.env.CONTRIBUTION_PREVIEW_ACCOUNT_ID;
const otherCatalogues = new Set(["740a3c15-d8dd-460c-bcdd-938e38df77b7", "f69f1f14-12b4-45ca-9697-3b7578846ba8"]);

function requirePreview(test, message) {
  if (!test) throw new Error(message);
}

requirePreview(branch === ref && process.env.GITHUB_REPOSITORY === repository && /^[0-9a-f]{40}$/.test(commit ?? "") &&
  process.env.CONTRIBUTION_PREVIEW_APPROVED_SHA === commit, "Expected the exact approved preview ref and commit.");
requirePreview(/^[0-9a-f]{32}$/.test(account ?? "") && account === process.env.CLOUDFLARE_ACCOUNT_ID, "Preview account does not match.");
requirePreview(uuid.test(catalogue ?? "") && !otherCatalogues.has(catalogue), "Expected an independently provisioned preview catalogue.");
requirePreview(/^lts-contribution-points-preview\.[a-z0-9-]+\.workers\.dev$/.test(host ?? ""), "Preview host does not match.");

function within(path) {
  const resolved = realpathSync(path);
  requirePreview(resolved.startsWith(stagedRoot + sep), "Build must remain inside the staged app.");
  return resolved;
}

const context = JSON.parse(readFileSync(within(buildContext), "utf8"));
requirePreview(context.buildContext?.mode === "production" && context.buildContext?.isPreview === false &&
  readdirSync(within(workers)).join(",") === "default", "Expected one normal build of the exact preview Worker.");
const build = JSON.parse(readFileSync(within(configFile), "utf8"));
const keys = ["assets","compatibilityDate","compatibilityFlags","env","manifest","name","previewUrls","workersDev"];
requirePreview(JSON.stringify(Object.keys(build).sort()) === JSON.stringify(keys) &&
  build.name === worker && build.workersDev === true && build.previewUrls === false, "Unexpected Worker, routes or runtime configuration.");
requirePreview(JSON.stringify(build.assets) === '{"runWorkerFirst":true}', "Worker must authenticate every asset request.");
requirePreview(build.manifest?.type === "partial" && build.manifest.mainModule === "index.js", "Unexpected Worker entry.");
const bindings = {
  ASSETS: {type:"assets"},
  CATALOG: {type:"d1",name:worker+"-catalogue",id:catalogue},
  CONTRIBUTION_POINTS_PREVIEW: {type:"text",value:"1"},
  NATIVE_FICTIONAL_RECOGNITION_READ: {type:"worker",worker:worker+"-read"},
  NATIVE_HISTORICAL_READ: {type:"worker",worker:worker+"-read"},
  NEXT_PUBLIC_SITE_URL: {type:"text",value:"https://"+host},
};
requirePreview(JSON.stringify(Object.keys(build.env ?? {}).sort()) === JSON.stringify(Object.keys(bindings).sort()),
  "Unexpected Worker bindings.");
for (const [name, expected] of Object.entries(bindings)) {
  const built = build.env[name];
  requirePreview(Object.keys(built).length === Object.keys(expected).length &&
    Object.entries(expected).every(([key,value]) => built[key] === value), "Unexpected preview binding: "+name);
}

const digest = createHash("sha256");
function include(entry) {
  const real = within(entry);
  requirePreview(!lstatSync(entry).isSymbolicLink(), "Unexpected symlink in deployment.");
  if (lstatSync(real).isDirectory()) {
    for (const child of readdirSync(real).sort()) include(resolve(real, child));
  } else {
    requirePreview(lstatSync(real).isFile(), "Expected an ordinary deployment artifact.");
    digest.update(relative(stagedRoot, real) + "\0");
    digest.update(createHash("sha256").update(readFileSync(real)).digest());
  }
}
requirePreview(lstatSync(within(resolve(workerDirectory,"bundle",build.manifest.mainModule))).isFile(), "Missing built entry.");
include(output);
const artifact = digest.digest("hex");
if (process.argv[2] === "--print-digest") {
  console.log(artifact);
} else {
  requirePreview(artifact === process.env.CONTRIBUTION_PREVIEW_ARTIFACT_SHA256, "Generated build awaits exact artifact approval: " + artifact);
  console.log("Exact Contribution Points preview deployment configuration verified: " + artifact);
}
