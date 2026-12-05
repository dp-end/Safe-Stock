# Canlı Rezerv Kanıtı

Live proof-of-reserves on Monad: an exchange's on-chain reserves are checked against its committed liabilities every block. Built at Monad Blitz.

**Live dashboard:** https://canli-rezerv-kaniti.vercel.app · **Check your account (phone):** https://canli-rezerv-kaniti.vercel.app/kontrol

![Dashboard: healthy](docs/screenshots/1-saglam.png)

## The problem

- **Thodex (April 2021):** the founder of a Turkish crypto exchange left the country and users could not reach their money. The indictment lists 2,027 complainants and a 356 million TL loss ([NTV](https://www.ntv.com.tr/turkiye/thodex-sorusturmasinda-588-magdur-sikayetci-oldu12-milyon-500-bin-lirama-el-konuldu,eCmj2Z8lq0ibIC8nrmynYQ)).
- **FTX (November 2022):** customer funds were used in secret and the exchange collapsed within a week.
- **Proof-of-reserves today** is a snapshot, usually published once a month. Between reports nobody knows what happens, a snapshot can be passed with borrowed money for one day, and the exchange publishes the report about itself.

## How it works

1. **Reserves, read by the contract.** The exchange registers its reserve wallets once. `ReserveMonitor` reads their token balances itself (`balanceOf`), so nobody has to trust the exchange for this number.
2. **Liabilities, committed as a Merkle sum tree.** Every ~6 s the exchange commits the root and the total of a Merkle sum tree of all user balances (`commitLiabilities`). Each node hashes both child sums separately:
   `leaf = keccak256(0x00, userHash, balance)`, `node = keccak256(0x01, leftHash, leftSum, rightHash, rightSum)`.
   User ids are salted, so no balance can be linked to a person on-chain.
3. **A status in every block.** `status()` / `snapshot()` return **healthy** (reserves ≥ liabilities), **under-reserved**, or **silent** (no commit for 50 blocks, about 15 s). `poke()` writes an `Alarm` event on-chain.
4. **"Param içeride mi?" (Is my money in there?)** A user receives only their own 10-step proof and verifies it with `verifyInclusion` straight from the phone: no wallet, no gas. A wrong balance, a wrong total or a missing user makes the proof fail; `dispute()` records a public complaint.

```mermaid
flowchart LR
  sim["Exchange simulator<br/>(laptop, every 20 blocks)"] -- commitLiabilities --> RM
  subgraph Monad testnet
    RM["ReserveMonitor<br/>root, total, status"] -- balanceOf --> T["MockUSDC<br/>cold 800k + hot 200k"]
  end
  web["Dashboard / and phone page /kontrol<br/>(browser, read-only)"] -- "snapshot(), verifyInclusion()" --> RM
  web -- operator buttons --> api["Vercel API routes<br/>(server-side keys)"]
  api -- "transfer 200k (escape / reset)" --> T
  api -- "poke()" --> RM
  web -- "GET /api/kanit (one proof)" --> api
```

## Why Monad

- **Speed:** measured on Monad testnet, 3,000 blocks took 905 s, about **0.3 s per block**. A shortfall shows up in the next block.
- **Cost:** a liabilities commit costs about 86k gas, roughly 0.009 MON, so the exchange can afford to report every few seconds. With 12 s blocks and Ethereum gas prices this is not practical, which is why reports there come once a month.
- **Composability:** the status lives on-chain. Another contract can read `status()` and pause withdrawals or lending automatically.

## Contracts (Monad testnet, chain 10143)

| Contract | Address |
| --- | --- |
| ReserveMonitor | [`0xEBe5867008021DbE1F16dBbe88F683B48cA47AF6`](https://testnet.monadvision.com/address/0xEBe5867008021DbE1F16dBbe88F683B48cA47AF6) |
| MockUSDC (tUSDC) | [`0xB89Ef791408Af1106851173Ba18197b0C8eAD7B1`](https://testnet.monadvision.com/address/0xB89Ef791408Af1106851173Ba18197b0C8eAD7B1) |

Both contracts are verified on Sourcify (exact match).

- Reserve wallets: cold `0x837aCC27BC2c4DfD0356876169D3291F966a89F2` (800,000 tUSDC) and hot `0x9C7BA9c2c1dA02A271906e94F556B3A97852364b` (200,000 tUSDC)
- Exchange (the only address allowed to commit liabilities): `0x800531EA989905bEE01C6B0a8E36a58Dd611816A`
- Silence threshold: 50 blocks (about 15 seconds at ~0.3 s per block)

## Repository layout

```
contracts/   Foundry: ReserveMonitor.sol, MockUSDC.sol, 20 tests, deploy script
web/         Next.js app (deployed on Vercel)
  app/              dashboard (/), phone page (/kontrol), API routes (kacis, sifirla, kanit)
  lib/tree.ts       Merkle sum tree, byte-for-byte the same hashing as the contract
  scripts/          gen-users, check-tree, exchange (simulator)
  data/users.json   1,000 demo users, 950,000 tUSDC in total
```

## Run it

```bash
# contracts
cd contracts
forge test                 # 20 tests, including the TypeScript/Solidity golden vector
cp .env.example .env       # fill in the keys and addresses, then:
forge script script/Deploy.s.sol --rpc-url monad_testnet --broadcast

# web
cd web
pnpm install
cp .env.example .env.local # contract addresses, server keys, OPERATOR_SECRET
pnpm check-tree            # TS tree == Solidity golden root, 1,000/1,000 proofs verify
pnpm exchange              # exchange simulator; Ctrl+C = the exchange goes silent
pnpm dev                   # http://localhost:3000 (operator buttons: /?op=<OPERATOR_SECRET>)
```

## Demo

1. Start the simulator (`pnpm exchange`): the dashboard is green at **105.26%**.
2. The audience scans the QR code and checks a random account on `/kontrol`: verified on-chain.
3. The operator types an amount and presses **Kurucu kaçıyor** (the founder runs): that much tUSDC leaves the cold wallet.
   - Up to 50,000 tUSDC the vault still covers the debt, so the dashboard stays green (30,000 → 102.10%).
   - Above that it turns red and an `Alarm` event is written on-chain (200,000 → **84.21%**, "Kasada 150.000 tUSDC eksik").
4. Stop the simulator: about 15 s later the dashboard turns orange, "silent".
5. **Sıfırla** moves everything in the escape wallet back for the next run.

| Alarm | Silent exchange | Phone check |
| --- | --- | --- |
| ![Alarm](docs/screenshots/2-alarm.png) | ![Silent](docs/screenshots/4-sessiz.png) | ![Phone check](docs/screenshots/3-telefon-dogrulama.png) |

## Limitations

- **Demo data:** `data/users.json` is generated and public in this repo. In a real exchange it is the private user database; each user would only receive their own proof.
- **Wallet ownership:** the exchange chooses its reserve wallets. Next step: each wallet registers itself (`msg.sender`), so another exchange's wallet cannot be claimed.
- **Disputes are a signal, not a proof.** Signed balance receipts from the exchange would make a missing user provable.
- **Crypto only:** bank (TL) reserves are not on-chain and cannot be proven this way.
- **The simulator runs on a laptop.** When it is off, the live dashboard shows "silent", which is the system working as designed.
- Testnet only, with a mock stablecoin.
