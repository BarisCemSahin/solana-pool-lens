# Solana Pool Lens

**How much native USDC sits behind a pool’s reported dollar value?** On December 5, 2026, CoinGecko reported about $9.99 billion across both assets of one GRAM / USDC pool. DEX Screener reported 35,052 USDC at that address. Neither number tells you what a sale will return.

[Explore live pools](https://bariscemsahin.github.io/solana-pool-lens/) · [Reproduce the Dec 5 snapshot](https://bariscemsahin.github.io/solana-pool-lens/?snapshot=coingecko) · [Watch the live explorer demo (1:59)](https://youtu.be/O0nwgjUOFZU)

![Solana Pool Lens showing the GRAM pool, interactive logarithmic plot and matched balances](explorer.png)

## Try it

1. Select GRAM or another pool in the chart or table. **View Dec 5** shows the original CoinGecko measurement for that address. **Go live** fetches the latest available data.
2. Switch from USDC to INUX to see a long-tail sample with no native USDC side. Paste a different Solana mint to inspect its current first page of pools. Use **Copy view link** to share a particular pool.
3. Scroll to **Sale estimate** to compare recorded SOL / USDC quotes at the same slot. No wallet, deposit or signature is needed.

## How live data works

The authenticated [CoinGecko API](https://www.coingecko.com/en/api/) capture in `data/coingecko.json` fixes the USDC, INUX and SOL pool addresses for the December 5 comparison. For those addresses, [GitHub Actions](https://github.com/BarisCemSahin/solana-pool-lens/actions/workflows/pools.yml) calls the [CoinGecko multi-pool endpoint](https://docs.coingecko.com/demo/reference/pools-addresses) with `include_composition=true`. It verifies the address and both mints against the baseline before publishing [USD reserves and native USDC balances](https://raw.githubusercontent.com/BarisCemSahin/solana-pool-lens/refs/heads/codex/pool-data/latest.json) on a separate data branch. December 5 balances came from DEX Screener, so provider differences can affect the comparison.

The collection window runs through December 22, 2026 in Istanbul. Runs are scheduled every 15 minutes and may be delayed. A missing or invalid group, or one older than 45 minutes, falls back to [GeckoTerminal](https://www.geckoterminal.com/) and [DEX Screener](https://dexscreener.com/). Custom mint lookups use these two services and have no historical baseline. The video shows this fallback path before the scheduled feed was added.

The page checks for new data every 90 seconds while visible. UTC times record successful fetches. Provider caches and update times can differ. Only addresses with a balance on both dates enter the percentage change. A missing balance appears as a dash. If GeckoTerminal fails, the page labels the last successful measurement or saved snapshot. If DEX Screener fails, current valuations remain available. Open **Raw provider valuation** for timestamps and source links.

## Run locally

Use Node.js 22 or newer. No dependencies or keys are required for the explorer.

```sh
node --test
node serve.mjs
```

Open `http://127.0.0.1:8765/`. Use `/?snapshot=coingecko` to start with the authenticated December 5 snapshot, `/?snapshot=sample` for the earlier GeckoTerminal capture or `/?quotes=recorded` to replay the hosted quote examples.

## Estimate a sale

The public demo replays recorded Orca and Raydium quotes from December 5, 2026 at Solana slot 477721797. This example is independent of the pool selected in the explorer.

**On the local server**, choose a pool and request both quotes. The three SOL/USDC examples cover Orca Whirlpool, Raydium CLMM, and Raydium AMM. The menu also includes supported native-USDC pools in the selected snapshot. GeckoTerminal’s token price translates $100 and $1,000 into input units, using the mint precision from Solana RPC. A Jupiter quote is displayed only when its entire route goes through the selected pool, the mints and input size match the request, and any reported pool slot is within the checked slot range. The router can return another pool even when the DEX is filtered, so an exact pool can show no verified quote. The output is an estimate at quote time, excluding network fees. The UI shows that time and expires the estimates after 30 seconds.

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

The scheduled collector uses the repository secret `COINGECKO_DEMO_API_KEY`. The browser reads only the timestamped JSON. See [feed.mjs](feed.mjs) for the validation and [.github/workflows/pools.yml](.github/workflows/pools.yml) for the schedule. The original capture can be reproduced separately as described above.

The collector uses [Top Pools by Token Address](https://docs.coingecko.com/demo/reference/top-pools-contract-address) to read pool addresses, creation times, and `reserve_in_usd`. A Demo key uses the CoinGecko Demo endpoint. An Analyst key uses the [CoinGecko Pro endpoint](https://docs.coingecko.com/reference/top-pools-contract-address). With neither key, the standard capture uses GeckoTerminal’s public endpoint, which supplied the earlier sample. The key stays in the collector’s HTTP request header. The browser and snapshot receive only the public pool fields.

### How Solana is used

Queries target Solana on-chain DEX pools and match the exact mint on either side of each pair. Shares cover the first page of pools returned, and reserves missing from the payload do not count toward the denominator. Pool reserve is the value of both sides of the pair. A snapshot does not measure past reserves, executable trade depth, or a transfer between pools.

The secondary [DEX Screener endpoint](https://docs.dexscreener.com/api/reference) reports token balances by pool address. Only the [native Solana USDC mint listed by Circle](https://developers.circle.com/stablecoins/usdc-contract-addresses) counts. The dashboard labels both sources and their capture times. The USDC count and USD reserve remain separate even when they differ substantially. For example, a concentrated pool can hold more of one token, and an unreliable token price can magnify dollar-valued totals.

### Demo media

- [Live explorer walkthrough](https://youtu.be/O0nwgjUOFZU) compares the December 5 snapshot with December 15 data, sorts pools by USDC and valuation, looks up a mint and replays same-slot Jupiter quotes.
- [Original 90-second demo](demo/Solana-Pool-Lens-CoinGecko-Demo.mp4) shows the authenticated CoinGecko snapshot and compares read-only Orca and Raydium quotes for the same SOL input. The quoted USDC comes from Jupiter and the USD input amount comes from a separate GeckoTerminal reference.
- [Live desktop explorer](explorer.png) and [mobile view](mobile.png) show the updated interface and the matched comparison.
- [Orca sale estimates](demo/screenshots/03-sale-estimate.png) records a separate browser run showing the $100 and $1,000 reference sizes.
- [Raydium sale estimates](demo/screenshots/04-raydium-estimate.png) shows the same reference sizes and SOL inputs from that run.

The dashboard, mint matching and exact-pool quote comparison were built during the December 2026 Long Tail build window.
