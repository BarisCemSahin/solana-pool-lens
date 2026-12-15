import { scheduled } from './feed.mjs';
import { ranking, rankCSV, replay, storeBaseline, localKey, getBaseline, compareSaved, shareText } from './ranks.mjs';
import { drawCard } from './card.mjs';
import { fetchPools, comparePools, change, logAxis, UPDATE_MS, NATIVE_USDC, SOLANA_MINT } from './live.mjs';
import { comparisonPools, QUOTE_LIFETIME_MS, salePoolForRecord } from './sale-quote.mjs';

const element = id => document.getElementById(id);
const tokenPicker = element('token');
const quotePicker = element('quote-pool');
const quoteResults = element('quote-results');
const quoteStatus = element('quote-status');
const quoteButton = element('quote-button');
const query = new URLSearchParams(window.location.search);
const requestedSnapshot = query.get('snapshot');
const snapshotName = requestedSnapshot === 'local' || requestedSnapshot === 'sample' ? requestedSnapshot : 'coingecko';
const recordedMode = (!['localhost','127.0.0.1'].includes(location.hostname) || query.get('quotes') === 'recorded');
const usd = new Intl.NumberFormat('en', { style: 'currency', currency: 'USD' });
const units = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 2 });
const utc = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC', hourCycle:'h23' });
const utcTime = new Intl.DateTimeFormat('en-GB', { timeStyle: 'medium', timeZone: 'UTC' });
const absent = 'Unavailable';
let pendingQuote;
let quoteExpiry;

function clearQuote() {
  pendingQuote?.abort();
  pendingQuote = undefined;
  clearTimeout(quoteExpiry);
  quoteResults.hidden = true;
  quoteStatus.hidden = true;
  quoteButton.disabled = false;
}

function showExpiredQuote() {
  quoteResults.hidden = true;
  quoteStatus.textContent = 'Quote expired. Request a fresh estimate.';
}

function showQuotePools(token) {
  const fromSnapshot = (token?.records ?? []).map(salePoolForRecord).filter(Boolean);
  const choices = new Map(comparisonPools.map(pool => [pool.address, pool]));
  for (const pool of fromSnapshot) {
    if (!choices.has(pool.address)) choices.set(pool.address, pool);
  }
  const pools = recordedMode ? [comparisonPools[0], comparisonPools[2]] : [...choices.values()];
  quotePicker.replaceChildren(...pools.map(pool => new Option(pool.name, pool.address)));
  clearQuote();
}

quotePicker.addEventListener('change', clearQuote);
element('quote-form').addEventListener('submit', async event => {
  event.preventDefault();
  clearQuote();
  const controller = new AbortController();
  pendingQuote = controller;
  quoteButton.disabled = true;
  quoteStatus.textContent = 'Checking this pool…';
  quoteStatus.hidden = false;
  const params = new URLSearchParams({ pool: quotePicker.value, snapshot: snapshotName });
  try {
    const endpoint = recordedMode ? 'data/recorded-quotes.json' : `/api/sale-quote?${params}`;
    const response = await fetch(endpoint, { signal: controller.signal });
    const payload = await response.json();
    if (controller.signal.aborted) return;
    if (!response.ok) throw new Error(payload.error || 'Quote data unavailable.');
    const data = recordedMode ? payload.venues.find(venue => venue.pool === quotePicker.value) : payload;
    if (!data) throw new Error('No recorded quote for this pool.');
    const timestamps = data.cases.filter(result => result.usdc).map(result => Date.parse(result.quotedAt));
    const expiresAt = !recordedMode && timestamps.length ? Math.min(...timestamps) + QUOTE_LIFETIME_MS : null;
    if (expiresAt !== null && (!Number.isFinite(expiresAt) || expiresAt <= Date.now())) {
      showExpiredQuote();
      return;
    }
    quoteResults.replaceChildren(...data.cases.map(result => {
      const card = document.createElement('div');
      const label = document.createElement('dt');
      label.textContent = `${usd.format(result.usd)} reference sale`;
      const amount = document.createElement('dd');
      amount.textContent = result.usdc ? `${units.format(Number(result.usdc))} USDC` : 'No verified quote';
      if (!result.usdc) amount.dataset.unavailable = '';
      const detail = document.createElement('small');
      detail.textContent = result.usdc
        ? `${result.inputAmount} input tokens · ${utcTime.format(Date.parse(result.quotedAt))} UTC`
        : result.unavailable;
      card.append(label, amount, detail);
      return card;
    }));
    quoteResults.hidden = false;
    quoteStatus.textContent = recordedMode
      ? `Recorded ${utc.format(Date.parse(data.inputAt))} UTC · Reference price $${data.price} per input token`
      : `Reference price $${data.price} per input token · fetched ${utcTime.format(Date.parse(data.inputAt))} UTC`;
    if (expiresAt !== null) {
      quoteExpiry = setTimeout(showExpiredQuote, Math.max(0, expiresAt - Date.now()));
    }
  } catch (error) {
    if (!controller.signal.aborted) quoteStatus.textContent = error.message;
  } finally {
    if (pendingQuote === controller) {
      pendingQuote = undefined;
      quoteButton.disabled = false;
    }
  }
});

