// Serveur minimal : sert l'application et relaie les cours réels (Yahoo Finance).
// Aucune dépendance : Node 18+ suffit (fetch natif).
//
//   npm start            → cours réels
//   DEMO=1 npm start     → cours simulés (utile hors ligne / pour développer)

import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT) || 3000;
const DEMO = process.env.DEMO === '1';

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const HOSTS = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];

// ---------------------------------------------------------------- cache ----
const cache = new Map(); // clé → { t, ttl, value | promise }

function cached(key, ttlMs, fn) {
  const hit = cache.get(key);
  const now = Date.now();
  if (hit && now - hit.t < hit.ttl) return hit.promise;
  const promise = fn().catch((err) => {
    cache.delete(key); // on ne garde pas les erreurs
    throw err;
  });
  cache.set(key, { t: now, ttl: ttlMs, promise });
  if (cache.size > 2000) {
    for (const [k, v] of cache) if (now - v.t > v.ttl) cache.delete(k);
  }
  return promise;
}

async function yahoo(pathAndQuery) {
  let lastErr;
  for (const host of HOSTS) {
    try {
      const res = await fetch(host + pathAndQuery, {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      });
      if (res.status === 404) {
        const err = new Error('Symbole introuvable');
        err.status = 404;
        throw err;
      }
      if (!res.ok) throw new Error(`Yahoo HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      if (err.status === 404) throw err;
      lastErr = err;
    }
  }
  throw lastErr;
}

// ------------------------------------------------------------ données ----
const RANGES = {
  '1d': { interval: '5m', ttl: 15_000 },
  '5d': { interval: '30m', ttl: 60_000 },
  '1mo': { interval: '60m', ttl: 5 * 60_000 },
  '1y': { interval: '1d', ttl: 30 * 60_000 },
  '5y': { interval: '1wk', ttl: 60 * 60_000 },
};

async function rawChart(symbol, range) {
  const cfg = RANGES[range];
  if (!cfg) throw new Error('Période invalide');
  return cached(`chart:${symbol}:${range}`, cfg.ttl, async () => {
    if (DEMO) return demoChart(symbol, range);
    const q = `/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${cfg.interval}&includePrePost=false`;
    const json = await yahoo(q);
    const result = json?.chart?.result?.[0];
    if (!result) {
      const err = new Error(json?.chart?.error?.description || 'Symbole introuvable');
      err.status = 404;
      throw err;
    }
    const meta = result.meta || {};
    const ts = result.timestamp || [];
    const closes = result.indicators?.quote?.[0]?.close || [];
    const points = [];
    for (let i = 0; i < ts.length; i++) {
      if (closes[i] != null && Number.isFinite(closes[i])) points.push([ts[i] * 1000, closes[i]]);
    }
    return { meta, points };
  });
}

// Devises cotées en centièmes (pence, cents…)
const MINOR = { GBp: ['GBP', 100], GBX: ['GBP', 100], ZAc: ['ZAR', 100], ILA: ['ILS', 100] };

async function fxToEur(currency) {
  if (!currency || currency === 'EUR') return { div: 1 };
  let cur = currency;
  let minor = 1;
  if (MINOR[currency]) [cur, minor] = MINOR[currency];
  if (cur === 'EUR') return { div: minor };
  const rate = await cached(`fx:${cur}`, 60_000, async () => {
    if (DEMO) return demoFx(cur);
    const { meta, points } = await rawChart(`EUR${cur}=X`, '1d');
    const r = meta.regularMarketPrice ?? points.at(-1)?.[1];
    if (!r) throw new Error(`Taux ${cur} indisponible`);
    return r;
  });
  return { div: rate * minor };
}

function isMarketOpen(meta) {
  const type = meta.instrumentType;
  if (type === 'CRYPTOCURRENCY' || type === 'CURRENCY') return true;
  const reg = meta.currentTradingPeriod?.regular;
  if (!reg) return false;
  const now = Date.now() / 1000;
  return now >= reg.start && now < reg.end;
}

function downsample(points, max) {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  const out = [];
  for (let i = 0; i < max; i++) out.push(points[Math.round(i * step)]);
  return out;
}

const round = (n, d = 6) => (n == null ? null : Math.round(n * 10 ** d) / 10 ** d);

async function quote(symbol) {
  const { meta, points } = await rawChart(symbol, '1d');
  const { div } = await fxToEur(meta.currency);
  const price = meta.regularMarketPrice ?? points.at(-1)?.[1];
  const prev = meta.previousClose ?? meta.chartPreviousClose ?? points[0]?.[1] ?? price;
  if (price == null) throw new Error('Cours indisponible');
  return {
    symbol: meta.symbol || symbol,
    name: meta.longName || meta.shortName || symbol,
    shortName: meta.shortName || meta.longName || symbol,
    type: meta.instrumentType || 'EQUITY',
    exchange: meta.fullExchangeName || meta.exchangeName || '',
    currency: meta.currency || 'EUR',
    price: round(price / div),
    prevClose: round(prev / div),
    nativePrice: price,
    dayHigh: meta.regularMarketDayHigh != null ? round(meta.regularMarketDayHigh / div) : null,
    dayLow: meta.regularMarketDayLow != null ? round(meta.regularMarketDayLow / div) : null,
    marketOpen: isMarketOpen(meta),
    time: (meta.regularMarketTime || Date.now() / 1000) * 1000,
    spark: downsample(points, 48).map(([, p]) => round(p / div)),
    demo: DEMO || undefined,
  };
}

async function chart(symbol, range) {
  const { meta, points } = await rawChart(symbol, range);
  const { div } = await fxToEur(meta.currency);
  const prev =
    range === '1d' ? meta.previousClose ?? meta.chartPreviousClose : meta.chartPreviousClose ?? points[0]?.[1];
  const pts = downsample(points, 300).map(([t, p]) => [t, round(p / div)]);
  // Le dernier point suit le cours en direct
  const live = meta.regularMarketPrice;
  if (range === '1d' && live != null && pts.length) pts[pts.length - 1] = [pts.at(-1)[0], round(live / div)];
  return { symbol, range, prevClose: prev != null ? round(prev / div) : null, points: pts };
}

const TRADABLE = new Set(['EQUITY', 'ETF', 'CRYPTOCURRENCY', 'MUTUALFUND']);

async function search(q) {
  return cached(`search:${q.toLowerCase()}`, 60 * 60_000, async () => {
    if (DEMO) return demoSearch(q);
    const json = await yahoo(
      `/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=12&newsCount=0&listsCount=0&lang=fr-FR&region=FR`,
    );
    return (json.quotes || [])
      .filter((r) => r.symbol && TRADABLE.has(r.quoteType))
      .map((r) => ({
        symbol: r.symbol,
        name: r.longname || r.shortname || r.symbol,
        type: r.quoteType,
        exchange: r.exchDisp || r.exchange || '',
      }));
  });
}

// ----------------------------------------------------------- mode démo ----
// Cours simulés, déterministes en fonction du temps : deux appels au même
// instant renvoient la même valeur, et les prix bougent « en direct ».
const DEMO_BASE = {
  'CW8.PA': 560, 'PANX.PA': 82, 'ESE.PA': 29, 'PAEEM.PA': 26, 'IWDA.AS': 104, 'VUSA.AS': 112,
  'MC.PA': 640, 'AIR.PA': 172, 'TTE.PA': 56, 'OR.PA': 395, 'BNP.PA': 72, 'SAN.PA': 88, 'RMS.PA': 2380, 'SU.PA': 232,
  AAPL: 236, MSFT: 452, NVDA: 168, TSLA: 341, AMZN: 222, GOOGL: 191, META: 690, SPY: 652, QQQ: 575,
  'BTC-EUR': 82000, 'ETH-EUR': 3100, 'SOL-EUR': 165, 'GC=F': 3380, 'BZ=F': 71,
};
const DEMO_NAMES = {
  AAPL: 'Apple Inc.', MSFT: 'Microsoft Corporation', NVDA: 'NVIDIA Corporation', 'BTC-EUR': 'Bitcoin EUR',
};

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
}
function noise(seed, x) {
  const i = Math.floor(x);
  const f = x - i;
  const a = hash(seed + i) - 0.5;
  const b = hash(seed + (i + 1)) - 0.5;
  return a + (b - a) * (f * f * (3 - 2 * f));
}
function demoPrice(symbol, t) {
  const base = DEMO_BASE[symbol] ?? 20 + hash(symbol) * 300;
  const vol = symbol.includes('-EUR') ? 2.2 : 1;
  const x = t / 1000;
  const v =
    0.08 * noise(symbol + 'a', x / 86400 / 30) +
    0.03 * noise(symbol + 'b', x / 86400 / 3) +
    0.012 * noise(symbol + 'c', x / 14400) +
    0.004 * noise(symbol + 'd', x / 1800) +
    0.0008 * noise(symbol + 'e', x / 120);
  return base * (1 + v * vol);
}
function demoCurrency(symbol) {
  return /\.(PA|AS|DE|MI|MC|BR)$|-EUR$/.test(symbol) ? 'EUR' : 'USD';
}
function demoFx(cur) {
  return cur === 'USD' ? 1.08 + 0.004 * noise('fx', Date.now() / 3.6e6) : 1;
}
function demoChart(symbol, range) {
  const now = Date.now();
  const crypto = symbol.includes('-EUR');
  const span = { '1d': 86400e3, '5d': 5 * 86400e3, '1mo': 30 * 86400e3, '1y': 365 * 86400e3, '5y': 5 * 365 * 86400e3 }[range];
  const step = { '1d': 5 * 60e3, '5d': 30 * 60e3, '1mo': 3600e3, '1y': 86400e3, '5y': 7 * 86400e3 }[range];
  const start = range === '1d' && !crypto ? new Date(new Date().setHours(9, 0, 0, 0)).getTime() : now - span;
  const points = [];
  for (let t = start; t <= now; t += step) points.push([t, demoPrice(symbol, t)]);
  points.push([now, demoPrice(symbol, now)]);
  const dayStart = new Date(new Date().setHours(9, 0, 0, 0)).getTime();
  return {
    meta: {
      symbol,
      currency: demoCurrency(symbol),
      instrumentType: crypto ? 'CRYPTOCURRENCY' : /^(CW8|PANX|ESE|PAEEM|IWDA|VUSA|SPY|QQQ)/.test(symbol) ? 'ETF' : 'EQUITY',
      longName: DEMO_NAMES[symbol] || symbol,
      regularMarketPrice: demoPrice(symbol, now),
      previousClose: demoPrice(symbol, dayStart - 3600e3 * 2),
      chartPreviousClose: demoPrice(symbol, start - step),
      currentTradingPeriod: { regular: { start: dayStart / 1000, end: dayStart / 1000 + 8.5 * 3600 } },
      regularMarketTime: now / 1000,
    },
    points,
  };
}
function demoSearch(q) {
  const s = q.toUpperCase();
  return Object.keys(DEMO_BASE)
    .filter((k) => k.includes(s))
    .map((k) => ({ symbol: k, name: DEMO_NAMES[k] || k, type: 'EQUITY', exchange: 'Démo' }));
}

// -------------------------------------------------------------- HTTP ----
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon',
};

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

const SYMBOL_RE = /^[A-Za-z0-9.\-=^_]{1,20}$/;

async function api(url, res) {
  try {
    if (url.pathname === '/api/quotes') {
      const symbols = [...new Set((url.searchParams.get('symbols') || '').split(',').filter(Boolean))]
        .filter((s) => SYMBOL_RE.test(s))
        .slice(0, 60);
      const results = await Promise.allSettled(symbols.map(quote));
      const quotes = {};
      const errors = {};
      results.forEach((r, i) => {
        if (r.status === 'fulfilled') quotes[symbols[i]] = r.value;
        else errors[symbols[i]] = r.reason?.message || 'Erreur';
      });
      if (symbols.length && !Object.keys(quotes).length) return send(res, 502, { error: 'Marchés injoignables', errors });
      return send(res, 200, { quotes, errors, demo: DEMO, t: Date.now() });
    }
    if (url.pathname === '/api/chart') {
      const symbol = url.searchParams.get('symbol') || '';
      const range = url.searchParams.get('range') || '1d';
      if (!SYMBOL_RE.test(symbol)) return send(res, 400, { error: 'Symbole invalide' });
      return send(res, 200, await chart(symbol, range));
    }
    if (url.pathname === '/api/search') {
      const q = (url.searchParams.get('q') || '').trim().slice(0, 40);
      if (!q) return send(res, 200, { results: [] });
      return send(res, 200, { results: await search(q) });
    }
    if (url.pathname === '/api/health') return send(res, 200, { ok: true, demo: DEMO });
    return send(res, 404, { error: 'Introuvable' });
  } catch (err) {
    return send(res, err.status || 502, { error: err.message || 'Erreur' });
  }
}

async function serveStatic(url, res) {
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC)) return send(res, 403, 'Interdit', 'text/plain');
  try {
    const s = await stat(file);
    if (!s.isFile()) throw new Error();
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(body);
  } catch {
    // SPA : toute route inconnue renvoie l'application
    const body = await readFile(path.join(PUBLIC, 'index.html'));
    res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
    res.end(body);
  }
}

http
  .createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) return api(url, res);
    return serveStatic(url, res);
  })
  .listen(PORT, () => {
    console.log(`\n  Virtuel — trading virtuel`);
    console.log(`  → http://localhost:${PORT}`);
    console.log(DEMO ? '  Mode démo : cours SIMULÉS\n' : '  Cours réels (Yahoo Finance)\n');
  });
