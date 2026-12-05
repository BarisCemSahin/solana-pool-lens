export const SOLANA_MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const NATIVE_USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

function reserveAmount(value) {
  if (typeof value !== 'string' || !/^\d+(\.\d+)?$/.test(value)) return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

function usdcBalances(pairs) {
  const balances = new Map();
  for (const pair of pairs) {
    if (pair.chainId !== 'solana' || !SOLANA_MINT.test(pair.pairAddress)) continue;
    const baseIsUsdc = pair.baseToken?.address === NATIVE_USDC;
    const quoteIsUsdc = pair.quoteToken?.address === NATIVE_USDC;
    if (baseIsUsdc === quoteIsUsdc) continue;
    const otherMint = baseIsUsdc ? pair.quoteToken?.address : pair.baseToken?.address;
    const amount = baseIsUsdc ? pair.liquidity?.base : pair.liquidity?.quote;
    if (SOLANA_MINT.test(otherMint) && Number.isFinite(amount) && amount >= 0) {
      balances.set(pair.pairAddress, { otherTokenId: `solana_${otherMint}`, amount });
    }
  }
  return balances;
}

export function summarizePools(mint, records, observedAt, comparisonPairs = []) {
  if (!SOLANA_MINT.test(mint)) throw new Error('Invalid Solana mint');
  const timestamp = Date.parse(observedAt);
  if (!Number.isFinite(timestamp)) throw new Error('Invalid observation time');
  const addresses = new Set();
  const balances = usdcBalances(comparisonPairs);
  const pools = [];
  const tokenId = `solana_${mint}`;
  for (const record of records) {
    const attributes = record.attributes;
    const address = attributes?.address;
    const relations = record.relationships;
    const sides = [relations?.base_token?.data?.id, relations?.quote_token?.data?.id];
    if (!address || !SOLANA_MINT.test(address) || !sides.includes(tokenId) || addresses.has(address)) continue;
    addresses.add(address);
    const created = Date.parse(attributes.pool_created_at);
    const ageDays = Number.isFinite(created) && created <= timestamp ? (timestamp - created) / 86_400_000 : null;
    const hasUsdc = sides.includes(`solana_${NATIVE_USDC}`);
    const comparison = balances.get(address);
    pools.push({
      address,
      name: attributes.name || address,
      dex: relations.dex?.data?.id ?? 'Unknown',
      reserveUsd: reserveAmount(attributes.reserve_in_usd),
      hasUsdc,
      reportedUsdc: hasUsdc && comparison && sides.includes(comparison.otherTokenId) ? comparison.amount : null,
      ageDays,
    });
  }

  pools.sort((a, b) => (b.reserveUsd ?? -1) - (a.reserveUsd ?? -1));
  const covered = pools.filter(pool => pool.reserveUsd !== null);
  const corroborated = pools.filter(pool => pool.reportedUsdc !== null);
  const totalUsd = covered.reduce((sum, pool) => sum + pool.reserveUsd, 0);
  for (const pool of pools) {
    pool.share = pool.reserveUsd !== null && totalUsd > 0 ? pool.reserveUsd / totalUsd : null;
  }
  return {
    pools,
    validPoolCount: covered.length,
    missingReserveCount: pools.length - covered.length,
    usdcPoolCount: corroborated.length,
    usdcTotal: corroborated.length ? corroborated.reduce((sum, pool) => sum + pool.reportedUsdc, 0) : null,
    totalUsd: covered.length ? totalUsd : null,
    dominantShare: pools[0]?.share ?? null,
  };
}