element('quote-mode').textContent = recordedMode ? 'Recorded · SOL / USDC' : 'Local server · On request';
if (recordedMode) {
  quoteButton.textContent = 'Show recorded $100 and $1,000 quotes';
  document.querySelector('.quote-help').textContent = 'Separate example from Dec 5, 2026. Jupiter quoted the same SOL inputs at slot 477721797. The reference price only sizes the trade. Output excludes network fees.';
}

const $ = element;
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 });
const short = n => n.slice(0,5) + '…' + n.slice(-4);
const qty = n => n == null ? '—' : n > 0 && n < 0.01 ? '<0.01' : units.format(n);
const dollars = n => n == null ? '—' : n > 0 && n < 0.01 ? '<$0.01' : usd.format(n);
const small = n => n == null ? '—' : n > 0 && n < .01 ? '<0.01' : compact.format(n);
const pct = new Intl.NumberFormat('en', {style:'percent',maximumFractionDigits:1,signDisplay:'exceptZero'});
const dateLabel = date => utc.format(Date.parse(date)) + ' UTC';
const text = (id, s) => { $(id).textContent = s; };
const el = (tag, s, cls) => {
  const node = document.createElement(tag);
  if (s != null) node.textContent = s;
  if (cls) node.className = cls;
  return node;
};
const pickerNames = ['USDC','INUX','SOL'];
let archive, data, selected, pending, timer, current, lastMode;
let sortKey = 'reportedUsdc', direction = -1, expanded = false;
let preferred = query.get('pool');
let auto = !query.has('snapshot');
let tape, book, saved, selectedChart = query.get('chart')==='scatter' ? 'scatter' : 'rank';
let snapshotChoice = requestedSnapshot==='dec15' ? 'replay':'archive';
let timeline = [];
const longTime = t => new Date(t).toISOString().slice(0,19).replace('T',' ')+' UTC';
const baselineName = () => saved?'saved':'Dec 5';
const ticker = p => poolName(p).split(/\s*\/\s*/).find(a=>a!=='USDC') || 'USDC';
function asset(p) {
  const name=ticker(p);
  const same=book.usd.filter(row=>ticker(row)===name);
  if(same.length===1) return name;
  const tag=p.address.slice(0,4);
  return same.length===book.n?p.dex.split('-')[0]+' · '+tag:name.slice(0,4)+' · '+tag;
}
const userBase = mint => {
  try {return getBaseline(mint,localStorage.getItem(localKey(mint)));} catch {return null;}
};
function origins(token) {
  const gecko = token.direct || token.url.includes('coingecko.com/');
  return (gecko?'Powered by CoinGecko API':'Powered by GeckoTerminal')+(!token.direct&&token.comparison?' + DEX Screener':'');
}

