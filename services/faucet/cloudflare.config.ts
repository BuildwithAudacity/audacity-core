import { bindings, defineConfig, defineWorker } from "cf/config";

const text = (name: string) => bindings.text(process.env[name] ?? "");

export default defineConfig({
  accountId: "11b18af70bc54c752398dd88f56ec708",
  worker: defineWorker({
    name: "audacity-faucet",
    entrypoint: "src/worker.ts",
    compatibilityDate: "2026-11-30",
    compatibilityFlags: ["nodejs_compat"],
    workersDev: true,
    env: {
      HYPERDRIVE: bindings.hyperdrive({ id: "3ab6ddc108d74b72988d22fbb7ace9d4" }),
      ISSUER_SECRET: bindings.secret(),
      SECOND_ISSUER_SECRET: bindings.secret(),
      FAUCET_SECRET: bindings.secret(),
      STELLAR_RPC_URL: text("STELLAR_RPC_URL"),
      STELLAR_NETWORK_PASSPHRASE: text("STELLAR_NETWORK_PASSPHRASE"),
      POOL_ASSET_ADDRESS: text("POOL_ASSET_ADDRESS"),
      SECOND_TEST_ASSET_ADDRESS: text("SECOND_TEST_ASSET_ADDRESS"),
      TEST_MINT_AMOUNT: text("TEST_MINT_AMOUNT"),
    },
  }),
});
