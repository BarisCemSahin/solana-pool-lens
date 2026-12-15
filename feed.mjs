import { NATIVE_USDC, SOLANA_MINT, summarizePools } from './liquidity.mjs';

const endpoint = 'https://api.coingecko.com/api/v3/onchain/networks/solana/pools/multi/';
const feed = 'https://raw.githubusercontent.com/BarisCemSahin/solana-pool-lens/refs/heads/codex/pool-data/latest.json';
const sides = ['base_token','quote_token'];
const id = (row, side) => row.relationships?.[side]?.data?.id;
const decimal = x => typeof x === 'string' && /^\d+(\.\d+)?$/.test(x) && Number.isFinite(Number(x));

// Run only in the collector. Return just the metrics used by the explorer.
export async function collect(group, key, request = fetch) {
  if (!key) throw new Error('Missing CoinGecko Demo key');
  const original = new Map(group.records.map(r => [r.attributes.address, r]));
  const addresses = [...original.keys()];
  if (!addresses.length || addresses.length > 30 || !addresses.every(a => SOLANA_MINT.test(a))) {
    throw new Error('Invalid pool list');
  }
  const response = await request(endpoint + addresses.join(',') + '?include_composition=true', {
    headers: {'x-cg-demo-api-key':key}, redirect:'error', signal:AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error('CoinGecko HTTP ' + response.status);
  const {data} = await response.json();
  const values = {};
  for (const row of data) {
    const a = row?.attributes;
    const ref = original.get(a?.address);
    if (!ref || !sides.every(side => id(row,side) && id(row,side) === id(ref,side))) continue;
    if (!decimal(a.reserve_in_usd)) continue;
    const side = sides.find(s => id(row,s) === 'solana_' + NATIVE_USDC);
    const amount = a[side + '_balance'];
    values[a.address] = {usd:a.reserve_in_usd, usdc:side && decimal(amount) ? amount : null};
  }
  if (!Object.keys(values).length) throw new Error('No verified pool valuations');
  return {observedAt:new Date().toISOString(),values};
}

export function decode(group, entry, now = Date.now()) {
  const age = now - Date.parse(entry?.observedAt);
  if (!Number.isFinite(age) || age < -60000 || age > 45*60000) return null;
  const records = [], pairs = [];
  for (const row of group.records) {
    const address = row.attributes.address;
    const point = entry.values?.[address];
    if (!decimal(point?.usd)) continue;
    records.push({...row,attributes:{...row.attributes,reserve_in_usd:point.usd}});
    const [base,quote] = sides.map(s => id(row,s).slice(7));
    if (decimal(point.usdc) && [base,quote].includes(NATIVE_USDC)) {
      const side = base === NATIVE_USDC ? 'base' : 'quote';
      pairs.push({pairAddress:address,chainId:'solana',baseToken:{address:base},
        quoteToken:{address:quote},liquidity:{[side]:Number(point.usdc)}});
    }
  }
  if (!records.length) return null;
  const stats = summarizePools(group.mint,records,entry.observedAt,pairs);
  if (!stats.validPoolCount || (stats.pools.some(p => p.hasUsdc) && !stats.usdcPoolCount)) return null;
  return {mint:group.mint,records,observedAt:entry.observedAt,url:feed,direct:true,
    comparison:{records:pairs,observedAt:entry.observedAt,url:'https://docs.coingecko.com/demo/reference/pools-addresses'}};
}

export async function scheduled(group, signal, request = fetch) {
  if (!group) return null;
  try {
    const response = await request(feed,{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',
      signal:AbortSignal.any([signal,AbortSignal.timeout(3500)])});
    if (response.ok) return decode(group,(await response.json())[group.mint]);
  } catch {
    signal.throwIfAborted();
  }
  return null;
}
