import { bindings, defineWorker } from "cf/config";
import { defineConfig } from "vite";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
  // Fonts stay separate files, loaded only by pages whose text needs them: inlined, the small ones (under 4 KB, such
  // as app/fonts/*-hu.woff2) would add their base64 to the stylesheet every page waits for.
  build: { assetsInlineLimit: (file: string) => (file.endsWith(".woff2") ? false : undefined) },
  plugins: [
    {
      name: "lts-local-stage-identity",
      configureServer(server) {
        const identity = process.env.LTS_DEV_STAGE_ID;
        if (!/^[a-f0-9]{64}$/.test(identity ?? "")) throw new Error("Missing local stage identity");
        server.middlewares.use("/__lts_rc2_stage", (request, response) => {
          if (request.method !== "GET" || request.headers["x-lts-local-stage"] !== identity) {
            response.writeHead(404).end();
            return;
          }
          response.writeHead(200, {"Cache-Control":"no-store"}).end(identity);
        });
      },
    },
    // No Workers Cache adapter: with Workers Cache on, every request (static files and the internal render call included)
    // is billed. Pages are cached by worker/entry.ts in the Cache API instead, which is not billed.
    vinext(),
    cloudflare({
      remoteBindings:false,
      auxiliaryWorkers:[{devOnly:true,config:defineWorker({
        name:"lts-native-history-local",entrypoint:"./worker/rc2-local-history.ts",compatibilityDate:"2026-11-10",
        workersDev:false,previewUrls:false,
        env:{HISTORY_ORIGIN:bindings.text(process.env.LTS_DEV_HISTORICAL_ORIGIN ?? ""),
          HISTORY_CAPABILITY:bindings.text(process.env.LTS_DEV_HISTORICAL_CAPABILITY ?? ""),
          REVIEW_COVERAGE:bindings.text(process.env.LTS_DEV_REVIEW_COVERAGE ?? ""),
          REVIEW_COVERAGE_SHA:bindings.text(process.env.LTS_DEV_REVIEW_COVERAGE_SHA ?? ""),
          RECONSTRUCTION_ORIGIN:bindings.text(process.env.LTS_DEV_RECONSTRUCTION_ORIGIN ?? ""),
          RECONSTRUCTION_CAPABILITY:bindings.text(process.env.LTS_DEV_RECONSTRUCTION_CAPABILITY ?? "")},
      })}, {devOnly:true,config:defineWorker({
        name:"lts-native-recognition-local",entrypoint:"./worker/rc-local-recognition.ts",compatibilityDate:"2026-11-10",
        workersDev:false,previewUrls:false,
        env:{RECOGNITION_ORIGIN:bindings.text(process.env.LTS_DEV_RECOGNITION_ORIGIN ?? ""),
          RECOGNITION_TOKEN:bindings.text(process.env.LTS_DEV_RECOGNITION_TOKEN ?? "")},
      })}],
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
  ],
});
