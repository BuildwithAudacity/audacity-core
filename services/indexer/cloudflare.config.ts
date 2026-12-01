import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

export default defineConfig({
  accountId: "11b18af70bc54c752398dd88f56ec708",
  worker: defineWorker({
    name: "audacity-indexer",
    entrypoint: "src/worker.ts",
    compatibilityDate: "2026-11-30",
    compatibilityFlags: ["nodejs_compat"],
    observability: {
      enabled: true,
      logs: { enabled: true, invocationLogs: true },
    },
    triggers: [triggers.scheduled({ schedule: "*/1 * * * *" })],
    env: {
      HYPERDRIVE: bindings.hyperdrive({ id: "3ab6ddc108d74b72988d22fbb7ace9d4" }),
      STELLAR_RPC_URL: bindings.text(process.env.STELLAR_RPC_URL ?? "https://soroban-testnet.stellar.org"),
    },
  }),
});
