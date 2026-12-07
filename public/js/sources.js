// Accès aux sources de cours directement depuis le navigateur (mode GitHub Pages).
// Yahoo Finance n'autorise pas les appels depuis une page web : on passe par des
// relais CORS publics, essayés dans l'ordre. Le dernier relais qui a fonctionné est
// mémorisé, et un relais en panne est mis de côté quelques minutes.

const YAHOO_HOSTS = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];

export const RELAYS = [
  { name: 'direct', wrap: (u) => u },
  { name: 'corsproxy.io', wrap: (u) => `https://corsproxy.io/?url=${encodeURIComponent(u)}` },
  { name: 'allorigins', wrap: (u) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}` },
  { name: 'codetabs', wrap: (u) => `https://api.codetabs.com/v1/proxy/?quest=${encodeURIComponent(u)}` },
  { name: 'corsfix', wrap: (u) => `https://proxy.corsfix.com/?${u}` },
];

const PREF_KEY = 'virtuel.relay';
const down = new Map(); // index → date de fin de mise à l'écart
export const relayStatus = { current: null, lastError: null };

function preferred() {
  const i = Number(localStorage.getItem(PREF_KEY));
  return Number.isInteger(i) && i >= 0 && i < RELAYS.length ? i : 1;
}

function timeoutSignal(ms) {
  if (AbortSignal.timeout) return AbortSignal.timeout(ms);
  const c = new AbortController();
  setTimeout(() => c.abort(), ms);
  return c.signal;
}

async function getJSON(url, timeout) {
  const res = await fetch(url, { signal: timeoutSignal(timeout), cache: 'no-store' });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    const err = new Error(`Réponse invalide (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return { status: res.status, json };
}

// Limite le nombre d'appels simultanés vers les relais publics
let active = 0;
const queue = [];
function limit(fn) {
  return new Promise((resolve, reject) => {
    const run = () => {
      active++;
      fn()
        .then(resolve, reject)
        .finally(() => {
          active--;
          queue.shift()?.();
        });
    };
    if (active < 4) run();
    else queue.push(run);
  });
}

const looksLikeYahoo = (j) => j && typeof j === 'object' && ('chart' in j || 'quotes' in j || 'finance' in j || 'spark' in j);

export function yahoo(path) {
  return limit(async () => {
    const first = preferred();
    const order = [first, ...RELAYS.map((_, i) => i).filter((i) => i !== first)];
    const now = Date.now();
    const usable = order.filter((i) => (down.get(i) || 0) <= now);
    // Tous les relais ont échoué récemment : on n'attend pas, on réessaiera plus tard
    if (!usable.length) throw new Error('Relais de cours indisponibles');
    let lastErr;
    let attempt = 0;
    for (const i of usable) {
      const url = RELAYS[i].wrap(YAHOO_HOSTS[attempt++ % 2] + path);
      try {
        const { json } = await getJSON(url, 5000);
        if (!looksLikeYahoo(json)) throw new Error('Réponse inattendue du relais');
        if (i !== first) localStorage.setItem(PREF_KEY, String(i));
        down.delete(i);
        relayStatus.current = RELAYS[i].name;
        relayStatus.lastError = null;
        return json;
      } catch (err) {
        lastErr = err;
        // L'appel direct échoue toujours pour cause de CORS : on l'écarte longtemps
        down.set(i, Date.now() + (i === 0 ? 30 * 60_000 : 2 * 60_000));
      }
    }
    relayStatus.lastError = lastErr?.message || 'Relais injoignables';
    throw new Error('Cours indisponibles : aucun relais ne répond');
  });
}

// Binance publie ses cours avec les en-têtes CORS : pas besoin de relais.
const BINANCE_HOSTS = ['https://data-api.binance.vision', 'https://api.binance.com'];
export async function binance(path) {
  let lastErr;
  for (const host of BINANCE_HOSTS) {
    try {
      const { status, json } = await getJSON(host + path, 6000);
      if (status === 400 || status === 404) {
        const err = new Error(json?.msg || 'Paire inconnue');
        err.status = status;
        throw err;
      }
      if (status >= 300) throw new Error(`Binance ${status}`);
      return json;
    } catch (err) {
      if (err.status === 400 || err.status === 404) throw err;
      lastErr = err;
    }
  }
  throw lastErr;
}
