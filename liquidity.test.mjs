import test from 'node:test';
import assert from 'node:assert/strict';
import { NATIVE_USDC, summarizePools } from './liquidity.mjs';

const mint = 'A'.repeat(32);
const date = '2026-12-05T00:00:00Z';
const pool = (letter, reserve, base = mint, created = '2026-12-04T00:00:00Z') => ({
  attributes: { address: letter.repeat(32), reserve_in_usd: reserve, pool_created_at: created },
  relationships: { base_token: { data: { id: `solana_${base}` } }, dex: { data: { id: 'test-dex' } } },
});

test('sorts and calculates shares across usable observed reserves', () => {
  const summary = summarizePools(mint, [pool('B', '25'), pool('C', '75'), pool('D', null)], date);
  assert.equal(summary.totalUsd, 100);
  assert.equal(summary.dominantShare, 0.75);
  assert.equal(summary.pools[0].ageDays, 1);
  assert.equal(summary.validPoolCount, 2);
  assert.equal(summary.missingReserveCount, 1);
  assert.deepEqual(summary.pools.map(candidate => candidate.share), [0.75, 0.25, null]);
});

test('deduplicates addresses and counts pools where the mint is on the quote side', () => {
  const quote = pool('D', '40', 'C'.repeat(32));
  quote.relationships.quote_token = { data: { id: `solana_${mint}` } };
  const summary = summarizePools(mint, [pool('B', '20'), pool('B', '20'), pool('C', '90', 'D'.repeat(32)), quote], date);
  assert.equal(summary.totalUsd, 60);
  assert.equal(summary.pools.length, 2);
});

test('keeps missing reserves separate from zero and rejects future pool age', () => {
  const missing = summarizePools(mint, [pool('B', '-1'), pool('C', ''), pool('D', 'Infinity')], date);
  assert.equal(missing.totalUsd, null);
  assert.equal(missing.missingReserveCount, 3);
  const empty = summarizePools(mint, [pool('B', '0', mint, '2027-01-01')], date);
  assert.equal(empty.totalUsd, 0);
  assert.equal(empty.dominantShare, null);
  assert.equal(empty.pools[0].ageDays, null);
});

test('reports native USDC separately and ignores mismatched pools and token symbols', () => {
  const record = pool('B', '8000000000');
  const unmatched = pool('C', '100');
  const wrongMint = pool('D', '15');
  for (const candidate of [record, unmatched, wrongMint]) {
    candidate.relationships.quote_token = { data: { id: `solana_${NATIVE_USDC}` } };
  }
  const pair = { chainId: 'solana', pairAddress: record.attributes.address, baseToken: { address: mint }, quoteToken: { address: NATIVE_USDC }, liquidity: { quote: 120 } };
  const spoof = { ...pair, pairAddress: unmatched.attributes.address, quoteToken: { address: mint, symbol: 'USDC' } };
  const mismatchedPair = { ...pair, pairAddress: wrongMint.attributes.address, baseToken: { address: 'F'.repeat(32) } };
  const summary = summarizePools(mint, [record, unmatched, wrongMint], date, [pair, spoof, mismatchedPair]);
  assert.equal(summary.totalUsd, 8000000115);
  assert.equal(summary.usdcTotal, 120);
  assert.equal(summary.usdcPoolCount, 1);
  assert.equal(summary.pools[1].reportedUsdc, null);
  assert.equal(summary.pools[2].reportedUsdc, null);
});
