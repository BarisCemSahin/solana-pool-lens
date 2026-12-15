import { SOLANA_MINT, NATIVE_USDC, summarizePools } from './liquidity.mjs';

const gecko = 'https://api.geckoterminal.com/api/v2/networks/solana';
const screener = 'https://api.dexscreener.com/latest/dex/pairs/solana';
export const UPDATE_MS = 90_000;

async function read(url, signal, fetcher) {
  const response = await fetcher(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(8500)]),
    cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer'
  });
  if (!response.ok) throw new Error(response.status === 429 ? 'Rate limit reached' : 'Source unavailable');
  return response.json();
}

// The tracked set stays fixed so that a change in rank cannot masquerade as a balance change.
export async function fetchPools(mint, baseline, signal, fetcher = fetch) {
  if (!SOLANA_MINT.test(mint) || baseline && baseline.mint !== mint) throw new Error('Invalid mint');
  const tracked = baseline && new Set(summarizePools(mint, baseline.records, baseline.observedAt).pools.map(p => p.address));
  const url = tracked ? gecko + '/pools/multi/' + [...tracked].join(',') : gecko + '/tokens/' + mint + '/pools?page=1';
  const { data } = await read(url, signal, fetcher);
  if (!Array.isArray(data)) throw new Error('Invalid response');
  const observedAt = new Date().toISOString();
  const records = data.filter(r => r?.attributes && (!tracked || tracked.has(r.attributes.address)));
  const { pools } = summarizePools(mint, records, observedAt);
  if (!pools.length) throw new Error('No matching pools returned');
  const addresses = pools.filter(p => p.hasUsdc).map(p => p.address);
  let comparison = null;
  if (addresses.length) {
    const pairUrl = screener + '/' + addresses.join(',');
    try {
      const { pairs } = await read(pairUrl, signal, fetcher);
      if (Array.isArray(pairs)) comparison = {url:pairUrl, records:pairs.filter(Boolean), observedAt:new Date().toISOString()};
    } catch {
      signal.throwIfAborted();
    }
  }
  return { mint, url, records, observedAt, comparison };
}

export function comparePools(token, baseline) {
  const summarize = item => summarizePools(item.mint, item.records, item.observedAt, item.comparison?.records);
  const stats = summarize(token);
  const prior = baseline && summarize(baseline);
  const history = new Map(prior?.pools.map(p => [p.address,p]));
  const peers = stats.pools.filter(p => p.reportedUsdc !== null && history.get(p.address)?.reportedUsdc != null);
  const sum = get => peers.reduce((total, p) => total + get(p).reportedUsdc, 0);
  return {
    ...stats, history, peers:peers.length,
    pairedUsdc:peers.length ? sum(p => p) : null,
    priorUsdc:peers.length ? sum(p => history.get(p.address)) : null
  };
}

export function change(current, previous) {
  if (current == null || !(previous > 0)) return null;
  return (current - previous) / previous;
}

export function logAxis(values) {
  const positive = values.filter(n => Number.isFinite(n) && n > 0);
  if (!positive.length) return null;
  const low = Math.floor(Math.log10(Math.min(...positive)));
  const high = Math.max(low + 1, Math.ceil(Math.log10(Math.max(...positive))));
  const step = Math.ceil((high - low) / 4);
  const ticks = [];
  for (let i = low; i <= high; i += step) ticks.push(10 ** i);
  return { ticks, pos: v => (Math.log10(v) - low) / (high - low) * 100 };
}
export { NATIVE_USDC, SOLANA_MINT };
