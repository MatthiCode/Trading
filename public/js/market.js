// Données de marché, communes au navigateur (GitHub Pages) et au serveur Node.
// Les requêtes réseau sont confiées à des « fetchers » fournis par l'appelant :
//   yahoo(path)   → JSON de Yahoo Finance (chemin + query, sans l'hôte)
//   binance(path) → JSON de l'API publique Binance (facultatif, cryptos en EUR)

export const RANGES = {
  '1d': { interval: '5m', ttl: 15_000 },
  '5d': { interval: '30m', ttl: 60_000 },
  '1mo': { interval: '60m', ttl: 5 * 60_000 },
  '1y': { interval: '1d', ttl: 30 * 60_000 },
  '5y': { interval: '1wk', ttl: 60 * 60_000 },
};

const BINANCE_KLINES = {
  '1d': ['5m', 288],
  '5d': ['30m', 240],
  '1mo': ['2h', 360],
  '1y': ['1d', 365],
  '5y': ['1w', 260],
};

// Devises cotées en centièmes (pence, cents…)
const MINOR = { GBp: ['GBP', 100], GBX: ['GBP', 100], ZAc: ['ZAR', 100], ILA: ['ILS', 100] };
const TRADABLE = new Set(['EQUITY', 'ETF', 'CRYPTOCURRENCY', 'MUTUALFUND']);

const round = (n, d = 6) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 10 ** d) / 10 ** d);

function downsample(points, max) {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  const out = [];
  for (let i = 0; i < max; i++) out.push(points[Math.round(i * step)]);
  return out;
}

function notFound(msg = 'Symbole introuvable') {
  const err = new Error(msg);
  err.status = 404;
  return err;
}

