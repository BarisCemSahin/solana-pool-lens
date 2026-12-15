import { SOLANA_MINT } from './liquidity.mjs';
import { decode } from './feed.mjs';

export const replayUrl = 'https://raw.githubusercontent.com/BarisCemSahin/solana-pool-lens/89d0e54a728eaafc9c1ec1a5cb1611cc4c83239c/latest.json';
export function replay(group, tape) {
  const entry = tape?.[group.mint];
  if (!/^2026-12-15T21:34:5[45]\.\d{3}Z$/.test(entry?.observedAt)) return null;
  const token = decode(group, entry, Date.parse(entry.observedAt));
  return token && {...token, url:replayUrl, replay:true};
}

const measured = x => Number.isFinite(x) && x >= 0;

// Competition ranks: 1, 1, 3. Both orderings use the same distinct pool addresses.
export function ranking(pools) {
  const set = new Map();
  for (const p of pools) {
    if (p.hasUsdc && measured(p.reportedUsdc) && measured(p.reserveUsd) && !set.has(p.address)) {
      set.set(p.address,p);
    }
  }
  const all = [...set.values()];
  const order = (key) => [...all].sort((a,b) => b[key]-a[key] || a.address.localeCompare(b.address));
  const usd = order('reserveUsd'), usdc = order('reportedUsdc');
  const ranks = new Map(usd.map(p=>[p.address, {
    usd: 1 + usd.findIndex(v=>v.reserveUsd === p.reserveUsd),
    usdc: 1 + usdc.findIndex(v=>v.reportedUsdc === p.reportedUsdc)
  }]));
  const n = ranks.size;
  const leaders = new Set(usd.filter(p=>ranks.get(p.address).usd <= 5));
  const top = usdc.filter(p=>ranks.get(p.address).usdc <= 5);
  const overlap = n > 5 && leaders.size===5 && top.length===5
    ? top.filter(p=>leaders.has(p)).length : null;
  const moved = [...ranks.values()].filter(r=>r.usd!==r.usdc).length;
  const usdTotal=all.reduce((sum,p)=>sum+p.reserveUsd,0);
  const usdcTotal=all.reduce((sum,p)=>sum+p.reportedUsdc,0);
  for(const p of all) {
    const entry=ranks.get(p.address);
    entry.usdShare=usdTotal>0?p.reserveUsd/usdTotal:null;
    entry.usdcShare=usdcTotal>0?p.reportedUsdc/usdcTotal:null;
  }
  return {usd,usdc,ranks,n,overlap,moved,usdTotal,usdcTotal};
}
export function shareText(value) {
  if(value==null)return '—';
  if(value>0 && value<0.00001)return '<0.001%';
  return new Intl.NumberFormat('en',{style:'percent',maximumFractionDigits:value<0.01?3:2}).format(value);
}

export const localKey = mint => 'solana-pool-lens:baseline:v1:' + mint;
export function storeBaseline(mint, observedAt, pools) {
  if (!SOLANA_MINT.test(mint) || !Number.isFinite(Date.parse(observedAt))) throw Error('Invalid baseline');
  const entries = pools.filter(p=>SOLANA_MINT.test(p.address) &&
    (measured(p.reserveUsd) || measured(p.reportedUsdc))).map(p=>
      [p.address,measured(p.reserveUsd)?p.reserveUsd:null,measured(p.reportedUsdc)?p.reportedUsdc:null]);
  if (!entries.length || entries.length>100) throw Error('Invalid baseline');
  return JSON.stringify({mint,observedAt,entries});
}
export function getBaseline(mint, raw, now = Date.now()) {
  try {
    const b = JSON.parse(raw);
    const time = Date.parse(b.observedAt);
    if (b.mint!==mint || !SOLANA_MINT.test(mint) || !Number.isFinite(time) || time>now+60000 ||
      !Array.isArray(b.entries) || !b.entries.length || b.entries.length>100) return null;
    const history = new Map();
    for (const [address,reserveUsd,reportedUsdc] of b.entries) {
      if (!SOLANA_MINT.test(address) || history.has(address) ||
          (reserveUsd!==null && !measured(reserveUsd)) ||
          (reportedUsdc!==null && !measured(reportedUsdc))) return null;
      history.set(address,{address,reserveUsd,reportedUsdc});
    }
    return {observedAt:b.observedAt,history};
  } catch { return null; }
}

export function compareSaved(stats,saved) {
  const {history} = saved;
  const peers = stats.pools.filter(p=>measured(p.reportedUsdc) && measured(history.get(p.address)?.reportedUsdc));
  const sum = f => peers.length ? peers.reduce((n,p)=>n+f(p),0) : null;
  return {...stats, history, peers:peers.length, pairedUsdc:sum(p=>p.reportedUsdc),
    priorUsdc:sum(p=>history.get(p.address).reportedUsdc)};
}

function field(v) {
  const s = String(v??'').replace(/[\r\n\t]/g,' ');
  return '"' + (/^\s*[=+@-]/.test(s) ? "'" : '') + s.replaceAll('"','""') + '"';
}
export function rankCSV({usd,ranks,n}, {mint,observedAt,source,balanceAt}) {
  const rows=[['as_of_utc','balance_utc','source','collection_mint','pool_address','pool','dex',
    'matched_count','reported_usd_rank','native_usdc_rank','reported_usd','native_usdc','matched_usd_fraction','matched_usdc_fraction']];
  for(const p of usd) {
    const r=ranks.get(p.address);
    rows.push([observedAt,balanceAt,source,mint,p.address,p.name,p.dex,n,r.usd,r.usdc,p.reserveUsd,p.reportedUsdc,r.usdShare,r.usdcShare]);
  }
  return rows.map(row=>row.map(field).join(',')).join('\r\n')+'\r\n';
}

