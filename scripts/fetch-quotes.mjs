// Récupère les cours réels (Yahoo Finance) pour tout le catalogue et les écrit
// dans un dossier publié sur la branche « donnees ». Lancé par GitHub Actions.
//   node scripts/fetch-quotes.mjs <dossier-de-sortie>
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createMarket, RANGES } from '../public/js/market.js';
import { CATALOG } from '../public/js/catalog.js';

const OUT = process.argv[2] || 'out';
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const HOSTS = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];

async function yahoo(p) {
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(HOSTS[attempt % 2] + p, {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        signal: AbortSignal.timeout(10_000),
      });
      if (res.status === 404) return await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 150).replace(/\s+/g, ' ')}`);
      return await res.json();
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
    }
  }
  throw lastErr;
}

export const fileName = (symbol) => symbol.replace(/[^A-Za-z0-9.-]/g, '_') + '.json';

const market = createMarket({ yahoo, quoteTtl: 60_000 });
const symbols = CATALOG.map((c) => c.symbol);

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]).then((v) => ({ ok: true, v }), (e) => ({ ok: false, e }));
      }
    }),
  );
  return out;
}

await mkdir(path.join(OUT, 'charts'), { recursive: true });
const quotes = {};
const errors = {};
const results = await pool(symbols, 4, async (s) => {
  const q = await market.quote(s);
  const charts = {};
  for (const r of Object.keys(RANGES)) {
    try {
      charts[r] = await market.chart(s, r);
    } catch (e) {
      console.warn(`  ${s} ${r}: ${e.message}`);
    }
  }
  await writeFile(path.join(OUT, 'charts', fileName(s)), JSON.stringify({ t: Date.now(), symbol: s, charts }));
  return q;
});
results.forEach((r, k) => {
  if (r.ok) quotes[symbols[k]] = r.v;
  else errors[symbols[k]] = r.e.message;
});
const ok = Object.keys(quotes).length;
console.log(`${ok}/${symbols.length} cours récupérés`);
// Annotations GitHub : la cause des échecs est visible dans le résumé de la tâche
const errs = Object.entries(errors);
errs.slice(0, 5).forEach(([s, e]) => console.log(`::warning title=Échec ${s}::${String(e).slice(0, 300)}`));
if (!ok) {
  console.log(`::error title=Aucun cours récupéré::${errs[0]?.[1] || 'cause inconnue'}`);
  process.exit(1);
}
await writeFile(path.join(OUT, 'quotes.json'), JSON.stringify({ t: Date.now(), quotes, errors }));
