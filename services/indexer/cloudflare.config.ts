import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

export default defineConfig({
  accountId: "11b18af70bc54c752398dd88f56ec708",
  worker: defineWorker({
    name: "audacity-indexer",
    entrypoint: "src/worker.ts",
    compatibilityDate: "2026-11-30",
    compatibilityFlags: ["nodejs_compat"],
    // Workers Paid: default is 30s, but make the budget explicit so the Worker
    // cannot inherit the 10ms Free-plan limit it was first deployed with.
    limits: { cpuMs: 300000 },
    observability: {
      enabled: true,
      logs: { enabled: true, invocationLogs: true },
    },
    triggers: [triggers.scheduled({ schedule: "*/1 * * * *" })],
    env: {
      HYPERDRIVE: bindings.hyperdrive({ id: "3ab6ddc108d74b72988d22fbb7ace9d4" }),
      STELLAR_RPC_URL: bindings.text(process.env.STELLAR_RPC_URL ?? "https://soroban-testnet.stellar.org"),
      STELLAR_NETWORK_PASSPHRASE: bindings.text(process.env.STELLAR_NETWORK_PASSPHRASE ?? "Test SDF Network ; September 2015"),
      OPS_ADDRESS: bindings.text(process.env.OPS_ADDRESS ?? ""),
      REGISTRY_ADDRESS: bindings.text(process.env.REGISTRY_ADDRESS ?? ""),
      FACTORY_ADDRESS: bindings.text(process.env.FACTORY_ADDRESS ?? ""),
      POOL_1_ADDRESS: bindings.text(process.env.POOL_1_ADDRESS ?? ""),
      POOL_2_ADDRESS: bindings.text(process.env.POOL_2_ADDRESS ?? ""),
      INGEST_SECRET: bindings.secret(),
    },
  }),
});
