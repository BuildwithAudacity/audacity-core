# Custom domain setup — audacitydao.com

## Status

- Zone `audacitydao.com` created in the **trucki** Cloudflare account.
- Zone ID: `5154fa52283b4dfb55e3a1c0d9b12ded`
- Status: **active** — nameservers were changed at Namecheap and Cloudflare activated the zone.
- Registrar: Namecheap. Do **not** transfer the domain; DNS is now hosted by Cloudflare.
- All five custom domains are attached and the apps/API have been redeployed onto them.

## Step 1 — you do this at Namecheap

1. Log in to Namecheap → **Domain List** → **Manage** next to `audacitydao.com`.
2. Open the **DNS** tab.
3. Under **Nameservers**, select **Custom DNS**.
4. Replace the existing nameservers with:

   ```text
   dexter.ns.cloudflare.com
   linda.ns.cloudflare.com
   ```

5. Save. Do not add or remove DNS records at Namecheap after this — Cloudflare becomes the DNS host.

Activation normally takes a few minutes, sometimes a few hours.

**Email was preserved:** Cloudflare did not auto-import the Namecheap records, so I added the
three Zoho MX records manually in the Cloudflare zone:

- `mx.zoho.com` priority 10
- `mx2.zoho.com` priority 20
- `mx3.zoho.com` priority 10

Before switching nameservers, click **SHOW MORE** in Namecheap's Host Records and check for
TXT records (SPF, DKIM, DMARC). I retrieved the full values from Namecheap's authoritative
DNS and added them to Cloudflare:

- `@` TXT `zoho-verification=zb46499047.zmverify.zoho.com`
- `@` TXT `v=spf1 include:zohomail.com ~all`
- `zmail._domainkey` TXT — full Zoho DKIM public key
- `_vercel` TXT — three Vercel domain-verification values for the legacy app/www/root records

Cloudflare now holds 3 MX + 6 TXT records. The legacy A/CNAME records were intentionally not
recreated: the new app subdomains will be attached directly to Workers.

## Step 2 — I verify activation

Once you confirm the change, I'll run:

```sh
cf zones get 5154fa52283b4dfb55e3a1c0d9b12ded
```

We want `"status": "active"` and `"paused": false`.

## Step 3 — planned hostnames

| Purpose | Hostname | Worker |
| --- | --- | --- |
| Investor (main demo) | `investor.audacitydao.com` | `audacity-investor` |
| Public | `public.audacitydao.com` | `audacity-public` |
| Originator | `originator.audacitydao.com` | `audacity-originator` |
| Admin | `admin.audacitydao.com` | `audacity-admin` |
| API | `api.audacitydao.com` | `audacity-api` |

You can change the names before I attach them.

## Step 4 — what I'll change after activation

1. Attach each custom domain to its Worker.
2. Update build variables in `infra/env/deploy.env`:
   - `API_URL=https://api.audacitydao.com`
   - `NEXT_PUBLIC_API_URL=https://api.audacitydao.com`
   - `NEXT_PUBLIC_PUBLIC_URL`, `NEXT_PUBLIC_ORIGINATOR_URL`,
     `NEXT_PUBLIC_ADMIN_URL`, `NEXT_PUBLIC_INVESTOR_URL`
3. Redeploy the API Worker and all four frontend Workers.
4. Verify HTTPS and all live links.
5. Update `docs/DEMO-HANDOFF.md` and `docs/DEPLOYMENT.md` with the new URLs.

## Step 5 — you update Persona

After the API is live on the new domain, change the webhook URL in the Persona dashboard from:

```text
https://api.audacitydao.com/kyc/webhook
```

to:

```text
https://api.audacitydao.com/kyc/webhook
```

Until that is done, new KYC results will stop arriving.