function renderRanks(p) {
  const r=book.ranks.get(p.address);
  const canRank=Boolean(r && book.n>1);
  const view=canRank && selectedChart==='rank';
  $('rank-panel').hidden=!view;
  $('scatter-panel').hidden=view;
  $('to-rank').disabled=!canRank;
  $('to-rank').setAttribute('aria-pressed',String(view));
  $('to-plot').setAttribute('aria-pressed',String(!view));
  text('chart-title',view?'One pool, two ranks':'Value vs. USDC');
  text('story',canRank?book.n+' matched pools':'Pool spotlight');
  for (const key of ['usd','usdc']) {
    const badge=$('rank-'+key);
    badge.hidden=!canRank;
    badge.textContent=canRank?'#'+r[key]:'';
  }
  $('export').hidden=!canRank;
  $('share').hidden=false;
  if (!view) return;
  const box=$('slope');
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 300 200');
  svg.setAttribute('preserveAspectRatio','none');
  svg.setAttribute('aria-hidden','true');
  const pos=rank=>100*(rank-1)/(book.n-1);
  const label=(pool,axis)=>{
    const rank=book.ranks.get(pool.address)[axis];
    const btn=el('button',null,'rank-label '+axis);
    const active=pool===p;
    btn.classList.toggle('picked',active);
    btn.style.top=pos(rank)+'%';
    btn.append(el('span',asset(pool)),el('b','#'+rank));
    btn.title=poolName(pool)+' · '+short(pool.address)+' · '+dollars(pool.reserveUsd)+' · '+qty(pool.reportedUsdc)+' USDC';
    btn.setAttribute('aria-label',btn.title+' · '+axis.toUpperCase()+' rank '+rank);
    btn.onclick=()=>choose(pool.address);
    return btn;
  };
  const onTop=[...book.usd.filter(t=>t!==p),p];
  for(const item of onTop) {
    const ranks=book.ranks.get(item.address), a=2*pos(ranks.usd), b=2*pos(ranks.usdc);
    const path=document.createElementNS(ns,'path');
    path.setAttribute('d','M0 '+a+' C128 '+a+' 172 '+b+' 300 '+b);
    path.setAttribute('class',item===p?'selected':'');
    const title=document.createElementNS(ns,'title');
    title.textContent=poolName(item)+' · '+short(item.address)+' · #'+ranks.usd+' → #'+ranks.usdc;
    path.append(title);path.onclick=()=>choose(item.address);
    svg.append(path);
  }
  box.replaceChildren(svg);
  for(const key of ['usd','usdc']) {
    const slots=[];
    const items=book[key];
    const step=Math.max(1,Math.round((book.n-1)/5));
    const priority=[p,items[0],items.at(-1),...items.filter((it,i)=>i%step===0),...items];
    for(const it of priority) {
      const h=pos(book.ranks.get(it.address)[key]);
      if(slots.some(y=>Math.abs(y-h)<14)) continue;
      slots.push(h);
      box.append(label(it,key));
    }
  }
  for(const key of ['usd','usdc']) {
    const item=book[key][0], b=$('by-'+key);
    b.replaceChildren(el('span',key==='usd'?'Top USD':'Top USDC'),el('b',asset(item)));
    b.setAttribute('aria-pressed',String(p===item));
    b.onclick=()=>choose(item.address);
  }
}
function evidence(p) {
  const canRank=book.ranks.has(p.address)&&book.n>1;
  const rows=timeline.map(({label,stats,origin})=>({label,origin,pool:stats.pools.find(x=>x.address===p.address)}));
  $('evidence').hidden=!(canRank || rows.length>1);
  $('trace').hidden=rows.length<2;
  text('finding',book.overlap!=null ? book.overlap+' pool'+(book.overlap===1?' appears':'s appear')+' in both top-five lists'
    : book.n>1 ? book.moved+' of '+book.n+' pools have different ranks' : 'Measurements by address');
  text('detail',book.overlap!=null ? book.moved+' of '+book.n+' matched pools rank differently by reported USD and native USDC.'
    : 'Only pools with both measurements get a rank. A dash means the value is missing.');
  $('trace').replaceChildren(...rows.map(({label,origin,pool})=>{
    const cell=el('div');
    cell.append(el('b',label),el('span',pool?.reserveUsd==null?'—':'$'+small(pool.reserveUsd)),
      el('strong',pool?.reportedUsdc==null?'— USDC':small(pool.reportedUsdc)+' USDC'),el('small',origin));
    cell.title=pool?dollars(pool.reserveUsd)+' · '+qty(pool.reportedUsdc)+' USDC':'No matching address';
    return cell;
  }));
}

