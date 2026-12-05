import test from 'node:test';
import assert from 'node:assert/strict';
import { NATIVE_USDC } from './liquidity.mjs';
import { amountAtUsd, checkQuote, comparisonPools, formatAtoms, quoteSale } from './sale-quote.mjs';

const pool = comparisonPools[0];
const fixture = (amount = '1600000000') => ({
  swapMode: 'ExactIn', inputMint: pool.inputMint, outputMint: NATIVE_USDC,
  inAmount: amount, outAmount: '98192345', contextSlot: 2000,
  routePlan: [{ percent: 100, swapInfo: {
    ammKey: pool.address, inputMint: pool.inputMint, outputMint: NATIVE_USDC,
    inAmount: amount, outAmount: '98192345', updateContextSlot: '1998',
  } }],
});

test('rounds USD input down to the on-chain unit and formats USDC precisely', () => {
  assert.equal(amountAtUsd(100, '61.5', 9), '1626016260');
  assert.equal(amountAtUsd(1000, '61.5', 9), '16260162601');
  assert.equal(formatAtoms('98192345', 6), '98.192345');
  assert.throws(() => amountAtUsd(100, '0', 9), /zero/);
  assert.throws(() => amountAtUsd(100, '0.000000000000000001', 9), /range/);
});

test('rejects other pools, split routes, inconsistent mints, and stale slots', () => {
  assert.deepEqual(checkQuote(fixture(), pool, '1600000000', 2005), { usdc: '98.192345', slot: 2000 });
  const badPool = fixture();
  badPool.routePlan[0].swapInfo.ammKey = comparisonPools[1].address;
  assert.throws(() => checkQuote(badPool, pool, '1600000000', 2005), /exact pool/);
  const split = fixture();
  split.routePlan[0].bps = 5000;
  assert.throws(() => checkQuote(split, pool, '1600000000', 2005), /exact pool/);
  const badMint = fixture();
  badMint.routePlan[0].swapInfo.outputMint = pool.inputMint;
  assert.throws(() => checkQuote(badMint, pool, '1600000000', 2005), /inconsistent/);
  assert.throws(() => checkQuote(fixture(), pool, '1600000000', 2200), /recent/);
  const stalePool = fixture();
  stalePool.routePlan[0].swapInfo.updateContextSlot = '1000';
  assert.throws(() => checkQuote(stalePool, pool, '1600000000', 2005), /recent/);
  const futurePool = fixture();
  futurePool.routePlan[0].swapInfo.updateContextSlot = '100000000';
  assert.throws(() => checkQuote(futurePool, pool, '1600000000', 2005), /recent/);
  futurePool.contextSlot = 100000000;
  assert.throws(() => checkQuote(futurePool, pool, '1600000000', 2005), /recent/);
});

test('quotes both amounts using read-only calls and keeps a successful partial result', async () => {
  const calls = [];
  const fetcher = async (target, options) => {
    const url = new URL(target);
    calls.push([url.hostname, url.pathname]);
    if (url.hostname === 'api.geckoterminal.com') return Response.json({ data: { attributes: { token_prices: { [pool.inputMint]: '62.5' } } } });
    if (url.hostname === 'api.mainnet-beta.solana.com') {
      assert.equal(JSON.parse(options.body).method, 'getTokenSupply');
      return Response.json({ result: { context: { slot: 2000 }, value: { decimals: 9 } } });
    }
    assert.equal(options.method, undefined);
    assert.equal(url.searchParams.get('onlyDirectRoutes'), 'true');
    assert.equal(url.searchParams.get('dexes'), 'Whirlpool');
    const amount = url.searchParams.get('amount');
    if (amount === '16000000000') return new Response(null, { status: 429 });
    return Response.json(fixture(amount));
  };
  const result = await quoteSale(pool, { fetcher });
  assert.equal(result.cases[0].inputAmount, '1.6');
  assert.equal(result.cases[0].usdc, '98.192345');
  assert.match(result.cases[1].unavailable, /rate limit/);
  assert.deepEqual(calls.slice(2), [['api.jup.ag', '/swap/v1/quote'], ['api.jup.ag', '/swap/v1/quote']]);
});
