# Addresses and explorer links (Stellar testnet)

All addresses below are **public keys and contract IDs**. Never put secret keys (`S…`) in this
file, in chat, or in screenshots.

## Network

| Item | Value |
| --- | --- |
| Network | Stellar Testnet |
| Passphrase | `Test SDF Network ; September 2015` |
| RPC | `https://soroban-testnet.stellar.org` |
| Explorer | `https://stellar.expert/explorer/testnet` |

Explorer URL patterns:

```text
Contract: https://stellar.expert/explorer/testnet/contract/<CONTRACT_ID>
Account:  https://stellar.expert/explorer/testnet/account/<PUBLIC_KEY>
Tx:       https://stellar.expert/explorer/testnet/tx/<TX_HASH>
```

## Live apps

| Service | URL |
| --- | --- |
| Root / Public | `https://audacitydao.com` or `https://www.audacitydao.com` |
| Investor (main demo) | `https://investor.audacitydao.com` |
| Public | `https://public.audacitydao.com` |
| Originator | `https://originator.audacitydao.com` |
| Admin | `https://admin.audacitydao.com` |
| API | `https://api.audacitydao.com` |
| API health | `https://api.audacitydao.com/health` |
| API config | `https://api.audacitydao.com/config` |

`GET /config` is the live source for the roles, pools and asset addresses below.

## Core contracts

