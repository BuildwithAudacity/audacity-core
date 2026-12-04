import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  accountId: "11b18af70bc54c752398dd88f56ec708",
  worker: defineWorker({
    name: "audacity-home",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-11-30",
    compatibilityFlags: ["global_fetch_strictly_public"],
    domains: ["audacitydao.com", "www.audacitydao.com"],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*", "!/site/*"],
    },
    env: {
      ASSETS: bindings.assets(),
    },
  }),
});
