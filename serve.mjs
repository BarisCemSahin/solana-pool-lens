import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { comparisonPools, quoteSale, salePoolForRecord } from './sale-quote.mjs';

const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/style.css', ['style.css', 'text/css']],
  ['/app.mjs', ['app.mjs', 'text/javascript']],
  ['/ranks.mjs', ['ranks.mjs', 'text/javascript']],
  ['/card.mjs', ['card.mjs', 'text/javascript']],
  ['/dec15.json', ['dec15.json', 'application/json']],
  ['/feed.mjs', ['feed.mjs', 'text/javascript']],
  ['/live.mjs', ['live.mjs', 'text/javascript']],
  ['/liquidity.mjs', ['liquidity.mjs', 'text/javascript']],
  ['/sale-quote.mjs', ['sale-quote.mjs', 'text/javascript']],
  ['/data/coingecko.json', ['data/coingecko.json', 'application/json']],
  ['/data/sample.json', ['data/sample.json', 'application/json']],
  ['/data/local.json', ['data/local.json', 'application/json']],
  ['/data/recorded-quotes.json', ['data/recorded-quotes.json', 'application/json']],
  ['/demo/Solana-Pool-Lens-CoinGecko-Demo.mp4', ['demo/Solana-Pool-Lens-CoinGecko-Demo.mp4', 'video/mp4']],
]);

function sendJson(response, status, value) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    .end(JSON.stringify(value));
}

async function serveSaleQuote(url, response) {
  try {
    const selection = url.searchParams.get('snapshot');
    const snapshotFile = selection === 'local' || selection === 'sample' ? selection : 'coingecko';
    const snapshot = JSON.parse(await readFile(new URL(`./data/${snapshotFile}.json`, import.meta.url)));
    const address = url.searchParams.get('pool');
    const fromSnapshot = snapshot.tokens.flatMap(token => token.records).map(salePoolForRecord);
    const pool = [...comparisonPools, ...fromSnapshot].find(candidate => candidate?.address === address);
    if (!pool) {
      sendJson(response, 404, { error: 'Select a supported native-USDC pool from this snapshot.' });
      return;
    }
    const result = await quoteSale(pool, { apiKey: process.env.JUPITER_API_KEY });
    sendJson(response, 200, result);
  } catch (error) {
    sendJson(response, 502, { error: error.code === 'ENOENT' ? 'Snapshot unavailable.' : error.message });
  }
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://127.0.0.1');
  const path = url.pathname;
  if (request.method === 'GET' && path === '/api/sale-quote') {
    await serveSaleQuote(url, response);
    return;
  }
  const file = assets.get(path);
  if (request.method !== 'GET' || !file) {
    response.writeHead(404).end();
    return;
  }
  try {
    const data = await readFile(new URL(file[0], import.meta.url));
    response.writeHead(200, { 'content-type': `${file[1]}; charset=utf-8`, 'cache-control': 'no-store' }).end(data);
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
});
const port = Number(process.env.PORT || 8765);
server.listen(port, '127.0.0.1', () => {
  console.log(`Solana Pool Lens: http://127.0.0.1:${server.address().port}/`);
});
