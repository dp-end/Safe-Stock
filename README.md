# Canlı Rezerv Kanıtı

Live proof-of-reserves on Monad: an exchange's on-chain reserves are checked against its committed liabilities every block. Built at Monad Blitz.

**Live:** https://canli-rezerv-kaniti.vercel.app

## Contracts (Monad testnet, chain 10143)

| Contract | Address |
| --- | --- |
| ReserveMonitor | [`0xEBe5867008021DbE1F16dBbe88F683B48cA47AF6`](https://testnet.monadvision.com/address/0xEBe5867008021DbE1F16dBbe88F683B48cA47AF6) |
| MockUSDC (tUSDC) | [`0xB89Ef791408Af1106851173Ba18197b0C8eAD7B1`](https://testnet.monadvision.com/address/0xB89Ef791408Af1106851173Ba18197b0C8eAD7B1) |

Both contracts are verified on Sourcify (exact match).

- Reserve wallets: cold `0x837aCC27BC2c4DfD0356876169D3291F966a89F2` (800,000 tUSDC) and hot `0x9C7BA9c2c1dA02A271906e94F556B3A97852364b` (200,000 tUSDC)
- Exchange (the only address allowed to commit liabilities): `0x800531EA989905bEE01C6B0a8E36a58Dd611816A`
- Silence threshold: 50 blocks (about 15 seconds at ~0.3 s per block)
