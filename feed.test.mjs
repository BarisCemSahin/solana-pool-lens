import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { collect, decode, scheduled } from './feed.mjs';
import { comparePools } from './live.mjs';

const [group] = JSON.parse(await readFile(new URL('./data/coingecko.json', import.meta.url))).tokens;
const gram = group.records.find(r => r.attributes.name === 'GRAM / USDC');
const address = gram.attributes.address;
const response = data => ({ok:true,json:async()=>({data})});
const row = {...gram,attributes:{...gram.attributes,quote_token_balance:'123.4',base_token_balance:'999'}};

test('CoinGecko composition is matched by mint, and only public measurements leave the collector',async()=>{
  const entry = await collect(group,'test-key',async(url,options)=>{
    assert.equal(options.headers['x-cg-demo-api-key'],'test-key');
    assert.equal(options.redirect,'error');
    assert.equal(new URL(url).origin,'https://api.coingecko.com');
    assert.ok(url.endsWith('?include_composition=true'));
    return response([row]);
  });
  assert.deepEqual(entry.values[address],{usd:gram.attributes.reserve_in_usd,usdc:'123.4'});
  assert.equal(JSON.stringify(entry).includes('test-key'),false);
  const stats = comparePools(decode(group,entry),group);
  assert.equal(stats.pairedUsdc,123.4);
  assert.equal(stats.priorUsdc,35052);
  assert.equal(stats.peers,1);
});

test('missing, mismatched or expired measurements do not masquerade as fresh data',async()=>{
  await assert.rejects(collect(group,'test-key',async()=>response([{...row,relationships:{}}])),/No verified/);
  const entry = await collect(group,'test-key',async()=>response([row]));
  assert.equal(decode(group,entry,Date.now()+46*60000),null);
  assert.equal(decode(group,entry,Date.now()-120000),null);
  entry.values[address].usdc=null;
  assert.equal(decode(group,entry),null);
  entry.values[address].usdc='0';
  assert.equal(comparePools(decode(group,entry),group).pairedUsdc,0);
  const signal = new AbortController().signal;
  assert.equal(await scheduled(group,signal,async()=>({ok:false})),null);
  assert.equal(await scheduled(null,signal,()=>assert.fail()),null);
});
