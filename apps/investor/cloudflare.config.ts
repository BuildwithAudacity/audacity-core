import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

export default defineConfig({
  accountId: "11b18af70bc54c752398dd88f56ec708",
  worker: defineWorker({
    name: "audacity-investor",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-11-30",
    compatibilityFlags: ["global_fetch_strictly_public"],
    domains: ["investor.audacitydao.com"],
    triggers: [
      triggers.fetch({ pattern: "receivables.audacitydao.com/investor*", zone: "audacitydao.com" }),
    ],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
    },
  }),
});
