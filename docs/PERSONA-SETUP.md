# Persona sandbox KYC — setup guide

The app already has the full flow wired. Three values are missing. Once they are set,
**Verify identity** will open a real Persona hosted flow and the webhook will update the
wallet's KYC status in our database.

Use the **Sandbox** environment. Testnet is not production, and you must not use real
identity documents.

## 1. What we need

| Value | Where it goes | What it is |
| --- | --- | --- |
| `PERSONA_API_KEY` | Worker secret | Sandbox API key, starts with `persona_sandbox_…` |
| `PERSONA_TEMPLATE_ID` | Worker secret | Inquiry template ID, starts with `itmpl_…` |
| `PERSONA_WEBHOOK_SECRET` | Worker secret | Webhook signing secret, starts with `wbhsec_…` |

`KYC_WEBHOOK_SECRET` is our own legacy fallback secret. Leave it empty; Persona's signed
webhook takes precedence.

## 2. Get the three values

### API key

1. Sign in to the [Persona Dashboard](https://withpersona.com/dashboard) and select **Sandbox**.
2. Go to **API → API Keys**.
3. A sandbox key is created automatically when you sign up. Copy it, or click **Create API key**.
4. It must have `inquiry.write` (create inquiries); `inquiry.read` is useful for debugging.
   Sandbox keys start with `persona_sandbox_`.

### Inquiry template ID

1. In the Sandbox dashboard, add the **KYC** solution/template if it is not already there.
2. Go to **Inquiries → Templates** and open the KYC template.
3. Copy its **ID** — it starts with `itmpl_…`.
4. **Publish and deploy a version to Sandbox.** Publishing alone is not enough. If the template
   has only a draft, click **Publish**. Then open the template's **···** menu →
   **Deployment Manager**, select a published version, select the **Sandbox** environment and
   click **Deploy**. (You can also choose Sandbox in the *Deploy this version (optional)*
   field when publishing, to do both in one step.) Without this, `/kyc/start` fails with
   "Inquiry template is not deployed to this environment".

Our API calls `POST https://api.withpersona.com/api/v1/inquiries` with:

```json
{ "data": { "attributes": {
  "inquiry-template-id": "itmpl_…",
  "reference-id": "G…WALLET_ADDRESS"
} } }
```

The **wallet address is the reference ID**. Do not change this field — the webhook uses it to
map the Persona result back to the investor's wallet.

### Webhook secret and endpoint

1. Go to **Webhooks → Webhooks** in the Sandbox dashboard.
2. Add this endpoint URL:

   ```text
   https://audacity-api.trucki.workers.dev/kyc/webhook
   ```

3. Enable these events: `inquiry.completed`, `inquiry.approved`, `inquiry.declined`,
   `inquiry.failed`. (`inquiry.started` is harmless but ignored.)
4. After saving, click the eye icon on the webhook to reveal and copy its **signing secret**
   (`wbhsec_…`). That is `PERSONA_WEBHOOK_SECRET`.

Our endpoint verifies the `Persona-Signature` header as `HMAC-SHA256(secret, "t.rawBody")` and
maps `approved`/`completed` → `passed`, `declined`/`failed` → `failed`.

## 3. Put the values into `deploy.env`

`infra/env/deploy.env` is gitignored. Fill in the existing empty lines:

```dotenv
PERSONA_API_KEY=persona_sandbox_…
PERSONA_WEBHOOK_SECRET=wbhsec_…
PERSONA_TEMPLATE_ID=itmpl_…
```

Do **not** commit this file. Share the values with the teammate through a secure channel,
not in chat or screenshots.

## 4. Redeploy the API Worker

The values are declared as Worker secrets in `services/api/cloudflare.config.ts`, so they must
be deployed with `--secrets-file`:

```sh
SECRET_FILE=/private/var/folders/xw/8tm4w9ds2fnf3xrcqk8d5fsr0000gn/T/opencode/audacity-secrets.env
: > "$SECRET_FILE"
for k in KYC_WEBHOOK_SECRET PERSONA_API_KEY PERSONA_WEBHOOK_SECRET PERSONA_TEMPLATE_ID; do
  v=$(grep "^$k=" /Users/blessed/WebstormProjects/trucki/infra/env/deploy.env | cut -d= -f2- | sed 's/^"//;s/"$//')
  printf '%s=%s\n' "$k" "$v" >> "$SECRET_FILE"
done

cd services/api
ENV_FILE=/Users/blessed/WebstormProjects/trucki/infra/env/deploy.env
node --env-file="$ENV_FILE" -e \
  "const {spawnSync}=require('node:child_process');const r=spawnSync('cf',['deploy','--secrets-file',process.argv[1]],{stdio:'inherit'});process.exit(r.status??1)" \
  "$SECRET_FILE"
```

## 5. Test the flow

1. Start an inquiry for a wallet that is **not** already KYC-passed:

   ```sh
   curl -X POST https://audacity-api.trucki.workers.dev/kyc/start \
     -H 'content-type: application/json' \
     -d '{"wallet":"GBV6R4DW42L3KVFRU5HRTFPTETH4ESBAUURIAWZRANE3QTN32ASZW6PF"}'
   ```

   Expect `201` with `providerRef` (`inq_…`) and a `url` like
   `https://inquiry.withpersona.com/verify?inquiry-id=inq_…`.

2. Open the `url` in a browser. In Sandbox, use Persona's sample data — **no real personal
   information** — and keep **Pass verifications** enabled.

3. Confirm the status in our API:

   ```sh
   curl https://audacity-api.trucki.workers.dev/kyc/GBV6R4DW42L3KVFRU5HRTFPTETH4ESBAUURIAWZRANE3QTN32ASZW6PF
   ```

   Expect `{"status":"passed", ...}`. Refresh the investor app to see the updated next step.

4. Ops must also whitelist that wallet in the Admin app. KYC **and** the pool allowlist are
   both required before a deposit succeeds.

## 6. Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| `/kyc/start` returns `503 KYC provider is not configured` | `PERSONA_API_KEY` or `PERSONA_TEMPLATE_ID` missing from the Worker; redeploy with the secrets file. |
| `/kyc/start` returns `502` with `Inquiry template is not deployed to this environment` | Template is published but no version is deployed to Sandbox. Use the template's **Deployment Manager** and deploy a version to Sandbox. No API redeploy is needed. |
| `/kyc/start` returns `502` with another Persona error | Wrong key, wrong template ID, or template not published. Test the same call in Persona's API reference "Try it". |
| Webhook returns `401 invalid Persona signature` | Wrong `PERSONA_WEBHOOK_SECRET`, or the endpoint URL is not the one whose secret you copied. |
| Inquiry completed but our KYC status stays `pending` | Webhook not enabled for `inquiry.completed`/`inquiry.approved`, or the inquiry lacked a `reference-id` equal to the wallet address. |
| Status is `failed` | The sandbox "Pass verifications" toggle was off, or you enabled `inquiry.declined`/`inquiry.failed`. |
| Investor still cannot invest | Wallet is KYC-passed but not whitelisted on the pool. Whitelist it in Admin → *Whitelist wallets that passed KYC*. |

Note: `investor-1` is already seeded as `passed` and whitelisted, so the demo works without
Persona. Persona is needed only to prove a **new** wallet can complete identity verification.
