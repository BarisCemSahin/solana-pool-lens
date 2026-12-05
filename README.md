# Solana Pool Lens

Solana Pool Lens compares the dollar-denominated reserve reported for a pool with its reported native USDC balance. It contrasts a multi-pool USDC snapshot with a mint for which the source returned one pool. It groups by Solana mint and deduplicates pool addresses. Usage needs neither a wallet nor a deposit.

[Open the public demo](https://bariscemsahin.github.io/solana-pool-lens/) to explore the CoinGecko snapshot and replay the recorded Orca and Raydium quotes. The local server can request fresh quotes.

## Run the prototype

From this folder, start a local server and open `http://127.0.0.1:8765/`.

```sh
node serve.mjs
```

The default view uses a fixed Solana snapshot fetched from the authenticated CoinGecko Demo API on December 5, 2026. It shows native USDC, wrapped SOL, and a long-tail mint. The independently reported USDC balances come from DEX Screener. Browsing the snapshot makes no live API requests. Open `/?snapshot=sample` to replay the earlier GeckoTerminal snapshot shown in the demo video.

## Estimate a sale

Choose a pool and request both quotes. The three SOL/USDC examples cover Orca Whirlpool, Raydium CLMM, and Raydium AMM. The menu also includes supported native-USDC pools in the selected snapshot. GeckoTerminal’s token price translates $100 and $1,000 into input units, using the mint precision from Solana RPC. A Jupiter quote is displayed only when its entire route goes through the selected pool, the mints and input size match the request, and any reported pool slot is within the checked slot range. The router can return another pool even when the DEX is filtered, so an exact pool can show no verified quote. The output is an estimate at quote time, excluding network fees. The UI shows that time and expires the estimates after 30 seconds.

The endpoint reads public prices and mint info and fetches quotes. It never requests a transaction, wallet address, or signature. If Jupiter requires a key, set `JUPITER_API_KEY` in the server environment or start it with `node --env-file=.env serve.mjs`. The key stays on the local server.

## Capture your own snapshot

```sh
node capture.mjs EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v
```

Open `http://127.0.0.1:8765/?snapshot=local`. Collect up to three mints per command. The command writes the complete snapshot after all requests succeed. Run `node --test` to check the aggregation rules.

For an authenticated capture, copy `.env.example` to `.env` and set `COINGECKO_DEMO_API_KEY` for a free Demo key or `COINGECKO_PRO_API_KEY` for a hackathon Analyst key. If both are set, the Analyst key is used. Keep `.env` private.

```sh
node --env-file=.env capture.mjs --require-coingecko EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v So11111111111111111111111111111111111111112
```

The verification flag requires a key and at least one matching pool per requested mint. A successful run writes the snapshot labelled **CoinGecko API**. Open `/?snapshot=local` on the running demo to see it.

### How CoinGecko API is used

The collector uses [Top Pools by Token Address](https://docs.coingecko.com/demo/reference/top-pools-contract-address) to read pool addresses, creation times, and `reserve_in_usd`. A Demo key uses the CoinGecko Demo endpoint. An Analyst key uses the [CoinGecko Pro endpoint](https://docs.coingecko.com/reference/top-pools-contract-address). With neither key, the standard capture uses GeckoTerminal’s public endpoint, which also supplied the bundled snapshots. The key stays in the collector’s HTTP request header. The browser and snapshot receive only the public pool fields.

### How Solana is used

Queries target Solana on-chain DEX pools and match the exact mint on either side of each pair. Shares cover the first page of pools returned, and reserves missing from the payload do not count toward the denominator. Pool reserve is the value of both sides of the pair. A snapshot does not measure past reserves, executable trade depth, or a transfer between pools.

The secondary [DEX Screener endpoint](https://docs.dexscreener.com/api/reference) reports token balances by pool address. Only the [native Solana USDC mint listed by Circle](https://developers.circle.com/stablecoins/usdc-contract-addresses) counts. The dashboard labels both sources and their capture times. The USDC count and USD reserve remain separate even when they differ substantially. For example, a concentrated pool can hold more of one token, and an unreliable token price can magnify dollar-valued totals.

### Demo media

- [90-second demo](demo/Solana-Pool-Lens-CoinGecko-Demo.mp4) shows the authenticated CoinGecko snapshot and compares read-only Orca and Raydium quotes for the same SOL input. The quoted USDC comes from Jupiter and the USD input amount comes from a separate GeckoTerminal reference.
- [Native USDC and pool coverage](demo/screenshots/01-native-usdc.png) shows the authenticated CoinGecko multi-pool sample.
- [One long-tail pool](demo/screenshots/02-long-tail-pool.png) shows the reported reserve and whether the sample has a native USDC pair.
- [Orca sale estimates](demo/screenshots/03-sale-estimate.png) records a separate browser run showing the $100 and $1,000 reference sizes.
- [Raydium sale estimates](demo/screenshots/04-raydium-estimate.png) shows the same reference sizes and SOL inputs from that run.

The dashboard, mint matching and exact-pool quote comparison were built during the December 2026 Long Tail build window.