| Name | Address | Explorer |
| --- | --- | --- |
| Registry | `CBZPY2NZQQ7S4HDPZ5U44VXZLUCTORCP4HN5O3ZPWPBT3H3JRKVKVUI7` | [view](https://stellar.expert/explorer/testnet/contract/CBZPY2NZQQ7S4HDPZ5U44VXZLUCTORCP4HN5O3ZPWPBT3H3JRKVKVUI7) |
| Factory (live `/config`) | `CDBWWFR6YLSZHB7YTI74C4NGS7J57SYDISLQYU5KAINSIQ4TD4CR3UO5` | [view](https://stellar.expert/explorer/testnet/contract/CDBWWFR6YLSZHB7YTI74C4NGS7J57SYDISLQYU5KAINSIQ4TD4CR3UO5) |
| Mock USDT contract | `CCKRP4L4UZV6ZHV7K3IJF6M2WQZKMOZS7OMCQFGT42CIETAOTEINL5S4` | [view](https://stellar.expert/explorer/testnet/contract/CCKRP4L4UZV6ZHV7K3IJF6M2WQZKMOZS7OMCQFGT42CIETAOTEINL5S4) |
| Second test asset contract | `CBM6DQBTYTPNCAHIKI7BRUXNZCTUOM2ED4P5627GU7MYFXH53KHEBQYH` | [view](https://stellar.expert/explorer/testnet/contract/CBM6DQBTYTPNCAHIKI7BRUXNZCTUOM2ED4P5627GU7MYFXH53KHEBQYH) |

## Pools and receipt tokens

| Pool | Contract | Asset | Vault tokens |
| --- | --- | --- | --- |
| Freight Pool I (active/default) | `CCZG4PSQAAXHBEJSPQWVXJ7SIK46WHL7WW6ZLW6CGSSW3LKQE3VF5CXA` ([view](https://stellar.expert/explorer/testnet/contract/CCZG4PSQAAXHBEJSPQWVXJ7SIK46WHL7WW6ZLW6CGSSW3LKQE3VF5CXA)) | Mock USDT | SR `CBKSM2EWJXJ2TGDMCIQRLWA4GAYCQ5O57OYGSQHEQE5THOMFLFFBLRS2` · JR `CDEN4P6BL5PLVV37ISHTJEUNTTRN6VURQHLRBNTHMTPEEKV6MJUQVGCQ` |
| Second asset pool (active) | `CCUGFH3SSJRNAEJYHOSPB7N7ZM6SH4XKBPC3MHBJSGUDZZHEUT4AWTV7` ([view](https://stellar.expert/explorer/testnet/contract/CCUGFH3SSJRNAEJYHOSPB7N7ZM6SH4XKBPC3MHBJSGUDZZHEUT4AWTV7)) | TESTUSD | SR `CBZPYSLGIJ5AKPFZZYZ3NG4E4FTTJZ5PWR4LNXTS5XGALZITSU4WBQQ2` |
| Freight Pool I (old, do not use) | `CDWG7TXTP4BCSOX4SMP6L7JYFHCPZPBJLRTXAZTKUSEK2L5OY42YD5VV` ([view](https://stellar.expert/explorer/testnet/contract/CDWG7TXTP4BCSOX4SMP6L7JYFHCPZPBJLRTXAZTKUSEK2L5OY42YD5VV)) | Mock USDT | historical data only |

`SR` = Senior Vault, `JR` = Junior Vault. Both are real Soroban token contracts. They are minted
to investor wallets at epoch close, not when a deposit is requested.

## Wallets (public keys only)

| Alias | Address | Role | Explorer |
| --- | --- | --- | --- |
| `admin-a` | `GD3HZAW56T42TC7XO4NB563Z4JUSJB6HHP6KP4VZE6GXDBJD5UPKPXVU` | Admin signer 1 | [view](https://stellar.expert/explorer/testnet/account/GD3HZAW56T42TC7XO4NB563Z4JUSJB6HHP6KP4VZE6GXDBJD5UPKPXVU) |
| `admin-b` | `GDQAYQJMKERI7PS5IRHE724SESCHTQ6BEFO7N2K6GYJMNYF7Z7KDXUTQ` | Admin signer 2 | [view](https://stellar.expert/explorer/testnet/account/GDQAYQJMKERI7PS5IRHE724SESCHTQ6BEFO7N2K6GYJMNYF7Z7KDXUTQ) |
| `admin-c` | `GC2YHEP3APEMNARKWJVN5YRFNF3GDHCKD5TNSO2UJFE6PHBI4YRGFNNV` | Admin signer 3 | [view](https://stellar.expert/explorer/testnet/account/GC2YHEP3APEMNARKWJVN5YRFNF3GDHCKD5TNSO2UJFE6PHBI4YRGFNNV) |
| `admin-multisig` | `GBSRDFQ7DQBNCAR4HXAM7FBQCSRE33HHKSRVFC5JF256XUACOW3SBBAG` | 2-of-3 admin account | [view](https://stellar.expert/explorer/testnet/account/GBSRDFQ7DQBNCAR4HXAM7FBQCSRE33HHKSRVFC5JF256XUACOW3SBBAG) |
| `ops` | `GB42CYCD6T3NBODLN2HSXZAYNBFOSGDXAHYANT33UUWVEFTEB5HODTPZ` | Ops / servicer | [view](https://stellar.expert/explorer/testnet/account/GB42CYCD6T3NBODLN2HSXZAYNBFOSGDXAHYANT33UUWVEFTEB5HODTPZ) |
| `keeper` | `GB4ZMP7SLDC2LNM3JLHCEVXN5SUWZTMZJBBYR5LAVYWDVSEUTMHAOUEX` | Keeper | [view](https://stellar.expert/explorer/testnet/account/GB4ZMP7SLDC2LNM3JLHCEVXN5SUWZTMZJBBYR5LAVYWDVSEUTMHAOUEX) |
| `originator` | `GAIUDJPZAUIUK6TQ3URMIEOFH7YPK6APMYBK3SVF32C2OOUFNDQOLZQ2` | Trucker / SPV | [view](https://stellar.expert/explorer/testnet/account/GAIUDJPZAUIUK6TQ3URMIEOFH7YPK6APMYBK3SVF32C2OOUFNDQOLZQ2) |
| `investor-1` | `GBV6R4DW42L3KVFRU5HRTFPTETH4ESBAUURIAWZRANE3QTN32ASZW6PF` | Main demo investor | [view](https://stellar.expert/explorer/testnet/account/GBV6R4DW42L3KVFRU5HRTFPTETH4ESBAUURIAWZRANE3QTN32ASZW6PF) |
| `investor-2` | `GBZPB2TRQNDAHHKTXD55OHO5RJF5CPIOAEMZ3BOQQR32NZXLIKM3FFES` | Secondary investor | [view](https://stellar.expert/explorer/testnet/account/GBZPB2TRQNDAHHKTXD55OHO5RJF5CPIOAEMZ3BOQQR32NZXLIKM3FFES) |
| `deployer` | `GCY6EF7MNV5EBRXB5CNIASO3ZNBZ43AGNXOEHWTMQOIB2XMMSAIO2BN7` | Deployment payer | [view](https://stellar.expert/explorer/testnet/account/GCY6EF7MNV5EBRXB5CNIASO3ZNBZ43AGNXOEHWTMQOIB2XMMSAIO2BN7) |
| `issuer-a` | `GAP5RLPQY6SXW2VDB6PHGK63QTMZEPYEGHF4DW2NP5PVN73TBZDESEXV` | Mock USDT issuer | [view](https://stellar.expert/explorer/testnet/account/GAP5RLPQY6SXW2VDB6PHGK63QTMZEPYEGHF4DW2NP5PVN73TBZDESEXV) |
| `issuer-b` | `GCAKL3UXVXJYV7TLIOUFA3QRQYNEA3DBFA6KQSM5EE57DXEBRNV47XON` | TESTUSD issuer | [view](https://stellar.expert/explorer/testnet/account/GCAKL3UXVXJYV7TLIOUFA3QRQYNEA3DBFA6KQSM5EE57DXEBRNV47XON) |
| New test wallet | `GDW3V5Q64SDQ7EU6XXZDXXOMZGFXIFJI6RMRYKRZ6VIAQPQ7NENE6CKV` | KYC passed + whitelisted; needs trustline + mint | [view](https://stellar.expert/explorer/testnet/account/GDW3V5Q64SDQ7EU6XXZDXXOMZGFXIFJI6RMRYKRZ6VIAQPQ7NENE6CKV) |

## How to check things onchain

- **Contract exists / activity**: open the contract link, then check *History* and *Events*.
- **An account holds mock USDT**: open the account link. If MOCKUSDT is missing, the SAC
  trustline has not been created. A SAC `balance` call returns 0/error until then.
- **A transaction succeeded**: open the tx link from the app's *View transaction* message.
- **Receipt tokens**: the SR/JR contract links in *Your share tokens* open the token contracts.
- **Whitelist state**: our API exposes
  `GET /whitelist?pool=<POOL>&wallet=<WALLET>` and reads the contract storage directly.

## Key historical transactions

| Event | Tx / link |
| --- | --- |
| 2-of-3 admin configured | [47f487a1…](https://stellar.expert/explorer/testnet/tx/47f487a16da0a0fd8e4cdb6846c82e8e13c4b34d01376ed2aea9fce089f93ea6) |
| Mock USDT asset deployed | `2ec8155b…` |
| TESTUSD asset deployed | `88d2fd3a…` |
| Assets added to factory | `65db3cd5…`, `ad9ff519…` |
| Pools created | `03c32c28…`, `5d298374…` |

See `docs/TESTNET-DEPLOYMENT.md` for the full deployment runbook.
