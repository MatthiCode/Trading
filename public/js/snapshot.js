// Cours publiés toutes les 5 minutes par GitHub Actions sur la branche « donnees »
// (voir .github/workflows/cours.yml). Lus via raw.githubusercontent.com, qui
// autorise les appels depuis une page web : c'est la source fiable sur GitHub Pages.

const BRANCH = 'donnees';

function base() {
  const m = /^([^.]+)\.github\.io$/i.exec(location.hostname);
  const repo = location.pathname.split('/').filter(Boolean)[0];
  if (m && repo) return `https://raw.githubusercontent.com/${m[1]}/${repo}/${BRANCH}/`;
  return null; // hors GitHub Pages : pas d'instantané
}

const fileName = (symbol) => symbol.replace(/[^A-Za-z0-9.-]/g, '_') + '.json';

function timeoutSignal(ms) {
  if (AbortSignal.timeout) return AbortSignal.timeout(ms);
  const c = new AbortController();
  setTimeout(() => c.abort(), ms);
  return c.signal;
}

async function getJSON(url) {
  const res = await fetch(url, { signal: timeoutSignal(8000) });
  if (!res.ok) throw new Error(`Données ${res.status}`);
  return res.json();
}

export const available = () => !!base();

let quotes = null;
let quotesAt = 0;
let quotesLoading = null;
/** Instantané de tous les cours du catalogue : { t, quotes } */
export function snapshot() {
  const url = base();
  if (!url) return Promise.resolve(null);
  if (quotes && Date.now() - quotesAt < 60_000) return Promise.resolve(quotes);
  quotesLoading ??= getJSON(`${url}quotes.json`)
    .then((d) => {
      quotes = d;
      quotesAt = Date.now();
      return d;
    })
    .catch(() => {
      quotesAt = Date.now(); // pas de nouvel essai avant une minute
      return quotes; // en cas d'échec, on garde le précédent
    })
    .finally(() => (quotesLoading = null));
  return quotesLoading;
}

const charts = new Map();
export async function chart(symbol, range) {
  const url = base();
  if (!url) return null;
  let hit = charts.get(symbol);
  if (!hit || Date.now() - hit.at > 5 * 60_000) {
    try {
      hit = { at: Date.now(), data: await getJSON(`${url}charts/${fileName(symbol)}`) };
      charts.set(symbol, hit);
    } catch {
      if (!hit) return null;
    }
  }
  return hit.data?.charts?.[range] || null;
}
