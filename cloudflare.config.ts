import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "prawo-jazdy-a",
    compatibilityDate: "2026-11-23",
    entrypoint,
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/media/*", "/polityka-prywatnosci", "/polityka-prywatnosci/"],
    },
    env: {
      ASSETS: bindings.assets(),
      MEDIA_BUCKET: bindings.r2({
        name: "prawo-jazdy-a-media",
      }),
    },
  },
});
