import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {comparePools} from './live.mjs';
import {ranking, rankCSV, replay, storeBaseline, getBaseline, compareSaved, shareText} from './ranks.mjs';

const file=await readFile(new URL('./dec15.json',import.meta.url));
const tape=JSON.parse(file);
const groups=JSON.parse(await readFile(new URL('./data/coingecko.json',import.meta.url))).tokens;
const [usdc,inux,sol]=groups;
const sample=replay(usdc,tape);
const stats=comparePools(sample,usdc);
const book=ranking(stats.pools);
const orca=book.usdc[0];

test('pinned Dec 15 tape reproduces the recording with public measurements only',()=>{
  assert.equal(createHash('sha256').update(file.toString().replaceAll('\r\n','\n')).digest('hex'),'99ebb1827d3a267fd2d9c6eaa2b920f80bd0e6189448532e43ffc742a56402f5');
  assert.equal(sample.observedAt,'2026-12-15T21:34:54.639Z');
  assert.equal(sample.replay,true);
  assert.equal(book.n,20);
  assert.equal(book.moved,19);
  assert.equal(book.overlap,2);
  assert.equal(orca.address,'Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE');
  const r=book.ranks.get(orca.address);
  assert.equal(r.usd,20);
  assert.equal(r.usdc,1);
  assert.equal(shareText(r.usdcShare),'93.96%');
  assert.equal(shareText(r.usdShare),'0.024%');
  assert.equal(orca.reportedUsdc,1975349.782638);
  assert.equal(orca.reserveUsd,13893462.1111);
  assert.equal(book.usd[0].name,'GRAM / USDC');
  assert.equal(book.ranks.get(book.usd[0].address).usdc,3);
  assert.equal(ranking(comparePools(replay(inux,tape)).pools).n,0);
  assert.equal(ranking(comparePools(replay(sol,tape)).pools).n,4);
  assert.equal(replay(usdc,{}),null);
  assert.equal(replay(usdc,{[usdc.mint]:{...tape[usdc.mint],observedAt:'2026-12-14T21:34:54.639Z'}}),null);
});

test('ranks use distinct addresses with two measured values, including zeros',()=>{
  const pools=stats.pools.slice(0,7).map((p,i)=>({...p,reportedUsdc:[7,7,5,4,3,3,0][i]}));
  const s=ranking([...pools,pools[0],{...stats.pools[7],reportedUsdc:null},
    {...stats.pools[8],reserveUsd:null},{...stats.pools[9],hasUsdc:false}]);
  assert.deepEqual(pools.map(p=>s.ranks.get(p.address).usdc),[1,1,3,4,5,5,7]);
  assert.equal(s.n,7);
  assert.equal(s.overlap,null);
  assert.equal(s.usdcTotal,29);
  assert.equal(s.ranks.get(pools[6].address).usdcShare,0);
  assert.equal(ranking([{...pools[6],reserveUsd:0}]).ranks.get(pools[6].address).usdShare,null);
  assert.equal(shareText(0.00000005),'<0.001%');
});
test('saved baseline never mixes mints, double counts or uses unpaired USDC',()=>{
  const raw=storeBaseline(usdc.mint,sample.observedAt,stats.pools.slice(0,3));
  const saved=getBaseline(usdc.mint,raw,Date.parse(sample.observedAt));
  assert.equal(saved.history.size,3);
  const changed={...stats,pools:[{...stats.pools[0],reportedUsdc:null},{...stats.pools[1],reportedUsdc:55},stats.pools[4]]};
  const compared=compareSaved(changed,saved);
  assert.equal(compared.peers,1);
  assert.equal(compared.pairedUsdc,55);
  assert.equal(compared.priorUsdc,stats.pools[1].reportedUsdc);
  assert.equal(getBaseline(sol.mint,raw),null);
  assert.equal(getBaseline(usdc.mint,'invalid'),null);
  assert.equal(getBaseline(usdc.mint,raw,0),null);
  assert.equal(getBaseline(usdc.mint,raw.replace('[["','[["!'),Date.parse(sample.observedAt)),null);
  assert.ok(!raw.includes('url')&&!raw.includes('name'));
});
test('CSV retains timestamps, exact pool IDs and numeric fractions and escapes formula-like labels',()=>{
  const csv=rankCSV(book,{...sample,source:'CoinGecko API',balanceAt:sample.observedAt});
  assert.equal(csv.trim().split('\r\n').length,21);
  assert.ok(csv.includes(orca.address)&&csv.includes('"20","20","1","13893462.1111","1975349.782638"'));
  const unsafe=rankCSV(ranking([{...orca,name:'=danger,"1"\nnext',dex:' +2'}]),sample);
  assert.ok(unsafe.includes("'=danger,")&&unsafe.includes("' +2"));
  assert.equal(unsafe.trim().split('\n').length,2);
});

