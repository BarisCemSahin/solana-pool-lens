import { summarizePools } from './liquidity.mjs';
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
const recordedMode = location.hostname.endsWith('.github.io') || query.get('quotes') === 'recorded';
const usd = new Intl.NumberFormat('en', { style: 'currency', currency: 'USD' });
const units = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 2 });
const utc = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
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
  const fromSnapshot = token.records.map(salePoolForRecord).filter(Boolean);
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

if (recordedMode) {
  quoteButton.textContent = 'Show recorded $100 and $1,000 quotes';
  document.querySelector('.quote-help').textContent = 'Recorded Jupiter quotes for a fixed Solana slot. The USD reference sizes the SOL input. The estimates exclude Solana network fees.';
}

function showToken(snapshot, token) {
  showQuotePools(token);
  const { pools, totalUsd, dominantShare, validPoolCount, usdcPoolCount, usdcTotal } =
    summarizePools(token.mint, token.records, token.observedAt, token.comparison?.records);
  element('snapshot').textContent = `${snapshot.label} · ${utc.format(Date.parse(token.observedAt))} UTC`;
  element('total').textContent = totalUsd === null ? absent : usd.format(totalUsd);
  element('largest').textContent = dominantShare === null ? absent : percent.format(dominantShare);
  element('coverage').textContent = `${validPoolCount} of ${pools.length} pools reported reserves`;
  element('usdc').textContent = usdcTotal === null ? absent : `${units.format(usdcTotal)} USDC`;
  const usdcPairs = pools.filter(pool => pool.hasUsdc).length;
  element('usdc-coverage').textContent = usdcPairs ? `${usdcPoolCount} of ${usdcPairs} USDC pools matched` : 'No native USDC pairs in this snapshot';
  element('source').href = token.url;
  const attribution = element('attribution');
  const fromCoinGecko = snapshot.source === 'CoinGecko API';
  attribution.href = fromCoinGecko ? 'https://www.coingecko.com/en/api/' : 'https://www.geckoterminal.com/';
  attribution.textContent = fromCoinGecko ? 'Powered by CoinGecko API' : 'On-chain data provided by GeckoTerminal';
  const comparison = element('comparison-source');
  comparison.hidden = !token.comparison;
  if (token.comparison) {
    comparison.href = token.comparison.url;
    comparison.textContent = `DEX Screener · ${utc.format(Date.parse(token.comparison.observedAt))} UTC`;
  }
  element('empty').hidden = Boolean(pools.length);
  const displayedPools = pools.toSorted((a, b) => (b.reportedUsdc ?? -1) - (a.reportedUsdc ?? -1));
  element('pools').replaceChildren(...displayedPools.map(pool => {
    const row = document.createElement('tr');
    const link = document.createElement('a');
    link.href = `https://www.geckoterminal.com/solana/pools/${pool.address}`;
    link.textContent = pool.name;
    row.insertCell().append(link);
    row.insertCell().textContent = pool.dex;
    row.insertCell().textContent = pool.ageDays === null ? absent : `${pool.ageDays.toFixed(1)} days`;
    row.insertCell().textContent = pool.reportedUsdc === null ? (pool.hasUsdc ? absent : '—') : units.format(pool.reportedUsdc);
    row.insertCell().textContent = pool.reserveUsd === null ? absent : usd.format(pool.reserveUsd);
    const share = row.insertCell();
    if (pool.share === null) {
      share.textContent = absent;
    } else {
      const bar = document.createElement('meter');
      bar.max = 1;
      bar.value = pool.share;
      bar.setAttribute('aria-hidden', 'true');
      const group = document.createElement('div');
      group.className = 'share';
      group.append(percent.format(pool.share), bar);
      share.append(group);
    }
    return row;
  }));
}

async function loadSnapshots() {
  const response = await fetch(`data/${snapshotName}.json`);
  if (!response.ok) throw new Error('No snapshots available. Capture a snapshot and reload.');
  const snapshot = await response.json();
  if (!snapshot.tokens?.length) throw new Error('The snapshot contains no token records.');
  snapshot.label = snapshotName === 'local' ? 'Local snapshot' : 'Sample snapshot';
  for (const [index, token] of snapshot.tokens.entries()) {
    const mintLabel = `${token.mint.slice(0, 12)}…${token.mint.slice(-8)}`;
    tokenPicker.add(new Option(token.label ? `${token.label} · ${mintLabel}` : mintLabel, index));
  }
  tokenPicker.addEventListener('change', () => showToken(snapshot, snapshot.tokens[tokenPicker.value]));
  showToken(snapshot, snapshot.tokens[0]);
  tokenPicker.disabled = false;
  element('status').hidden = true;
  element('results').hidden = false;
}

loadSnapshots().catch(error => {
  element('status').textContent = error.message;
});