function delta(node, n, suffix = '') {
  node.classList.toggle('up', n > 0);
  node.classList.toggle('down', n < 0);
  const value = n>99.99 ? '>9,999%' : n>-1 && n<=-0.9995 ? '≈−100%'
    : n!==0 && Math.abs(n)<0.0005 ? (n>0?'↑':'↓')+' <0.05%' : pct.format(n);
  node.textContent = n == null ? '—' : value + suffix;
  if(n!=null) node.title=pct.format(n)+suffix;
  else node.removeAttribute('title');
}
function poolName(pool) {
  return pool.name.replace(/\s+/g, ' ').trim();
}
function choose(address) {
  const p = data.pools.find(row => row.address === address);
  if (!p) return;
  selected = address;
  const prev = data.history.get(address);
  const x = change(p.reportedUsdc, prev?.reportedUsdc);
  const y = change(p.reserveUsd, prev?.reserveUsd);
  text('pair', poolName(p));
  text('identity', p.dex.toUpperCase() + (p.ageDays == null ? '' : '  ·  ' + units.format(Math.floor(p.ageDays)) + ' days old at capture'));
  $('pool-link').href = 'https://www.geckoterminal.com/solana/pools/' + address;
  text('pool-link', short(address) + ' ↗');
  $('pool-link').title = address;
  const record = current.records.find(row=>row.attributes.address===address);
  $('verify').hidden=!record;
  $('verify').onclick=()=>{
    const ids=['base_token','quote_token'].map(key=>record.relationships[key]?.data?.id?.replace(/^solana_/,''));
    text('verify-name',poolName(p)+' · '+p.dex+' · '+longTime(current.observedAt));
    const list=$('addresses');
    list.replaceChildren();
    for(const [title,value,kind] of [['Pool',address,'account'],['Base mint',ids[0],'token'],['Quote mint',ids[1],'token']]) {
      if(!SOLANA_MINT.test(value))continue;
      const link=el('a',value+' ↗');
      link.href='https://solscan.io/'+kind+'/'+value;
      link.target='_blank';link.rel='noopener';
      const item=el('dd');item.append(link);
      list.append(el('dt',title+(value===NATIVE_USDC?' · Native USDC':'')),item);
    }
    $('measurement').href=current.url;
    text('measurement',current.direct&&!current.replay?'View latest feed ↗':current.replay?'View Dec 15 measurements ↗':lastMode==='archive'?'View saved measurements ↗':'View pool source ↗');
    if(lastMode==='archive')$('measurement').href='data/'+snapshotName+'.json';
    $('verify-modal').showModal();
  };
  text('reserve',p.reserveUsd == null ? '—' : '$' + small(p.reserveUsd));
  $('reserve').title = dollars(p.reserveUsd);
  text('balance',p.reportedUsdc >= 1e6 ? small(p.reportedUsdc) : qty(p.reportedUsdc));
  $('balance').title = qty(p.reportedUsdc);
  for (const [id, value, original, unit] of [['reserve-delta',y,prev?.reserveUsd,'USD'],['balance-delta',x,prev?.reportedUsdc,'USDC']]) {
    const target = $(id);
    target.hidden = !prev;
    delta(target, value, ' vs '+baselineName());
    target.title = original == null ? '' : baselineName()+' · ' + qty(original) + ' ' + unit;
  }
  let note = 'The valuation prices both tokens. Trade size and price impact determine what a sale can return.';
  if (!p.hasUsdc) note = 'This pool has no native USDC side. A dollar valuation alone cannot tell you how much USDC a sale would return.';
  else if (p.reportedUsdc == null) note = 'The provider did not return a matching USDC balance for this pool. Its balance is unknown.';
  else if (book.ranks.has(p.address) && book.n>1) {
    const r=book.ranks.get(p.address);
    if(r.usdShare!=null && r.usdcShare!=null) {
      note='This pool holds '+shareText(r.usdcShare)+' of USDC across matched pools, with '+shareText(r.usdShare)+' of their reported dollar value. Neither figure predicts a sale price.';
    }
  } else if (p.reserveUsd > 0 && p.reportedUsdc > 0) {
    const per = p.reserveUsd / p.reportedUsdc;
    note = 'For every 1 USDC in the pool, the provider reports ' + dollars(per) + ' across both assets. That ratio does not measure trade depth.';
  }
  text('explain',note);
  renderRanks(p);
  evidence(p);
  for (const row of $('pools').rows) row.classList.toggle('active',row.dataset.address === selected);
  for (const point of $('plot').querySelectorAll('button')) {
    point.setAttribute('aria-pressed', String(point.dataset.address === selected));
  }
  const dot = [...$('plot').querySelectorAll('button')].find(b=>b.dataset.address === selected);
  $('plot').querySelector('.tip')?.remove();
  if (dot) {
    const tip = el('span',poolName(p).split(' / ')[0].slice(0,16),'tip');
    tip.style.left = dot.style.left;
    tip.style.bottom = dot.style.bottom;
    if (parseFloat(dot.style.left)>72) tip.classList.add('left');
    $('plot').append(tip);
  }
}
function plot() {
  const box = $('plot');
  box.replaceChildren();
  const points = data.pools.filter(p => p.reserveUsd > 0 && p.reportedUsdc > 0);
  const X = logAxis(points.map(p=>p.reportedUsdc));
  const Y = logAxis(points.map(p=>p.reserveUsd));
  box.classList.toggle('blank',!points.length);
  text('plot-info',points.length ? 'Native USDC →   ·   ' + points.length + ' plotted   ·   Log scale' : 'Only positive values on both axes can be plotted.');
  if (!points.length) {
    box.append(el('p','No comparable USDC balances in this sample.'));
    return;
  }
  for (const [axis, horizontal] of [[X,true],[Y,false]]) {
    for (const v of axis.ticks) {
      const grid=el('div',null,horizontal?'vertical':'horizontal');
      grid.style[horizontal?'left':'bottom'] = axis.pos(v)+'%';
      grid.append(el('span',(horizontal?'':'$') + (v<.01?v.toExponential(0):small(v))));
      box.append(grid);
    }
  }
  for (const p of points) {
    const dot=el('button',null,'dot');
    dot.dataset.address=p.address;
    dot.style.left=X.pos(p.reportedUsdc)+'%';
    dot.style.bottom=Y.pos(p.reserveUsd)+'%';
    dot.title=poolName(p)+' · '+short(p.address)+' · '+qty(p.reportedUsdc)+' USDC · '+dollars(p.reserveUsd);
    dot.setAttribute('aria-label',dot.title);
    dot.onclick=()=>choose(p.address);
    box.append(dot);
  }
}
function renderTable() {
  const term = $('filter').value.toLowerCase().trim();
  const rows = data.pools.filter(p=>[p.name,p.dex,p.address].some(value=>value.toLowerCase().includes(term)));
  const metric = p => sortKey === 'delta' ? change(p.reportedUsdc,data.history.get(p.address)?.reportedUsdc) : p[sortKey];
  rows.sort((a,b)=>{
    const x=metric(a),y=metric(b);
    return x == null || y == null ? Number(x == null)-Number(y == null) : direction*(x-y);
  });
  for (const item of document.querySelectorAll('[data-sort]')) {
    item.parentElement.setAttribute('aria-sort',sortKey === item.dataset.sort ? direction < 0 ? 'descending':'ascending':'none');
  }
  $('delta-header').hidden = !data.history.size;
  $('empty').hidden = !!rows.length;
  text('count',String(rows.length));
  $('more').hidden=rows.length<=6;
  text('more', expanded ? 'Show fewer ↑' : 'View all ' + rows.length + ' ↓');
  $('pools').replaceChildren(...rows.slice(0,expanded ? rows.length:6).map(p=>{
    const row=el('tr');
    row.dataset.address=p.address;
    row.classList.toggle('active',selected===p.address);
    const button=el('button',poolName(p),'pool');
    button.title=p.address;
    button.append(el('small',short(p.address)));
    row.insertCell().append(button);
    const dex=el('span',p.dex,'dex');
    dex.dataset.dex=p.dex.split('-')[0];
    row.insertCell().append(dex);
    const r=book.ranks.get(p.address);
    for (const [value,key] of [[qty(p.reportedUsdc),'usdc'],[dollars(p.reserveUsd),'usd']]) {
      const cell=row.insertCell();
      if (r && book.n>1) cell.append(el('small','#'+r[key],'rank-no'));
      cell.append(value);
    }
    if (data.history.size) {
      const previous=data.history.get(p.address)?.reportedUsdc;
      const cell=row.insertCell();
      const diff=change(p.reportedUsdc,previous);
      delta(cell,diff);
      if(diff!=null && previous<.01) {
        cell.textContent='from <0.01';
        cell.title=baselineName()+' · '+previous+' USDC';
      }
    }
    const share = row.insertCell();
    if (p.share == null) share.textContent='—';
    else {
      const meter=el('span',null,'meter');
      meter.append(el('span'));
      meter.firstChild.style.width=p.share*100+'%';
      share.append(meter, percent.format(p.share));
    }
    row.onclick=()=>{
      choose(p.address);
      if ($('pair').getBoundingClientRect().top<0) $('spot').scrollIntoView({block:'center'});
    };
    return row;
  }));
}
function setState(mode,label) {
  $('state').dataset.mode=mode;
  text('state',label);
}
function message(s) {
  $('status').hidden=!s;
  text('status',s);
}
function render(token, baseline, mode) {
  lastMode=mode;
  current=token;
  data=comparePools(token,baseline);
  const live=mode==='live';
  const tracked=archive.tokens.find(item=>item.mint===token.mint);
  const fixed=tracked && snapshotName==='coingecko';
  saved=tracked?null:userBase(token.mint);
  if(saved) data=compareSaved(data,saved);
  book=ranking(data.pools);
  $('csv').hidden=!book.n;
  const frozen=fixed && replay(tracked,tape);
  timeline=[];
  if(fixed) {
    timeline.push({label:'Dec 5',stats:comparePools(tracked),origin:'CoinGecko + DEX'});
    if(frozen && mode!=='archive') timeline.push({label:'Dec 15',stats:comparePools(frozen),origin:'CoinGecko API'});
  } else if(saved) timeline.push({label:'Saved',stats:{pools:[...saved.history.values()]},origin:'This browser'});
  if((live || mode==='stale') && (!frozen || token.observedAt!==frozen.observedAt)) {
    timeline.push({label:live?'Latest':'Last fetch',stats:data,origin:token.direct?'CoinGecko API':token.comparison?'GT + DEX':'GeckoTerminal'});
  }
  const count=data.pools.length;
  const pairs=(baseline?.records ?? token.records).filter(r=>[r.relationships?.base_token?.data?.id,r.relationships?.quote_token?.data?.id].includes('solana_'+NATIVE_USDC)).length;
  const date=dateLabel(token.observedAt);
  $('dates').hidden=!tracked;
  $('replay').hidden=!frozen;
  $('save').hidden=!!tracked;
  $('save').disabled=!saved && !live;
  text('save',saved?'Forget baseline':'Save baseline');
  $('personal').hidden=!!tracked;
  text('personal',saved?'Comparing shared pool addresses against '+dateLabel(saved.observedAt)+' on this browser.':'Save this mint’s measurements on this browser to compare them on your next visit.');
  text('history',fixed?'Dec 5':'Snapshot');
  for(const [id,on] of [['history',mode==='archive'],['replay',mode==='replay'],['latest',live||mode==='stale']]) {
    $(id).setAttribute('aria-pressed',String(on));
  }
  $('snapshot').dateTime = token.observedAt;
  $('snapshot').title = date;
  text('snapshot',live ? utcTime.format(Date.parse(token.observedAt))+' UTC' : date);
  setState(mode,live?(token.direct?'CoinGecko API':token.comparison?'Live · GT + DEX':'GeckoTerminal'): mode==='stale'?'Last fetch':mode==='replay'?'Replay':'Snapshot');
  text('usdc',qty(data.usdcTotal));
  text('usdc-coverage',data.usdcPoolCount+' / '+pairs);
  const historical=data.history.size>0;
  text('cohort-title',historical ? 'USDC Δ · '+data.peers+' matched vs '+baselineName():'Reported valuation');
  $('delta-source').hidden=!(token.direct&&historical&&!saved);
  delta($('diff'),historical ? change(data.pairedUsdc,data.priorUsdc):null);
  if (!historical) text('diff', data.totalUsd == null?'—':'$'+small(data.totalUsd));
  $('diff').title = historical ? baselineName()+' · '+qty(data.priorUsdc)+' USDC to '+qty(data.pairedUsdc)+' USDC across matched pools only' : dollars(data.totalUsd);
  text('total',dollars(data.totalUsd));
  text('largest',data.dominantShare == null ? '—' : percent.format(data.dominantShare));
  text('coverage',data.validPoolCount+' of '+(tracked?.records.length ?? count)+' pools valued · Missing balances shown as —');
  text('method-note',(baseline ? 'Fixed CoinGecko pool list from '+dateLabel(baseline.observedAt)+'. ' : '')+
    'Pool data fetched '+date+'. '+ (token.direct ? 'CoinGecko supplied both measurements. Dec 5 USDC balances came from DEX Screener. ' : token.comparison ? 'DEX Screener fetched '+dateLabel(token.comparison.observedAt)+'. ' : '')+
    'Share is the fraction of all available reported valuations in this sample.');
  $('source').href=token.url;
  $('comparison-source').hidden=!token.comparison;
  if (token.comparison) $('comparison-source').href=token.comparison.url;
  text('comparison-source',token.direct?'CoinGecko endpoint ↗':'DEX Screener ↗');
  const usedCG=Boolean(baseline) || token.url.includes('coingecko.com/');
  text('attribution', usedCG ? 'Powered by CoinGecko API' : 'Powered by GeckoTerminal');
  $('attribution').href=usedCG?'https://www.coingecko.com/en/api/':'https://www.geckoterminal.com/';
  text('provider', token.replay?'Dec 15 · Fixed replay':token.direct ? 'Pool composition · ~15 min' : (token.url.includes('geckoterminal.com') ? 'GeckoTerminal' : 'CoinGecko') + (token.comparison?' + DEX Screener':''));
  if (!historical && sortKey==='delta') sortKey='reportedUsdc';
  $('results').hidden=false;
  plot();
  renderTable();
  const pick = data.pools.find(p=>p.address===(preferred||selected)) ||
    book.usdc[0] ||
    data.pools.find(p=>p.reportedUsdc!=null && p.reserveUsd>0) || data.pools[0];
  if (pick) choose(pick.address);
  preferred=null;
  $('share').disabled=mode==='stale';
  $('export').disabled=mode==='stale';
}
function plan() {
  clearTimeout(timer);
  if (auto && !document.hidden) timer=setTimeout(()=>load(tokenPicker.value,true),UPDATE_MS);
}
async function load(mint, refresh=false) {
  if (!SOLANA_MINT.test(mint)) {
    message('Enter a Solana mint address in base58, 32 to 44 characters.');
    return;
  }
  clearTimeout(timer);
  pending?.abort();
  const request=new AbortController();
  pending=request;
  const tracked=archive.tokens.find(t=>t.mint===mint);
  const baseline=snapshotName==='coingecko' ? tracked : null;
  const same=current?.mint===mint;
  $('refresh').disabled=true;
  for (const id of ['history','replay','latest','save','export','share','csv']) $(id).disabled=true;
  setState('loading',auto?'Updating':'Loading');
  message('');
  try {
    let token=tracked, mode='archive', warning='';
    if(!auto && snapshotChoice==='replay' && baseline) {
      const sample=replay(baseline,tape);
      if(sample){token=sample;mode='replay';}
      else warning='Dec 15 could not be loaded. Showing the Dec 5 snapshot.';
    }
    if (auto) {
      try {
        token=await scheduled(baseline,request.signal) ?? await fetchPools(mint,baseline,request.signal);
        mode='live';
      } catch (error) {
        if (request.signal.aborted) return;
        if (same && lastMode!=='archive') {
          token=current;
          mode='stale';
        }
        if (!token) {
          message(error.message+'. Showing the previous selection. Check the mint or try again.');
          if (current) {
            tokenPicker.value=current.mint;
            render(current,lastMode==='archive'||snapshotName!=='coingecko'?null:archive.tokens.find(t=>t.mint===current.mint),lastMode);
          } else {
            token=archive.tokens[0];
            tokenPicker.value=token.mint;
            render(token,null,'archive');
            showQuotePools(token);
          }
          return;
        }
        warning=error.message+'. Showing '+(mode==='archive'?'the saved snapshot':'the last successful fetch')+'.';
      }
    }
    if (request.signal.aborted) return;
    if (!token) throw new Error('No snapshot for that mint.');
    if (!same || !refresh) {
      $('filter').value='';
      expanded=false;
      selected=null;
      showQuotePools(tracked);
    }
    tokenPicker.querySelector('[data-custom]')?.remove();
    if (!tracked) {
      const option=new Option('Mint · '+short(mint),mint);
      option.dataset.custom='';
      tokenPicker.add(option);
    }
    tokenPicker.value=mint;
    if (mode==='live' && !token.comparison && token.records.some(r=>[r.relationships?.base_token?.data?.id,r.relationships?.quote_token?.data?.id].includes('solana_'+NATIVE_USDC))) {
      warning='DEX Screener unavailable. Only updated pool valuations are shown.';
    }
    render(token,mode==='archive'?null:baseline,mode);
    message(warning);
  } catch {
    message('Unable to show this collection. Select another mint or retry.');
    setState('stale','Unavailable');
  } finally {
    if (pending===request) {
      pending=null;
      $('refresh').disabled=false;
      for (const id of ['history','replay','latest','csv']) $(id).disabled=false;
      $('save').disabled=!saved && lastMode!=='live';
      $('share').disabled=$('export').disabled=lastMode==='stale';
      plan();
    }
  }
}
$('about').onclick=()=>$('method').showModal();
$('filter').oninput=renderTable;
$('more').onclick=()=>{expanded=!expanded;renderTable();};
for (const b of document.querySelectorAll('[data-sort]')) b.onclick=()=>{
  direction=b.dataset.sort===sortKey?-direction:-1;
  sortKey=b.dataset.sort;
  renderTable();
};
function viewLink() {
  const url=new URL(location.pathname,location.origin);
  url.searchParams.set('mint',current.mint);
  if (selected) url.searchParams.set('pool',selected);
  if (lastMode==='archive') url.searchParams.set('snapshot',snapshotName);
  if (lastMode==='replay') url.searchParams.set('snapshot','dec15');
  if (selectedChart==='scatter') url.searchParams.set('chart','scatter');
  if (query.get('quotes')==='recorded') url.searchParams.set('quotes','recorded');
  return url.href;
}
$('share').onclick=async()=>{
  const href=viewLink();
  try {
    await navigator.clipboard.writeText(href);
    text('share','Link copied');
    setTimeout(()=>text('share','Copy view link'),2000);
  } catch { message('Share this link · '+href); }
};
$('lookup').onsubmit=e=>{
  e.preventDefault();
  const mint=$('mint').value.trim();
  if (SOLANA_MINT.test(mint)) auto=true;
  load(mint);
};
tokenPicker.onchange=()=>load(tokenPicker.value);
for(const id of ['history','replay','latest','refresh']) $(id).onclick=()=>{
  auto=id==='refresh'||id==='latest';
  snapshotChoice=id==='replay'?'replay':'archive';
  load(tokenPicker.value,true);
};
for(const [id,view] of [['to-rank','rank'],['to-plot','scatter']]) $(id).onclick=()=>{
  if (!data || !selected) return;
  selectedChart=view;
  choose(selected);
};
$('save').onclick=()=>{
  const {mint,observedAt}=current;
  if(archive.tokens.some(t=>t.mint===mint))return;
  try {
    if(saved)localStorage.removeItem(localKey(mint));
    else localStorage.setItem(localKey(mint),storeBaseline(mint,observedAt,data.pools));
    message('');
    render(current,null,lastMode);
  } catch {message('This browser does not allow local storage. No baseline was changed.');}
};
function download(blob,name){
  const a=el('a');
  a.download=name;
  a.href=URL.createObjectURL(blob);
  document.body.append(a);
  a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
$('csv').onclick=()=>{
  const csv=rankCSV(book,{...current,source:origins(current),balanceAt:current.comparison?.observedAt});
  download(new Blob([csv],{type:'text/csv;charset=utf-8'}),'pool-ranks-'+current.observedAt.slice(0,10)+'.csv');
};
$('export').onclick=()=>{
  const pool=data.pools.find(t=>t.address===selected), r=book.ranks.get(selected);
  if(!pool||!r)return;
  const name=poolName(pool), reserve=dollars(pool.reserveUsd), balance=qty(pool.reportedUsdc);
  const source=origins(current), observed=longTime(current.observedAt);
  const balanceAt=current.comparison?.observedAt!==current.observedAt && current.comparison?.observedAt
    ? longTime(current.comparison.observedAt):'';
  drawCard($('card'),{book,pool,name,reserve,balance,source,observed,balanceAt});
  const claim=name+' ranked #'+r.usd+' by reported value ('+reserve+') and #'+r.usdc+' by native USDC ('+balance+
    ') among '+book.n+' matched Solana pools. Neither figure predicts a sale price.';
  const finding=claim+'\n'+source+' · '+observed+(balanceAt?' · USDC '+balanceAt:'')+'\n'+viewLink();
  $('card').setAttribute('aria-label',claim);
  text('export-info',lastMode==='live'?'The image captures this measurement. The link opens the latest values.':'The image and link both refer to this saved measurement.');
  $('copy-manually').hidden=true;
  text('copy-finding','Copy text & link');
  $('copy-finding').onclick=async()=>{
    try{await navigator.clipboard.writeText(finding);text('copy-finding','Copied');}
    catch{$('copy-manually').value=finding;$('copy-manually').hidden=false;$('copy-manually').select();}
  };
  const filename='pool-lens-'+pool.address.slice(0,8)+'-'+current.observedAt.slice(0,10)+'.png';
  $('png').onclick=()=>$('card').toBlob(blob=>{
    if(blob)download(blob,filename);
    else text('export-info','Image export unavailable. Copy the text instead.');
  },'image/png');
  $('download').showModal();
};
document.addEventListener('visibilitychange',()=>{
  if (document.hidden) clearTimeout(timer);
  else if (auto && current && !pending) {
    if (Date.now()-Date.parse(current.observedAt)>UPDATE_MS) load(current.mint,true);
    else plan();
  }
});
async function init() {
  const response=await fetch('data/'+snapshotName+'.json');
  if (!response.ok) throw new Error('Snapshot unavailable.');
  archive=await response.json();
  if(snapshotName==='coingecko') {
    try {
      const res=await fetch('dec15.json',{signal:AbortSignal.timeout(4000)});
      if(res.ok) tape=await res.json();
    } catch { /* The reference and latest views work without the replay. */ }
  }
  for (const [i,t] of archive.tokens.entries()) {
    const name=snapshotName==='coingecko'?pickerNames[i]:null;
    tokenPicker.add(new Option((name || short(t.mint))+' pools', t.mint));
  }
  tokenPicker.disabled=false;
  const requested=query.get('mint');
  const tracked=archive.tokens.some(t=>t.mint===requested);
  const mint=requested && SOLANA_MINT.test(requested) && (auto || tracked)?requested:archive.tokens[0].mint;
  if (auto && (tracked || mint===archive.tokens[0].mint)) {
    const token=archive.tokens.find(t=>t.mint===mint);
    tokenPicker.value=mint;
    const requestedPool=preferred;
    render(token,null,'archive');
    preferred=requestedPool;
    showQuotePools(token);
  }
  await load(mint);
}
init().catch(()=>{setState('stale','Unavailable');message('Could not read this snapshot. Open the main page or retry.');});
