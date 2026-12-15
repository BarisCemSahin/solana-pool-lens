# Solana Pool Lens

**Last by reported USD. First by native USDC.** At 21:34 UTC on December 15, one Orca SOL/USDC pool held **93.96%** of the native USDC in our 20-pool sample. It accounted for only **0.024%** of the combined dollar valuation. The two rankings answer different questions.

[Replay the exact result](https://bariscemsahin.github.io/solana-pool-lens/?snapshot=dec15) · [Explore the latest measurements](https://bariscemsahin.github.io/solana-pool-lens/) · [Watch the 2:11 walkthrough](https://youtu.be/pbHodkriu7Q)

![A highlighted SOL/USDC pool connects rank 20 by valuation with rank 1 by balance](explorer.png)

## Check the finding in 30 seconds

1. Open **Dec 15** in USDC pools. The highlighted pool on Orca had a reported value of $13,893,462.11 across both assets, and 1,975,349.78 native USDC. Select **Verify mints** to inspect the exact addresses in Solscan.
2. Switch to **Top USD**. The GRAM/USDC pool at the top of that ranking held 31,259.38 USDC. Choose **Scatter** to compare magnitudes. The two axes are logarithmic.
3. Select **Ranks CSV** to check the calculations. Nineteen of the 20 addresses have different ranks, and only two appear in both top-five lists. **Export finding** creates a dated PNG. A replay link preserves the measurement and pool. A Latest link shows new data as it becomes available.

The Dec 15 replay uses [the published CoinGecko capture](https://github.com/BarisCemSahin/solana-pool-lens/blob/89d0e54a728eaafc9c1ec1a5cb1611cc4c83239c/latest.json), mirrored in [dec15.json](dec15.json). [A regression test](ranks.test.mjs) checks the file hash, both rankings, the top-five overlap and the two shares. No API key, wallet, deposit or signature is required to reproduce it.

### Scope and limitations

- The sample is the first page of USDC pools returned by CoinGecko on Dec 5. It is a fixed set of addresses. This finding applies only to that sample at the stated time.
- We rank unique pools with **both** a valuation and a native USDC balance, highest first. Ties share a rank. A tie across fifth place hides the overlap count. Zero is a measurement. Missing values are excluded. The table filter does not change the rankings.
- For the selected pool, USD share divides its reported value by the sum of reported values across these matched addresses. USDC share uses the sum of USDC units across the same addresses. The table’s separate all-pool USD share includes every available valuation, including pools without USDC.
- A two-sided valuation can be dominated by the price of a thinly traded asset. The USDC balance is one side of a pool and may be concentrated outside the current trading range. Neither figure predicts the proceeds of a sale. Tickers are provider labels and can be reused by unrelated mints.

## Explore a different question

Select **Dec 5**, **Dec 15** or **Latest** for a tracked group. Try INUX for a pool without a USDC side. Paste a Solana mint to explore its first page of pools via GeckoTerminal and DEX Screener. **Save baseline** stores the mint, observation time, addresses and measurements in this browser’s local storage. On a later visit, changes use only shared addresses with measurements on both dates. **Forget baseline** removes the saved copy. Shared links omit private baselines.

## How live data works

The authenticated [CoinGecko API](https://www.coingecko.com/en/api/) capture in `data/coingecko.json` fixes the USDC, INUX and SOL pool addresses for the December 5 comparison. For those addresses, [GitHub Actions](https://github.com/BarisCemSahin/solana-pool-lens/actions/workflows/pools.yml) calls the [CoinGecko multi-pool endpoint](https://docs.coingecko.com/demo/reference/pools-addresses) with `include_composition=true`. It verifies the address and both mints against the baseline before publishing [USD reserves and native USDC balances](https://raw.githubusercontent.com/BarisCemSahin/solana-pool-lens/refs/heads/codex/pool-data/latest.json) on a separate data branch. December 5 balances came from DEX Screener, so provider differences can affect the comparison.

The collection window runs through December 22, 2026 in Istanbul. Runs are scheduled every 15 minutes and may be delayed. A missing or invalid group, or one older than 45 minutes, falls back to [GeckoTerminal](https://www.geckoterminal.com/) and [DEX Screener](https://dexscreener.com/). Custom mint lookups use these two services and have no historical baseline. The Dec 15 replay stays available independently of the feed.

The page checks for new data every 90 seconds while visible. UTC times record successful fetches. Provider caches and update times can differ. Only addresses with a balance on both dates enter the percentage change. A missing balance appears as a dash. If GeckoTerminal fails, the page labels the last successful measurement or saved snapshot. If DEX Screener fails, current valuations remain available. Open **Raw provider valuation** for timestamps and source links.

## Run locally

Use Node.js 22 or newer. No dependencies or keys are required for the explorer.

```sh
node --test
node serve.mjs
```

Open `http://127.0.0.1:8765/?snapshot=dec15` for the video result. Use `/?snapshot=coingecko` to start with the authenticated December 5 snapshot, `/?snapshot=sample` for the earlier GeckoTerminal capture or `/?quotes=recorded` to replay the hosted quote examples.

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

Queries target Solana on-chain DEX pools and match the exact mint on either side of each pair. Shares cover the first page of pools returned, and reserves missing from the payload do not count toward the denominator. Pool reserve is the value of both sides of the pair. A single observation cannot establish a transfer between pools or measure trade execution.

The secondary [DEX Screener endpoint](https://docs.dexscreener.com/api/reference) reports token balances by pool address. Only the [native Solana USDC mint listed by Circle](https://developers.circle.com/stablecoins/usdc-contract-addresses) counts. The dashboard labels both sources and their capture times. The USDC count and USD reserve remain separate even when they differ substantially. For example, a concentrated pool can hold more of one token, and an unreliable token price can magnify dollar-valued totals.

### Demo media

- [English walkthrough](https://youtu.be/pbHodkriu7Q) covers the two rankings, mint verification, the fixed replay, the latest feed, custom baselines, recorded quotes and sharing.
- [Desktop explorer](explorer.png), [mobile view](mobile.png) and [the exported SOL/USDC chart](finding.png) show the same December 15 measurement.
- [Recorded quote example](demo/screenshots/03-sale-estimate.png) shows the separate SOL/USDC sale estimate.

The explorer, matched rankings, replay, chart export and exact-pool quote comparison were built during the December 2026 Long Tail build window.
