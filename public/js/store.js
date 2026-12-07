// État du jeu, persistant dans le navigateur (localStorage).
export const START_CASH = 1000;
export const ZERO_THRESHOLD = 1; // en dessous de 1 €, on considère le portefeuille à zéro
export const RECAP_HOUR = 12;

const KEY = 'virtuel.v1';
const listeners = new Set();

export const dayKey = (d = new Date()) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};

function fresh() {
  const now = Date.now();
  return {
    v: 1,
    createdAt: now,
    cash: START_CASH,
    positions: {}, // symbol → { symbol, name, type, qty, cost, since }
    tx: [], // transactions
    snapshots: [[now, START_CASH]],
    recaps: [],
    // Partie commencée après midi : premier récap demain
    lastRecap: { date: new Date().getHours() >= RECAP_HOUR ? dayKey() : null, t: now, value: START_CASH, prices: {} },
    resets: 0,
    runStart: now,
    realized: 0,
    onboarded: false,
    notif: false,
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    return s && s.v === 1 ? { ...fresh(), ...s } : null;
  } catch {
    return null;
  }
}

export const state = load() || fresh();

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* stockage plein : on ignore */
  }
  for (const fn of listeners) fn();
}
export const onChange = (fn) => (listeners.add(fn), () => listeners.delete(fn));

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

// ------------------------------------------------------------- valeurs ----
export function holdings(prices) {
  let value = 0;
  let cost = 0;
  let complete = true;
  for (const p of Object.values(state.positions)) {
    const q = prices.get(p.symbol);
    cost += p.cost;
    if (!q) {
      complete = false;
      value += p.cost; // à défaut, on estime au prix d'achat
      continue;
    }
    value += p.qty * q.price;
  }
  return { value, cost, complete };
}

export function total(prices) {
  const h = holdings(prices);
  return { ...h, cash: state.cash, total: state.cash + h.value };
}

// -------------------------------------------------------------- ordres ----
export function buy(quote, amount) {
  amount = Math.round(amount * 100) / 100;
  if (!(amount > 0)) throw new Error('Indiquez un montant.');
  if (amount > state.cash + 0.001) throw new Error('Liquidités insuffisantes.');
  const qty = amount / quote.price;
  const pos = state.positions[quote.symbol] || {
    symbol: quote.symbol,
    name: quote.displayName || quote.shortName || quote.name,
    type: quote.type,
    qty: 0,
    cost: 0,
    since: Date.now(),
  };
  pos.qty += qty;
  pos.cost += amount;
  state.positions[quote.symbol] = pos;
  state.cash = Math.max(0, Math.round((state.cash - amount) * 100) / 100);
  const tx = { id: uid(), t: Date.now(), side: 'buy', symbol: quote.symbol, name: pos.name, qty, price: quote.price, amount };
  state.tx.unshift(tx);
  save();
  return tx;
}

export function sell(quote, amount, all = false) {
  const pos = state.positions[quote.symbol];
  if (!pos) throw new Error('Vous ne détenez pas cet actif.');
  const value = pos.qty * quote.price;
  if (!all) {
    amount = Math.round(amount * 100) / 100;
    if (!(amount > 0)) throw new Error('Indiquez un montant.');
    if (amount > value + 0.01) throw new Error('Montant supérieur à votre position.');
    if (amount >= value * 0.999) all = true;
  }
  const qty = all ? pos.qty : amount / quote.price;
  const proceeds = Math.round(qty * quote.price * 100) / 100;
  const costPart = pos.cost * (qty / pos.qty);
  const pnl = proceeds - costPart;
  if (all) delete state.positions[quote.symbol];
  else {
    pos.qty -= qty;
    pos.cost -= costPart;
  }
  state.cash = Math.round((state.cash + proceeds) * 100) / 100;
  state.realized += pnl;
  const tx = { id: uid(), t: Date.now(), side: 'sell', symbol: quote.symbol, name: pos.name, qty, price: quote.price, amount: proceeds, pnl };
  state.tx.unshift(tx);
  if (state.tx.length > 1000) state.tx.length = 1000;
  save();
  return tx;
}

// ---------------------------------------------------- historique valeur ----
let lastSnap = 0;
export function snapshot(value, force = false) {
  const now = Date.now();
  if (!force && now - lastSnap < 60_000) return;
  lastSnap = now;
  const s = state.snapshots;
  s.push([now, Math.round(value * 100) / 100]);
  // Compactage : 2 min de résolution sur 48 h, 1 h au-delà
  const out = [];
  for (const p of s) {
    const prev = out[out.length - 1];
    const gap = now - p[0] < 48 * 3600e3 ? 120e3 : 3600e3;
    if (prev && p[0] - prev[0] < gap && p !== s[s.length - 1]) continue;
    out.push(p);
  }
  state.snapshots = out.slice(-4000);
  save();
}

// ------------------------------------------------------- remise à zéro ----
export function checkZero(prices) {
  const t = total(prices);
  if (!t.complete) return null;
  if (t.total >= ZERO_THRESHOLD) return null;
  const lost = START_CASH - t.total;
  state.resets += 1;
  state.positions = {};
  state.cash = START_CASH;
  state.runStart = Date.now();
  // Le recrédit n'est pas un gain : on décale la référence du récap
  state.lastRecap.value += START_CASH - t.total;
  state.tx.unshift({ id: uid(), t: Date.now(), side: 'reset', amount: START_CASH, lost });
  state.snapshots.push([Date.now(), START_CASH]);
  save();
  return { run: state.resets + 1 };
}

// ------------------------------------------------------------ récap 12h ----
export function nextRecapTime(now = new Date()) {
  const d = new Date(now);
  d.setHours(RECAP_HOUR, 0, 0, 0);
  if (d <= now || state.lastRecap.date === dayKey(now)) d.setDate(d.getDate() + 1);
  return d;
}

export function recapDue(now = new Date()) {
  const noon = new Date(now);
  noon.setHours(RECAP_HOUR, 0, 0, 0);
  return now >= noon && state.lastRecap.date !== dayKey(now);
}

export function makeRecap(prices) {
  const t = total(prices);
  const ref = state.lastRecap;
  const change = t.total - ref.value;
  const movers = Object.values(state.positions)
    .map((p) => {
      const q = prices.get(p.symbol);
      if (!q) return null;
      const base = ref.prices?.[p.symbol] && p.since <= ref.t ? ref.prices[p.symbol] : p.cost / p.qty;
      return { symbol: p.symbol, name: p.name, pct: q.price / base - 1, value: p.qty * q.price };
    })
    .filter(Boolean)
    .sort((a, b) => b.pct - a.pct);
  const trades = state.tx.filter((x) => x.t > ref.t && x.side !== 'reset').length;
  const pricesNow = {};
  for (const p of Object.values(state.positions)) {
    const q = prices.get(p.symbol);
    if (q) pricesNow[p.symbol] = q.price;
  }
  const recap = {
    id: uid(),
    date: dayKey(),
    t: Date.now(),
    since: ref.t,
    from: ref.value,
    to: t.total,
    change,
    pct: ref.value > 0 ? change / ref.value : 0,
    cash: t.cash,
    invested: t.value,
    movers,
    trades,
    sinceStart: t.total - START_CASH,
    series: state.snapshots.filter((s) => s[0] >= ref.t).map((s) => s[1]).concat([t.total]),
  };
  state.recaps.unshift(recap);
  if (state.recaps.length > 365) state.recaps.length = 365;
  state.lastRecap = { date: recap.date, t: recap.t, value: t.total, prices: pricesNow };
  save();
  return recap;
}
