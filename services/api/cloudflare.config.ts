import { bindings, defineConfig, defineWorker } from "cf/config";

const text = (name: string) => bindings.text(process.env[name] ?? "");

export default defineConfig({
  accountId: "11b18af70bc54c752398dd88f56ec708",
  worker: defineWorker({
    name: "audacity-api",
    entrypoint: "src/worker.ts",
    compatibilityDate: "2026-11-30",
    compatibilityFlags: ["nodejs_compat", "global_fetch_strictly_public"],
    domains: ["api.audacitydao.com"],
    env: {
      HYPERDRIVE: bindings.hyperdrive({ id: "3ab6ddc108d74b72988d22fbb7ace9d4" }),
      STELLAR_RPC_URL: text("STELLAR_RPC_URL"),
      STELLAR_NETWORK_PASSPHRASE: text("STELLAR_NETWORK_PASSPHRASE"),
      REGISTRY_ADDRESS: text("REGISTRY_ADDRESS"),
      FACTORY_ADDRESS: text("FACTORY_ADDRESS"),
      POOL_1_ADDRESS: text("POOL_1_ADDRESS"),
      POOL_2_ADDRESS: text("POOL_2_ADDRESS"),
      ORIGINATOR_ADDRESS: text("ORIGINATOR_ADDRESS"),
      OPS_ADDRESS: text("OPS_ADDRESS"),
      ADMIN_MULTISIG_ADDRESS: text("ADMIN_MULTISIG_ADDRESS"),
      KEEPER_ADDRESS: text("KEEPER_ADDRESS"),
      INVESTOR_1_ADDRESS: text("INVESTOR_1_ADDRESS"),
      INVESTOR_2_ADDRESS: text("INVESTOR_2_ADDRESS"),
      POOL_ASSET_ADDRESS: text("POOL_ASSET_ADDRESS"),
      SECOND_TEST_ASSET_ADDRESS: text("SECOND_TEST_ASSET_ADDRESS"),
      MIN_TENOR_DAYS: text("MIN_TENOR_DAYS"),
      MAX_TENOR_DAYS: text("MAX_TENOR_DAYS"),
      KYC_WEBHOOK_SECRET: bindings.secret(),
      PERSONA_API_KEY: bindings.secret(),
      PERSONA_WEBHOOK_SECRET: bindings.secret(),
      PERSONA_TEMPLATE_ID: bindings.secret(),
      INDEXER_INGEST_URL: text("INDEXER_INGEST_URL"),
      INDEXER_INGEST_SECRET: bindings.secret(),
      FAUCET_URL: text("FAUCET_URL"),
      FAUCET_SECRET: bindings.secret(),
    },
  }),
});
