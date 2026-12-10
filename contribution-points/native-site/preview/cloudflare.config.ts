import { bindings, defineConfig, defineWorker } from "cf/config";

const catalogue = process.env.CONTRIBUTION_PREVIEW_D1_ID;
const hostname = process.env.CONTRIBUTION_PREVIEW_HOSTNAME;
if (!catalogue || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(catalogue) ||
    catalogue === "740a3c15-d8dd-460c-bcdd-938e38df77b7" || catalogue === "f69f1f14-12b4-45ca-9697-3b7578846ba8") {
  throw new Error("A dedicated Contribution Points preview catalogue D1 ID is required.");
}
if (!hostname || !/^lts-contribution-points-preview\.[a-z0-9-]+\.workers\.dev$/.test(hostname)) {
  throw new Error("A dedicated Contribution Points Worker hostname is required.");
}

export default defineConfig({
  worker: defineWorker({
    name: "lts-contribution-points-preview",
    entrypoint: "./worker/contribution-preview.ts",
    compatibilityDate: "2026-11-10",
    compatibilityFlags: ["nodejs_compat"],
    workersDev: true,
    previewUrls: false,
    assets: { runWorkerFirst: true },
    env: {
      ASSETS: bindings.assets(),
      CATALOG: bindings.d1({ id: catalogue, name: "lts-contribution-points-preview-catalogue" }),
      NEXT_PUBLIC_SITE_URL: bindings.text("https://" + hostname),
      CONTRIBUTION_POINTS_PREVIEW: bindings.text("1"),
      NATIVE_FICTIONAL_RECOGNITION_READ: bindings.worker({worker:"lts-contribution-points-preview-read"}),
      NATIVE_HISTORICAL_READ: bindings.worker({worker:"lts-contribution-points-preview-read"}),
    },
  }),
});