export function createMarket({ yahoo, binance, quoteTtl = 10_000 }) {
  const cache = new Map();
  const noBinance = new Set(); // paires absentes de Binance

  function cached(key, ttl, fn) {
    const now = Date.now();
    const hit = cache.get(key);
    if (hit && now - hit.t < hit.ttl) return hit.promise;
    const promise = fn().catch((err) => {
      cache.delete(key);
      throw err;
    });
    cache.set(key, { t: now, ttl, promise });
    if (cache.size > 1500) for (const [k, v] of cache) if (now - v.t > v.ttl) cache.delete(k);
    return promise;
  }

  // ------------------------------------------------------------ Yahoo ----
  function rawChart(symbol, range) {
    const cfg = RANGES[range];
    if (!cfg) return Promise.reject(new Error('Période invalide'));
    const ttl = range === '1d' ? Math.min(cfg.ttl, quoteTtl) : cfg.ttl;
    return cached(`chart:${symbol}:${range}`, ttl, async () => {
      const json = await yahoo(
        `/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${cfg.interval}&includePrePost=false`,
      );
      const result = json?.chart?.result?.[0];
      if (!result) throw notFound(json?.chart?.error?.description);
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

  async function fxToEur(currency) {
    if (!currency || currency === 'EUR') return 1;
    let cur = currency;
    let minor = 1;
    if (MINOR[currency]) [cur, minor] = MINOR[currency];
    if (cur === 'EUR') return minor;
    const rate = await cached(`fx:${cur}`, 60_000, async () => {
      const { meta, points } = await rawChart(`EUR${cur}=X`, '1d');
      const r = meta.regularMarketPrice ?? points.at(-1)?.[1];
      if (!r) throw new Error(`Taux ${cur} indisponible`);
      return r;
    });
    return rate * minor;
  }

  function isOpen(meta) {
    if (meta.instrumentType === 'CRYPTOCURRENCY' || meta.instrumentType === 'CURRENCY') return true;
    const reg = meta.currentTradingPeriod?.regular;
    if (!reg) return false;
    const now = Date.now() / 1000;
    return now >= reg.start && now < reg.end;
  }

  async function yahooQuote(symbol) {
    const { meta, points } = await rawChart(symbol, '1d');
    const div = await fxToEur(meta.currency);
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
      dayHigh: meta.regularMarketDayHigh != null ? round(meta.regularMarketDayHigh / div) : null,
      dayLow: meta.regularMarketDayLow != null ? round(meta.regularMarketDayLow / div) : null,
      marketOpen: isOpen(meta),
      time: (meta.regularMarketTime || Date.now() / 1000) * 1000,
      spark: downsample(points, 48).map(([, p]) => round(p / div)),
    };
  }

  async function yahooChart(symbol, range) {
    const { meta, points } = await rawChart(symbol, range);
    const div = await fxToEur(meta.currency);
    const prev =
      range === '1d' ? meta.previousClose ?? meta.chartPreviousClose : meta.chartPreviousClose ?? points[0]?.[1];
    const pts = downsample(points, 300).map(([t, p]) => [t, round(p / div)]);
    const live = meta.regularMarketPrice;
    if (range === '1d' && live != null && pts.length) pts[pts.length - 1] = [pts.at(-1)[0], round(live / div)];
    return { symbol, range, prevClose: prev != null ? round(prev / div) : null, points: pts };
  }

  // ---------------------------------------------------------- Binance ----
  // Cryptos cotées en euros : source directe, fiable depuis le navigateur.
  const pairOf = (symbol) => {
    const m = /^([A-Z0-9]{2,10})-EUR$/.exec(symbol);
    return m && binance && !noBinance.has(symbol) ? `${m[1]}EUR` : null;
  };

  async function viaBinance(symbol, fn) {
    try {
      return await fn(pairOf(symbol));
    } catch (err) {
      if (err.status === 400 || err.status === 404) noBinance.add(symbol);
      return null; // repli sur Yahoo
    }
  }

  function binanceQuote(symbol) {
    return cached(`bq:${symbol}`, quoteTtl, () =>
      viaBinance(symbol, async (pair) => {
        const [t, k] = await Promise.all([
          binance(`/api/v3/ticker/24hr?symbol=${pair}`),
          binance(`/api/v3/klines?symbol=${pair}&interval=30m&limit=48`),
        ]);
        const price = +t.lastPrice;
        if (!Number.isFinite(price) || price <= 0) throw new Error('Cours indisponible');
        const base = symbol.replace('-EUR', '');
        return {
          symbol,
          name: base,
          shortName: base,
          type: 'CRYPTOCURRENCY',
          exchange: 'Binance',
          currency: 'EUR',
          price,
          prevClose: +t.openPrice || price,
          dayHigh: +t.highPrice || null,
          dayLow: +t.lowPrice || null,
          marketOpen: true,
          time: t.closeTime || Date.now(),
          spark: k.map((r) => +r[4]).concat([price]),
        };
      }),
    );
  }

  function binanceChart(symbol, range) {
    const [interval, limit] = BINANCE_KLINES[range] || BINANCE_KLINES['1d'];
    return cached(`bc:${symbol}:${range}`, RANGES[range]?.ttl ?? 60_000, () =>
      viaBinance(symbol, async (pair) => {
        const k = await binance(`/api/v3/klines?symbol=${pair}&interval=${interval}&limit=${limit}`);
        if (!Array.isArray(k) || !k.length) throw new Error('Graphique indisponible');
        const points = downsample(
          k.map((r) => [Math.min(r[6], Date.now()), +r[4]]),
          300,
        );
        return { symbol, range, prevClose: range === '1d' ? +k[0][1] : null, points };
      }),
    );
  }

  // ----------------------------------------------------------- public ----
  return {
    async quote(symbol) {
      if (pairOf(symbol)) {
        const q = await binanceQuote(symbol);
        if (q) return q;
      }
      return yahooQuote(symbol);
    },
    async chart(symbol, range) {
      if (!RANGES[range]) throw new Error('Période invalide');
      if (pairOf(symbol)) {
        const c = await binanceChart(symbol, range);
        if (c) return c;
      }
      return yahooChart(symbol, range);
    },
    search(q) {
      return cached(`search:${q.toLowerCase()}`, 60 * 60_000, async () => {
        const json = await yahoo(
          `/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=12&newsCount=0&listsCount=0&lang=fr-FR&region=FR`,
        );
        return (json?.quotes || [])
          .filter((r) => r.symbol && TRADABLE.has(r.quoteType))
          .map((r) => ({
            symbol: r.symbol,
            name: r.longname || r.shortname || r.symbol,
            type: r.quoteType,
            exchange: r.exchDisp || r.exchange || '',
          }));
      });
    },
  };
}
