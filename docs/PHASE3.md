# Phase 3 — apps (status)

Four Next.js 16 apps share `packages/ui` (page shell, cards, tables, badges, Varial wallet provider and unsigned-XDR action helper). None holds a signing key: every onchain action goes API build → wallet sign → API submit.

| App | Port | What works |
| --- | --- | --- |
| `apps/public` | 3000 | Pool list, originator track record, recent invoices |
| `apps/admin` | 3011 | Ops queue, invoice list, pause/unpause, close epoch, mark late/default, post repayment |
| `apps/originator` | 3012 | KYC-aware invoice list, document SHA-256 registration, onchain register and fund. Registry address is fetched from `GET /config`; pool choice is a labelled `<select>` built from `GET /pools`. |
| `apps/investor` | 3013 | KYC check, epoch history, deposit/withdraw/cancel requests |

All four were built and rendered against the live local API during implementation.

## Remaining

- Admin batch whitelist and parameter editing.
- Varial happy-path E2E on a real wallet (P3.6); current verification is build + server-render against live API data.
- Audit findings (P3.7).
- Real SEP-41 token movement and the testnet acceptance dry run are Phase 4 work.
