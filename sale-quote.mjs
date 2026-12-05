import { NATIVE_USDC, SOLANA_MINT } from './liquidity.mjs';

const SOL = 'So11111111111111111111111111111111111111112';
const SOLANA_RPC = 'https://api.mainnet-beta.solana.com';
const JUPITER_QUOTE = 'https://api.jup.ag/swap/v1/quote';
const GECKOTERMINAL_PRICE = 'https://api.geckoterminal.com/api/v2/simple/networks/solana/token_price';
const MAX_SLOT_LAG = 150;
const MAX_U64 = 2n ** 64n - 1n;
export const QUOTE_LIFETIME_MS = 30_000;

const dexNames = new Map([
  ['orca', 'Whirlpool'], ['raydium', 'Raydium'], ['raydium-clmm', 'Raydium CLMM'],
  ['raydium-cpmm', 'Raydium CP'], ['meteora-dlmm', 'Meteora DLMM'],
]);

export const comparisonPools = [
  ['Orca Whirlpool', 'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE', 'Whirlpool'],
  ['Raydium CLMM', '3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv', 'Raydium CLMM'],
  ['Raydium AMM', '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2', 'Raydium'],
].map(([venue, address, dex]) => ({ address, name: `SOL / USDC · ${venue}`, inputMint: SOL, dex }));

export function salePoolForRecord(record) {
  const dex = dexNames.get(record.relationships?.dex?.data?.id);
  const base = record.relationships?.base_token?.data?.id;
  const quote = record.relationships?.quote_token?.data?.id;
  const usdc = `solana_${NATIVE_USDC}`;
  const other = base === usdc ? quote : quote === usdc ? base : undefined;
  const address = record.attributes?.address;
  if (!dex || !address || !SOLANA_MINT.test(address) || !other?.startsWith('solana_')) return null;
  const inputMint = other.slice('solana_'.length);
  if (!SOLANA_MINT.test(inputMint) || inputMint === NATIVE_USDC) return null;
  const name = record.attributes.name || address;
  return { address, name: `${name} · ${dex} · ${address.slice(0, 6)}…`, inputMint, dex };
}

export function amountAtUsd(usd, price, decimals) {
  if (!Number.isInteger(usd) || usd <= 0 || !Number.isInteger(decimals) || decimals < 0 || decimals > 18 ||
      typeof price !== 'string' || !/^\d{1,24}(\.\d{1,30})?$/.test(price)) throw new Error('USD reference price or token precision is unavailable.');
  const [whole, fractional = ''] = price.split('.');
  const priceUnits = BigInt(whole + fractional);
  if (priceUnits === 0n) throw new Error('USD reference price is zero.');
  const atoms = (BigInt(usd) * 10n ** BigInt(decimals + fractional.length)) / priceUnits;
  if (atoms < 1n || atoms > MAX_U64) throw new Error('The reference amount is outside the supported token range.');
  return atoms.toString();
}

export function formatAtoms(atoms, decimals) {
  const scaled = atoms.padStart(decimals + 1, '0');
  if (decimals === 0) return scaled;
  const fractional = scaled.slice(-decimals).replace(/0+$/, '');
  return `${scaled.slice(0, -decimals)}${fractional ? `.${fractional}` : ''}`;
}

export function checkQuote(quote, pool, amount, referenceSlot) {
  const leg = quote.routePlan?.[0];
  const swap = leg?.swapInfo;
  const fullRoute = leg?.bps != null ? leg.bps === 10000 : leg?.percent === 100;
  if (quote.routePlan?.length !== 1 || !swap || swap.ammKey !== pool.address ||
      !fullRoute) throw new Error('Jupiter did not return a single route through this exact pool.');
  if (quote.swapMode !== 'ExactIn' || quote.inputMint !== pool.inputMint || quote.outputMint !== NATIVE_USDC ||
      quote.inAmount !== amount || swap.inAmount !== amount || swap.inputMint !== pool.inputMint ||
      swap.outputMint !== NATIVE_USDC || swap.outAmount !== quote.outAmount ||
      typeof quote.outAmount !== 'string' || !/^[1-9]\d{0,19}$/.test(quote.outAmount) || BigInt(quote.outAmount) > MAX_U64) {
    throw new Error('Jupiter returned inconsistent token or amount data.');
  }
  const poolSlot = swap.updateContextSlot == null ? quote.contextSlot : Number(swap.updateContextSlot);
  if (!Number.isSafeInteger(referenceSlot) || referenceSlot <= 0 || !Number.isSafeInteger(quote.contextSlot) ||
      quote.contextSlot <= 0 || !Number.isSafeInteger(poolSlot) || poolSlot <= 0 ||
      Math.abs(referenceSlot - quote.contextSlot) > MAX_SLOT_LAG || Math.abs(referenceSlot - poolSlot) > MAX_SLOT_LAG ||
      Math.abs(quote.contextSlot - poolSlot) > MAX_SLOT_LAG) {
    throw new Error('The quote did not include a recent Solana slot.');
  }
  return { usdc: formatAtoms(quote.outAmount, 6), slot: quote.contextSlot };
}

async function json(fetcher, url, label, options = {}) {
  let response;
  try {
    response = await fetcher(url, { ...options, signal: AbortSignal.timeout(8000) });
  } catch {
    throw new Error(`${label} could not be reached. Try again shortly.`);
  }
  if (!response.ok) {
    if (response.status === 429) throw new Error(`${label} rate limit reached. Try again shortly.`);
    if (label === 'Jupiter' && response.status === 400) throw new Error('Jupiter returned no usable direct quote.');
    throw new Error(`${label} returned HTTP ${response.status}.`);
  }
  try {
    return await response.json();
  } catch {
    throw new Error(`${label} returned unreadable data.`);
  }
}

export async function quoteSale(pool, { fetcher = fetch, apiKey } = {}) {
  const mint = pool.inputMint;
  const [prices, supply] = await Promise.all([
    json(fetcher, `${GECKOTERMINAL_PRICE}/${mint}`, 'GeckoTerminal'),
    json(fetcher, SOLANA_RPC, 'Solana RPC', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTokenSupply', params: [mint, { commitment: 'confirmed' }] }),
    }),
  ]);
  const price = prices.data?.attributes?.token_prices?.[mint];
  const decimals = supply.result?.value?.decimals;
  const referenceSlot = supply.result?.context?.slot;
  const inputAt = new Date().toISOString();
  const cases = await Promise.all([100, 1000].map(async usd => {
    const amount = amountAtUsd(usd, price, decimals);
    const inputAmount = formatAtoms(amount, decimals);
    const params = new URLSearchParams({
      inputMint: mint, outputMint: NATIVE_USDC, amount, swapMode: 'ExactIn',
      slippageBps: '50', onlyDirectRoutes: 'true', dexes: pool.dex,
    });
    try {
      const headers = apiKey ? { 'x-api-key': apiKey } : {};
      const result = await json(fetcher, `${JUPITER_QUOTE}?${params}`, 'Jupiter', { headers });
      const quoted = checkQuote(result, pool, amount, referenceSlot);
      return { usd, inputAmount, ...quoted, quotedAt: new Date().toISOString() };
    } catch (error) {
      return { usd, inputAmount, unavailable: error.message };
    }
  }));
  return { pool: pool.address, inputMint: mint, outputMint: NATIVE_USDC, price, inputAt, cases };
}
