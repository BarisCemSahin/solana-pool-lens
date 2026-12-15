import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fetchPools, comparePools, change, logAxis } from './live.mjs';

const {tokens} = JSON.parse(await readFile(new URL('./data/coingecko.json', import.meta.url)));
const [base, single] = tokens;
const gram = base.records.find(r => r.attributes.name === 'GRAM / USDC');
const pair = base.comparison.records.find(r => r.pairAddress === gram.attributes.address);
const signal = new AbortController().signal;
const ok = result => ({ok:true, json:async () => result});

test('a missing pair cannot create a false withdrawal in a matched comparison', async () => {
  const requests = [];
  const now = await fetchPools(base.mint, base, signal, async (url, options) => {
    assert.equal(options.credentials, 'omit');
    requests.push(url);
    if (requests.length === 1) return ok({data:[gram, gram, single.records[0]]});
    return ok({pairs:[{...pair, liquidity:{...pair.liquidity,quote:17526}}]});
  });
  assert.equal(requests[0].split('/').pop().split(',').length,20);
  assert.ok(requests[1].endsWith('/'+gram.attributes.address));
  const result = comparePools(now,base);
  assert.equal(result.pools.length,1);
  assert.equal(result.peers,1);
  assert.equal(result.priorUsdc,35052);
  assert.equal(change(result.pairedUsdc,result.priorUsdc),-0.5);
  assert.equal(change(7,0),null);
  assert.equal(change(null,7),null);
});

test('a secondary outage preserves the valuation and marks balances unknown', async () => {
  const now = await fetchPools(base.mint, base, signal, async url =>
    url.includes('geckoterminal') ? ok({data:[gram]}) : {ok:false,status:429});
  const result = comparePools(now, base);
  assert.ok(result.totalUsd > 0);
  assert.equal(result.peers,0);
  assert.equal(result.pairedUsdc,null);
  assert.equal(result.usdcTotal,null);
});

test('custom mint requests use the first page and skip unrelated USDC lookups', async () => {
  let count = 0;
  const token = await fetchPools(single.mint, null, signal, async url => {
    count++;
    assert.ok(url.endsWith('/tokens/'+single.mint+'/pools?page=1'));
    return ok({data:single.records});
  });
  assert.equal(count,1);
  assert.equal(comparePools(token,null).history.size,0);
});

test('invalid, mismatched and unavailable primary responses cannot be labelled live', async () => {
  await assert.rejects(fetchPools('invalid', null, signal), /Invalid mint/);
  await assert.rejects(fetchPools(single.mint,base,signal), /Invalid mint/);
  await assert.rejects(fetchPools(base.mint,base,signal,async()=>ok({data:single.records})), /No matching/);
  await assert.rejects(fetchPools(base.mint,base,signal,async()=>({ok:false,status:429})), /Rate limit/);
});

test('log scales ignore missing, zero and negative values and work for a single value', () => {
  assert.equal(logAxis([null,0,-1]),null);
  assert.ok(Number.isFinite(logAxis([1]).pos(1)));
  assert.equal(logAxis([1,100]).pos(10),50);
});
