import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

export default defineConfig({
  accountId: "11b18af70bc54c752398dd88f56ec708",
  worker: defineWorker({
    name: "audacity-keeper",
    entrypoint: "src/worker.ts",
    compatibilityDate: "2026-11-30",
    compatibilityFlags: ["nodejs_compat", "global_fetch_strictly_public"],
    triggers: [triggers.scheduled({ schedule: "*/5 * * * *" })],
    env: {
      HYPERDRIVE: bindings.hyperdrive({ id: "3ab6ddc108d74b72988d22fbb7ace9d4" }),
      API_URL: bindings.text(process.env.API_URL ?? "https://audacity-api.trucki.workers.dev"),
      KEEPER_ADDRESS: bindings.text(process.env.KEEPER_ADDRESS ?? ""),
    },
  }),
});
