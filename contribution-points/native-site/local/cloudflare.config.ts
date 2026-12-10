import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "lts-rc2-native-local",
    entrypoint: "./worker/entry.ts",
    compatibilityDate: "2026-11-10",
    workersDev: false,
    previewUrls: false,
    env: {
      ASSETS: bindings.assets(),
      CONTRIBUTION_POINTS_PREVIEW: bindings.text(process.env.LTS_DEV_CONTRIBUTION_POINTS ?? "0"),
      NATIVE_HISTORICAL_READ: bindings.worker({worker:"lts-native-history-local"}),
      NATIVE_FICTIONAL_RECOGNITION_READ: bindings.worker({worker:"lts-native-recognition-local"}),
      CATALOG: bindings.d1({ id: "00000000-0000-4000-8000-000000000001", name: "lts-rc2-local-catalogue" }),
    },
  }),
});
