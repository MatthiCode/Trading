// Accès aux cours + abonnement temps réel (polling léger).
const listeners = new Set();
export const prices = new Map(); // symbol → quote
export const status = { online: true, demo: false, lastUpdate: 0, error: null };

const wanted = new Map(); // owner → Set(symbols)
let timer = null;
let inflight = null;
const POLL_MS = 10_000;

async function getJSON(url) {
  const res = await fetch(url, { cache: 'no-store' });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Erreur ${res.status}`);
  return body;
}

export function onPrices(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(changed) {
  for (const fn of listeners) fn(changed);
}

/** Déclare les symboles dont un écran a besoin (remplace la liste précédente de ce « owner »). */
export function watch(owner, symbols) {
  wanted.set(owner, new Set(symbols));
  refresh();
}
export function unwatch(owner) {
  wanted.delete(owner);
}

function allWanted() {
  const s = new Set();
  for (const set of wanted.values()) for (const x of set) s.add(x);
  return [...s];
}

export async function refresh(symbols = allWanted()) {
  if (!symbols.length) return;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const chunks = [];
      for (let i = 0; i < symbols.length; i += 40) chunks.push(symbols.slice(i, i + 40));
      const changed = new Set();
      for (const chunk of chunks) {
        const data = await getJSON(`/api/quotes?symbols=${encodeURIComponent(chunk.join(','))}`);
        status.demo = !!data.demo;
        for (const [sym, q] of Object.entries(data.quotes || {})) {
          const old = prices.get(sym);
          q.prevPrice = old?.price;
          prices.set(sym, q);
          changed.add(sym);
        }
      }
      status.online = true;
      status.error = null;
      status.lastUpdate = Date.now();
      emit(changed);
    } catch (err) {
      status.online = false;
      status.error = err.message;
      emit(new Set());
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export function startPolling() {
  stopPolling();
  timer = setInterval(() => {
    if (document.visibilityState === 'visible') refresh();
  }, POLL_MS);
}
export function stopPolling() {
  clearInterval(timer);
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refresh();
});

export async function quoteOnce(symbol) {
  if (!prices.has(symbol)) await refresh([symbol]);
  return prices.get(symbol);
}

const chartCache = new Map();
export async function getChart(symbol, range) {
  const key = symbol + range;
  const hit = chartCache.get(key);
  if (hit && Date.now() - hit.t < (range === '1d' ? 20_000 : 120_000)) return hit.data;
  const data = await getJSON(`/api/chart?symbol=${encodeURIComponent(symbol)}&range=${range}`);
  chartCache.set(key, { t: Date.now(), data });
  return data;
}

export async function search(q) {
  const data = await getJSON(`/api/search?q=${encodeURIComponent(q)}`);
  return data.results || [];
}
