import { writeFile } from 'node:fs/promises';
import { SOLANA_MINT, summarizePools } from './liquidity.mjs';

const args = process.argv.slice(2);
const requireCoinGecko = args.includes('--require-coingecko');
const mints = [...new Set(args.filter(arg => arg !== '--require-coingecko'))];
if (!mints.length || mints.length > 3 || mints.some(mint => !SOLANA_MINT.test(mint))) {
  console.error('Usage: node capture.mjs [--require-coingecko] <Solana mint> [Solana mint] [Solana mint]');
  process.exit(2);
}

const analystKey = process.env.COINGECKO_PRO_API_KEY?.trim();
const demoKey = process.env.COINGECKO_DEMO_API_KEY?.trim();
const usesCoinGecko = Boolean(analystKey || demoKey);
if (requireCoinGecko && !usesCoinGecko) {
  console.error('Set COINGECKO_DEMO_API_KEY or COINGECKO_PRO_API_KEY before verifying CoinGecko.');
  process.exit(2);
}
const baseUrl = analystKey ? 'https://pro-api.coingecko.com/api/v3/onchain'
  : demoKey ? 'https://api.coingecko.com/api/v3/onchain' : 'https://api.geckoterminal.com/api/v2';
const headers = analystKey ? { 'x-cg-pro-api-key': analystKey }
  : demoKey ? { 'x-cg-demo-api-key': demoKey } : {};
const tokens = [];

async function captureUsdcSide(pools) {
  const addresses = pools.filter(pool => pool.hasUsdc).map(pool => pool.address);
  if (!addresses.length) return null;
  const url = `https://api.dexscreener.com/latest/dex/pairs/solana/${addresses.join(',')}`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { pairs } = await response.json();
    if (!Array.isArray(pairs)) throw new Error('no matched pool data');
    const records = pairs.map(pair => {
      const { chainId, pairAddress, baseToken, quoteToken, liquidity } = pair;
      return { chainId, pairAddress, baseToken, quoteToken, liquidity };
    });
    return { url, observedAt: new Date().toISOString(), records };
  } catch (error) {
    console.warn(`DEX Screener comparison unavailable: ${error.message}`);
    return null;
  }
}

try {
  for (const mint of mints) {
    const url = `${baseUrl}/networks/solana/tokens/${mint}/pools?page=1`;
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
    if (!response.ok) {
      const advice = response.status === 429 ? ' Wait for the rate limit to reset.' : '';
      throw new Error(`Pool source returned HTTP ${response.status}.${advice}`);
    }
    const { data } = await response.json();
    if (!Array.isArray(data)) throw new Error('Malformed pool response');
    const observedAt = new Date().toISOString();
    const { pools } = summarizePools(mint, data, observedAt);
    // Preserve only the public fields used by the dashboard.
    const accepted = new Set(pools.map(pool => pool.address));
    const tokenId = `solana_${mint}`;
    const records = data.filter(record => {
      const { base_token, quote_token } = record.relationships ?? {};
      return [base_token?.data?.id, quote_token?.data?.id].includes(tokenId) && accepted.delete(record.attributes?.address);
    }).map(record => {
      const { address, name, reserve_in_usd, pool_created_at } = record.attributes;
      const { base_token, quote_token, dex } = record.relationships;
      return { attributes: { address, name, reserve_in_usd, pool_created_at }, relationships: { base_token, quote_token, dex } };
    });
    if (requireCoinGecko && !records.length) throw new Error('CoinGecko returned no pools matching the requested mint.');
    tokens.push({ mint, observedAt, url, records, comparison: await captureUsdcSide(pools) });
  }
  const snapshot = { network: 'solana', source: usesCoinGecko ? 'CoinGecko API' : 'GeckoTerminal by CoinGecko', tokens };
  await writeFile(new URL('./data/local.json', import.meta.url), `${JSON.stringify(snapshot, null, 2)}\n`);
  console.log(`Saved ${tokens.length} token snapshots to data/local.json`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
