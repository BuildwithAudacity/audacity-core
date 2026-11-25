# Glossary

> Source: [Claude artifact](https://claude.ai/artifact/LmUEMdRsvi6e1mnXeVow8F), tab "Glossary". Converted from the live document.

Plain-language meanings for the terms in the [PRD](./PRD.md), each with an everyday comparison. The four groups run from the people involved to the tech underneath.

## People and roles

| Term | What it means here | Think of it like |
| --- | --- | --- |
| Originator | The company that finds invoices, checks them, puts them into a pool, chases payment, and holds the first-loss slice. AudaCity for the pilot; lenders like Vendorcredit or Finceptive later. | An estate agent who finds tenants, collects the rent, and puts down their own deposit as a guarantee |
| Seller | The business that did the work and sells its unpaid invoice for cash now. Trucki in the pilot. | A worker taking a salary advance |
| Shipper | The company that owes the invoice (also called the obligor or debtor). Its ability to pay is the real risk in every pool. | The employer who pays salaries at month end |
| Servicer | Whoever does the day-to-day collecting: reminders, calls, matching payments. Usually the originator; AudaCity ops in the pilot. | A property manager collecting rent for a landlord |
| Investor | Someone who puts USDT into the senior tranche for a fixed yield. | A depositor in a fixed-term savings account |
| Admin | AudaCity's multisig that sets up pools and rules. No single person can act alone. | A company bank account that needs two signatures |
| Ops | AudaCity's team that whitelists wallets, verifies invoices, posts rates and repayments, and closes epochs. | The back office of a bank branch |
| SPV | A separate company that legally owns the pool's invoices, so they're safe if the originator goes bust. | A locked box with its own owner, separate from yours |

## Money and structure

| Term | What it means here | Think of it like |
| --- | --- | --- |
| Receivable | Money someone owes you for work you've already done. An unpaid invoice is a receivable. | An IOU in your drawer |
| Invoice factoring | Selling an unpaid invoice to a funder, who pays most of it now and collects from the shipper later. | Selling your IOU to someone at a small discount |
| Invoice discounting | Borrowing against an invoice while still owning it and collecting it yourself. | Pawning the IOU instead of selling it |
| Face value | The full amount the shipper owes on the invoice. | The number written on the IOU |
| Advance rate | The share of face value paid to the seller upfront, usually 80 to 90%. | A salary advance of 85% of your pay |
| Holdback | The part of face value kept back until the shipper pays, then returned minus fees. It absorbs late or short payments first. | A caution deposit on a rented flat |
| Discount fee | What the pool earns for the days its money is out on an invoice. | Interest on a short loan |
| True sale | The invoice legally moves from the seller to the SPV, so the seller's creditors can't touch it. | Selling a car and signing over the papers, not just lending the keys |
| Notice of assignment | A letter telling the shipper to pay the pool's account instead of the seller's. Without it, paying the seller still counts. | Telling a tenant the house has a new landlord |
| Recourse | If the shipper doesn't pay, the seller must buy the invoice back or swap in a good one. | A guarantor on a loan |
| oABS | Onchain asset-backed security: a pool of invoices, split into tranches, with records onchain. | A regular ABS, with the books open to anyone |
| Eligibility criteria | Rules an invoice must pass to enter a pool: approved shipper, max tenor, confirmed, not financed elsewhere. | Entry requirements at a bank's loan desk |
| Concentration cap | The most of a pool that can sit with one shipper. | Not putting all your eggs in one basket |
| FX rate | The NGN/USDT rate ops fixes when verifying an invoice. | The rate on a bureau de change board that morning |

## Pool mechanics

| Term | What it means here | Think of it like |
| --- | --- | --- |
| Pool | One portfolio of invoices with its own rules, cash and investors. Freight Pool I is the first. | One mutual fund |
| Vault | The smart contract side of a pool: you deposit the pool asset and get shares back. Each pool has two, one per tranche. | Buying units in a mutual fund |
| Shares | Tokens showing your slice of a vault. | Units in that fund |
| Share price | Vault value divided by shares. Rises as invoices pay, falls on write-downs. | A fund's unit price |
| Pool value | Cash plus money out on performing invoices plus income earned so far. Also called NAV. | The total worth of the fund |
| Tranche | A slice of the pool with its own risk and return. There are two: senior and junior. | Floors of a building in a flood: the ground floor gets wet first |
| Senior tranche | Paid first and earns a fixed target yield. This is what investors buy. | The top floor: last to flood |
| Junior tranche (first loss) | Paid last, takes losses first, keeps any income above the senior's yield. Held by the originator. | The ground floor: first to flood, but cheapest rent |
| Waterfall | The fixed order each repayment is split in: pool principal, pool income, fees, then holdback to the seller. | Pouring water into cups in a row: each fills before the next gets any |
| Epoch | A cycle, 30 days in the pilot. Deposits and withdrawals settle at its close. | A monthly settlement day |
| Request | A deposit or withdrawal queued until the next epoch close, because invoices can't be sold early. | Booking a withdrawal from a fixed deposit |
| Late | An invoice 30+ days past due. Too many late invoices pause new funding. | A rent payment that's overdue |
| Default | An invoice 90+ days past due. Its value is written down. | Giving up on the overdue rent |
| Write-down | Cutting the value of a defaulted invoice, which lowers junior's value first. | Marking a bad debt as lost in the books |
| Recovery | Money collected after a default, run back through the waterfall. | Getting some of the bad debt back later |
| Track record | Each originator's public history: funded, repaid, late and defaulted. | A credit report anyone can check |

## Tech and compliance

| Term | What it means here | Think of it like |
| --- | --- | --- |
| KYC | Identity checks on investors and originators, done in the app through a provider. | Opening a bank account with your ID |
| Whitelist | The list of wallets allowed to hold a pool's shares. Ops adds wallets after KYC passes. | A guest list at the door |
| Stellar | The blockchain the MVP runs on, built for payments. | The rails the trains run on |
| Soroban | Stellar's smart contract platform. Contracts are written in Rust. | The engine inside the train |
| SEP-41 | Stellar's standard for tokens, so any wallet or app can read them. | A standard plug socket |
| USDT / USDT0 | Tether's dollar stablecoin. USDT0 is how it reaches Stellar. | Digital dollars |
| Supported assets | The admin list of currencies a pool can use. USDT first; others added later. | The currencies a bank account can hold |
| Multisig | A wallet that needs several keys to sign. | A cheque needing two signatures |
| Doc hash | A fingerprint of the invoice files stored onchain. Change one letter and the fingerprint changes. | A wax seal on a letter |
| Indexer | A service that reads contract events and builds a database for the apps. | A clerk copying every bank slip into a ledger |
| Keeper | A scheduled job that marks invoices late or defaulted and keeps storage alive. | An alarm clock that also does the chores |
| TTL | How long Soroban keeps data before archiving it. Open invoices must be renewed. | A parking meter you keep topping up |
| Testnet / mainnet | Testnet is the practice network with fake money; mainnet is live with real money. | A driving range versus the real course |
| Audit | An outside security firm reviewing the contracts before real money goes in. | A building inspection before people move in |
