// Accès aux cours + abonnement temps réel (polling léger).
// Deux modes, choisis automatiquement au démarrage :
//  - « serveur »    : l'app est servie par server.js, qui relaie les cours (./api/…)
//  - « navigateur » : hébergement statique (GitHub Pages), le navigateur va chercher
//                     les cours lui-même (voir sources.js)
import { createMarket } from './market.js';
import * as sources from './sources.js';
import * as snap from './snapshot.js';

const listeners = new Set();
export const prices = new Map(); // symbol → quote
export const status = { online: true, demo: false, mode: null, delayed: false, unavailable: 0, lastUpdate: 0, error: null };

const wanted = new Map(); // owner → Set(symbols)
let timer = null;
let relayMarket = null; // Yahoo via relais publics (secours)
let cryptoMarket = null; // Binance en direct

async function getJSON(url) {
  const res = await fetch(url, { cache: 'no-store' });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Erreur ${res.status}`);
  return body;
}

let modePromise = null;
export function init() {
  modePromise ??= (async () => {
    try {
      const res = await fetch('./api/health', { cache: 'no-store' });
      const h = await res.json();
      if (res.ok && h.ok) {
        status.mode = 'server';
        status.demo = !!h.demo;
        return status.mode;
      }
    } catch {
      /* pas de serveur : hébergement statique */
    }
    status.mode = 'browser';
    relayMarket = createMarket({ yahoo: sources.yahoo, quoteTtl: 15_000 });
    const noYahoo = () => Promise.reject(new Error('Binance seulement'));
    cryptoMarket = createMarket({ yahoo: noYahoo, binance: sources.binance, quoteTtl: 10_000 });
    return status.mode;
  })();
  return modePromise;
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

export const failures = new Map(); // symbol → { message, status }

function setQuote(sym, q) {
  q.prevPrice = prices.get(sym)?.price;
  prices.set(sym, q);
  failures.delete(sym);
}

function updateOnline(anyOk) {
  status.online = anyOk || prices.size > 0;
  status.unavailable = [...failures.values()].filter((f) => f.status !== 404).length;
  status.lastUpdate = Date.now();
}

// Mode serveur : un seul appel groupé
async function refreshServer(symbols) {
  try {
    for (let i = 0; i < symbols.length; i += 40) {
      const chunk = symbols.slice(i, i + 40);
      const data = await getJSON(`./api/quotes?symbols=${encodeURIComponent(chunk.join(','))}`);
      status.demo = !!data.demo;
      const changed = new Set();
      for (const [sym, q] of Object.entries(data.quotes || {})) {
        setQuote(sym, q);
        changed.add(sym);
      }
      for (const [sym, message] of Object.entries(data.errors || {})) {
        failures.set(sym, { message, status: /introuvable|not found|no data/i.test(message) ? 404 : 0 });
      }
      updateOnline(changed.size > 0);
      emit(changed);
    }
  } catch (err) {
    for (const s of symbols) if (!prices.has(s)) failures.set(s, { message: err.message, status: 0 });
    status.online = false;
    status.error = err.message;
    emit(new Set());
  }
}

// Mode navigateur : chaque cours est affiché dès qu'il arrive
const pending = new Map(); // symbol → promesse en cours
function loadOne(sym) {
  if (pending.has(sym)) return pending.get(sym);
  const p = browserQuote(sym)
    .then(
      (q) => {
        setQuote(sym, q);
        updateOnline(true);
        emit(new Set([sym]));
        return true;
      },
      (err) => {
        failures.set(sym, { message: err.message, status: err.status || 0 });
        updateOnline(false);
        emit(new Set([sym]));
        return false;
      },
    )
    .finally(() => pending.delete(sym));
  pending.set(sym, p);
  return p;
}

/** Rafraîchit les cours demandés (par défaut, ceux de tous les écrans ouverts). */
export async function refresh(symbols = allWanted()) {
  if (!symbols.length) return;
  if ((await init()) === 'server') return refreshServer(symbols);
  await Promise.all(symbols.map(loadOne));
}

export async function startPolling() {
  stopPolling();
  // Plus espacé en mode navigateur pour ménager les relais publics
  const ms = (await init()) === 'server' ? 10_000 : 20_000;
  timer = setInterval(() => {
    if (document.visibilityState === 'visible') refresh();
  }, ms);
}
export function stopPolling() {
  clearInterval(timer);
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refresh();
});

const chartCache = new Map();
export async function getChart(symbol, range) {
  const key = symbol + range;
  const hit = chartCache.get(key);
  if (hit && Date.now() - hit.t < (range === '1d' ? 20_000 : 120_000)) return hit.data;
  const data =
    (await init()) === 'server'
      ? await getJSON(`./api/chart?symbol=${encodeURIComponent(symbol)}&range=${range}`)
      : await browserChart(symbol, range);
  chartCache.set(key, { t: Date.now(), data });
  return data;
}

export async function search(q) {
  if ((await init()) === 'server') return (await getJSON(`./api/search?q=${encodeURIComponent(q)}`)).results || [];
  return relayMarket.search(q);
}

// ---------------------------------------------------- mode navigateur ----
// Ordre des sources : Binance en direct (crypto) → instantané GitHub Actions
// (toutes les 5 min) → Yahoo via relais publics.
const isCrypto = (s) => /-EUR$/.test(s);

async function browserQuote(symbol) {
  if (isCrypto(symbol)) {
    try {
      return await cryptoMarket.quote(symbol);
    } catch {
      /* on passe à la suite */
    }
  }
  const data = await snap.snapshot();
  const q = data?.quotes?.[symbol];
  // Un instantané de plus de 2 h signifie que la mise à jour automatique est en panne
  if (q && Date.now() - data.t < 2 * 3600e3) {
    if (!isCrypto(symbol)) status.delayed = true;
    return { ...q, snapshotAt: data.t };
  }
  try {
    return await relayMarket.quote(symbol);
  } catch (err) {
    if (q) return { ...q, snapshotAt: data.t };
    throw err;
  }
}

async function browserChart(symbol, range) {
  if (isCrypto(symbol)) {
    try {
      return await cryptoMarket.chart(symbol, range);
    } catch {
      /* on passe à la suite */
    }
  }
  const c = await snap.chart(symbol, range);
  if (c?.points?.length) return c;
  return relayMarket.chart(symbol, range);
}
