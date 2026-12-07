import * as api from './api.js';
import * as store from './store.js';
import { state, START_CASH } from './store.js';
import { createChart, spark } from './chart.js';
import { CATALOG, CATEGORIES, TYPE_LABEL, catalogName } from './catalog.js';
import * as f from './format.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const view = $('#view');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const haptic = (p = 8) => navigator.vibrate?.(p);
const knownNames = new Map();

// ------------------------------------------------------------- helpers ----
function nameOf(sym, q) {
  return catalogName(sym) || state.positions[sym]?.name || knownNames.get(sym) || q?.shortName || q?.name || sym;
}
function ticker(sym) {
  return sym.replace(/(-EUR|-USD|=F|=X|\.[A-Z]{1,3})$/, '').slice(0, 4);
}
function avatar(sym, owned) {
  const t = ticker(sym);
  return `<span class="avatar ${owned ? 'dark' : ''}" style="font-size:${t.length > 3 ? 10.5 : 12}px" aria-hidden="true">${f.esc(t)}</span>`;
}
function heroFmt(n) {
  const s = f.fmtMoney(n);
  const i = s.lastIndexOf(',');
  return i < 0 ? s : `${s.slice(0, i)}<span class="cents">${s.slice(i)}</span>`;
}
function tween(el, to, fmt, dur = 700) {
  if (!el) return;
  const from = el._v;
  el._v = to;
  cancelAnimationFrame(el._raf);
  if (from == null || reduced || Math.abs(from - to) < 0.005) {
    el.innerHTML = fmt(to);
    return;
  }
  const t0 = performance.now();
  const step = (now) => {
    const p = Math.min(1, (now - t0) / dur);
    const e = 1 - Math.pow(1 - p, 4);
    el.innerHTML = fmt(from + (to - from) * e);
    if (p < 1) el._raf = requestAnimationFrame(step);
  };
  el._raf = requestAnimationFrame(step);
}
function deltaHTML(abs, pct, when) {
  const d = f.dir(abs);
  return `<span class="arr">${f.arrow(abs)}</span><span>${f.fmtSigned(abs)} (${f.fmtPct(pct)})</span>${
    when ? `<span class="when">${when}</span>` : ''
  }`;
}
function setDelta(el, abs, pct, when) {
  if (!el) return;
  el.className = `delta ${f.dir(abs)}`;
  el.innerHTML = deltaHTML(abs, pct, when);
}
const icons = {
  check: '<svg class="check" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" stroke-width="2.4"/></svg>',
  buy: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12l7 7 7-7"/></svg>',
  sell: '<svg viewBox="0 0 24 24"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
  reset: '<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.6"/><path d="M4 4v4.6h4.6"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke-width="2.2"/></svg>',
  chev: '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M9 6l6 6-6 6"/></svg>',
  wallet: '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3"/><rect x="4" y="8" width="16" height="11" rx="2.5"/><circle cx="16" cy="13.5" r="1" class="fill"/></svg>',
  hold: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7.5" opacity=".5"/></svg>',
};

// --------------------------------------------------------------- toasts ----
function toast(html, icon = icons.check) {
  const root = $('#toast-root');
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = `${icon}<span>${html}</span>`;
  root.append(t);
  setTimeout(() => {
    t.classList.add('out');
    t.addEventListener('animationend', () => t.remove(), { once: true });
  }, 2600);
}

function burst(fromEl) {
  if (reduced || !fromEl) return;
  const r = fromEl.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  for (let i = 0; i < 18; i++) {
    const p = document.createElement('i');
    const size = 4 + Math.random() * 5;
    const a = (Math.PI * 2 * i) / 18 + Math.random() * 0.4;
    const dist = 60 + Math.random() * 90;
    Object.assign(p.style, {
      position: 'fixed', left: `${cx}px`, top: `${cy}px`, width: `${size}px`, height: `${size}px`,
      background: i % 3 ? 'var(--fg)' : 'var(--bg)', border: '1px solid var(--fg)',
      borderRadius: i % 2 ? '50%' : '2px', zIndex: 90, pointerEvents: 'none',
    });
    document.body.append(p);
    p.animate(
      [
        { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(a) * dist}px), calc(-50% + ${Math.sin(a) * dist - 30}px)) rotate(${Math.random() * 360}deg) scale(.4)`, opacity: 0 },
      ],
      { duration: 700 + Math.random() * 300, easing: 'cubic-bezier(.2,.8,.2,1)' },
    ).onfinish = () => p.remove();
  }
}

// --------------------------------------------------------------- sheets ----
let openSheets = 0;
function sheet(html, { center = false, onClose, dismissable = true } = {}) {
  const root = $('#sheet-root');
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  const s = document.createElement('div');
  s.className = `sheet ${center ? 'modal-center' : ''}`;
  s.setAttribute('role', 'dialog');
  s.setAttribute('aria-modal', 'true');
  s.innerHTML = (center ? '' : '<div class="grabber"></div>') + html;
  root.append(scrim, s);
  openSheets++;
  document.body.style.overflow = 'hidden';
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    openSheets--;
    scrim.classList.add('out');
    s.classList.add('out');
    s.addEventListener('animationend', () => {
      scrim.remove();
      s.remove();
      if (!openSheets) document.body.style.overflow = '';
    }, { once: true });
    onClose?.();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => e.key === 'Escape' && dismissable && close();
  document.addEventListener('keydown', onKey);
  if (dismissable) scrim.addEventListener('click', () => close());

  // Glisser vers le bas pour fermer
  if (!center && dismissable) {
    let y0 = null;
    let dy = 0;
    const grab = s.querySelector('.grabber');
    const start = (e) => {
      if (s.scrollTop > 0) return;
      y0 = e.clientY;
      dy = 0;
      s.style.transition = 'none';
    };
    grab.addEventListener('pointerdown', start);
    s.addEventListener('pointerdown', (e) => e.target.closest('.grabber, h2, .lead') && start(e));
    window.addEventListener('pointermove', (e) => {
      if (y0 == null) return;
      dy = Math.max(0, e.clientY - y0);
      s.style.transform = `translate(-50%, ${dy}px)`;
    });
    window.addEventListener('pointerup', () => {
      if (y0 == null) return;
      y0 = null;
      s.style.transition = 'transform 300ms var(--ease)';
      if (dy > 120) {
        s.style.transform = 'translate(-50%, 100%)';
        setTimeout(() => close(), 200);
      } else s.style.transform = '';
    });
  }
  setTimeout(() => s.querySelector('[autofocus]')?.focus({ preventScroll: true }), 300);
  return { el: s, close };
}

// ---------------------------------------------------- bouton « maintenir » ----
function holdButton(btn, onConfirm, ms = 650) {
  btn.style.setProperty('--hold-ms', `${ms}ms`);
  let timer = null;
  const start = (e) => {
    if (btn.disabled || btn.classList.contains('done')) return;
    e.preventDefault?.();
    haptic(6);
    btn.classList.add('holding');
    timer = setTimeout(() => {
      timer = null;
      btn.classList.remove('holding');
      onConfirm();
    }, ms);
  };
  const cancel = () => {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
    btn.classList.remove('holding');
  };
  btn.addEventListener('pointerdown', start);
  btn.addEventListener('pointerup', cancel);
  btn.addEventListener('pointerleave', cancel);
  btn.addEventListener('pointercancel', cancel);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  // Clavier : Entrée / Espace maintenus
  btn.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) start(e);
  });
  btn.addEventListener('keyup', (e) => (e.key === 'Enter' || e.key === ' ') && cancel());
}

// -------------------------------------------------------------- routeur ----
let cleanup = [];
let prevHash = '';
const routes = [
  [/^#\/?$/, renderHome, 'home'],
  [/^#\/marches$/, renderMarkets, 'markets'],
  [/^#\/activite$/, renderActivity, 'activity'],
  [/^#\/actif\/(.+)$/, renderAsset, null],
];

function route() {
  cleanup.forEach((fn) => fn());
  cleanup = [];
  const hash = location.hash || '#/';
  const isAsset = hash.startsWith('#/actif/');
  const wasAsset = prevHash.startsWith('#/actif/');
  prevHash = hash;
  for (const [re, fn, tab] of routes) {
    const m = hash.match(re);
    if (!m) continue;
    $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
    $('#tabbar').classList.toggle('hide', isAsset);
    $('#back').hidden = !isAsset;
    $('#brand').hidden = isAsset;
    $('#topbar').classList.toggle('has-back', isAsset);
    $('#topbar-title').textContent = '';
    $('#topbar-title').classList.remove('show');
    view.className = 'view';
    void view.offsetWidth;
    view.classList.add(isAsset ? 'enter-push' : wasAsset ? 'enter-pop' : 'enter');
    window.scrollTo(0, 0);
    fn(m[1] ? decodeURIComponent(m[1]) : undefined);
    return;
  }
  location.hash = '#/';
}

let inAppNavs = 0;
$('#back').addEventListener('click', () => {
  haptic(4);
  if (inAppNavs > 1) history.back();
  else location.hash = '#/marches';
});
window.addEventListener('hashchange', () => inAppNavs++);
window.addEventListener('hashchange', route);
window.addEventListener('scroll', () => {
  const y = window.scrollY;
  $('#topbar').classList.toggle('scrolled', y > 4);
  if ($('#topbar-title').textContent) $('#topbar-title').classList.toggle('show', y > 130);
}, { passive: true });

// ======================================================== PORTEFEUILLE ====
function renderHome() {
  const t = store.total(api.prices);
  view.innerHTML = `
    <section class="hero">
      <div class="eyebrow" id="hero-label">Valeur totale</div>
      <div class="hero-value" id="total" aria-live="polite"></div>
      <div class="delta" id="delta"></div>
    </section>
    <div class="chart" id="pchart"></div>
    <div class="ranges" id="pranges" role="tablist">
      <span class="range-pill"></span>
      ${[['1d', '1J'], ['1w', '1S'], ['1m', '1M'], ['all', 'Tout']].map(([k, l]) => `<button class="range" data-r="${k}" role="tab">${l}</button>`).join('')}
    </div>
    <div class="tiles">
      <div class="tile"><div class="tile-label">Liquidités</div><div class="tile-value" id="cash"></div></div>
      <div class="tile"><div class="tile-label">Investi</div><div class="tile-value" id="invested"></div></div>
    </div>
    <div class="alloc" aria-hidden="true"><span id="alloc-bar" style="width:0%"></span></div>
    <div class="alloc-legend"><span id="alloc-inv"></span><span id="alloc-cash"></span></div>
    <button class="recap-cta" id="recap-cta">
      <span class="clock">${icons.clock}</span>
      <span><b>Récap de midi</b><span id="recap-when"></span></span>
      <span class="chev">${icons.chev}</span>
    </button>
    <h2 class="section-title">Vos placements <small id="pos-count"></small></h2>
    <div class="list" id="positions"></div>
  `;

  const totalEl = $('#total');
  totalEl._v = homeTotalShown ?? (state.onboarded ? null : 0);
  let range = sessionStorage.getItem('prange') || '1d';
  let scrubbing = false;
  const chart = createChart($('#pchart'), {
    height: 200,
    onScrub(p) {
      scrubbing = !!p;
      if (!p) return update();
      $('#hero-label').textContent = f.fmtChartDate(p.t, range === 'all' ? '1y' : range === '1w' ? '5d' : range);
      totalEl._v = p.v;
      totalEl.innerHTML = heroFmt(p.v);
      setDelta($('#delta'), p.v - p.first, p.first ? (p.v - p.first) / p.first : 0, '');
    },
  });

  function series() {
    const now = Date.now();
    const from = { '1d': now - 864e5, '1w': now - 7 * 864e5, '1m': now - 30 * 864e5, all: 0 }[range];
    const pts = state.snapshots.filter((s) => s[0] >= from);
    const prior = state.snapshots.filter((s) => s[0] < from).at(-1);
    if (prior && range !== 'all') pts.unshift([from, prior[1]]);
    const cur = store.total(api.prices).total;
    pts.push([now, cur]);
    return pts;
  }
  function drawChart(animate) {
    const pts = series();
    chart.set(pts.length >= 2 ? pts : [], { animate, baseline: pts[0]?.[1] });
    let empty = $('#pchart .chart-empty');
    if (pts.length < 3) {
      if (!empty) {
        empty = document.createElement('div');
        empty.className = 'chart-empty';
        $('#pchart').append(empty);
      }
      empty.textContent = 'Votre courbe se dessinera au fil du temps, à chaque visite.';
    } else empty?.remove();
  }
  function setRange(r, animate = true) {
    range = r;
    sessionStorage.setItem('prange', r);
    rangePill($('#pranges'), r);
    drawChart(animate);
    update();
  }
  $$('#pranges .range').forEach((b) =>
    b.addEventListener('click', () => {
      haptic(4);
      setRange(b.dataset.r);
    }),
  );

  function update() {
    const t = store.total(api.prices);
    homeTotalShown = t.total;
    if (!scrubbing) {
      $('#hero-label').textContent = 'Valeur totale';
      tween(totalEl, t.total, heroFmt);
      const pl = t.total - START_CASH;
      setDelta($('#delta'), pl, pl / START_CASH, state.resets ? `partie n°${state.resets + 1}` : 'depuis le départ');
    }
    tween($('#cash'), t.cash, f.fmtMoney);
    tween($('#invested'), t.value, f.fmtMoney);
    const share = t.total > 0 ? t.value / t.total : 0;
    $('#alloc-bar').style.width = `${(share * 100).toFixed(1)}%`;
    $('#alloc-inv').textContent = `${Math.round(share * 100)} % investi`;
    $('#alloc-cash').textContent = `${100 - Math.round(share * 100)} % disponible`;
    updateRecapCta();
    renderPositions();
  }

  function renderPositions() {
    const list = $('#positions');
    const pos = Object.values(state.positions).sort((a, b) => {
      const qa = api.prices.get(a.symbol);
      const qb = api.prices.get(b.symbol);
      return (qb ? qb.price * b.qty : b.cost) - (qa ? qa.price * a.qty : a.cost);
    });
    $('#pos-count').textContent = pos.length ? `${pos.length} actif${pos.length > 1 ? 's' : ''}` : '';
    if (!pos.length) {
      if (!list.querySelector('.empty'))
        list.innerHTML = `
        <div class="empty">
          <div class="empty-icon">${icons.wallet}</div>
          <h3>Aucun placement pour l’instant</h3>
          <p>Vos ${f.fmtMoney(state.cash)} attendent. Commencez par un ETF : c’est simple et diversifié.</p>
          <a class="btn small" href="#/marches">Explorer les marchés</a>
        </div>`;
      return;
    }
    const order = pos.map((p) => p.symbol).join();
    if (list.dataset.order !== order) {
      list.dataset.order = order;
      list.innerHTML = pos
        .map(
          (p) => `
        <a class="row" href="#/actif/${encodeURIComponent(p.symbol)}" data-sym="${f.esc(p.symbol)}">
          ${avatar(p.symbol, true)}
          <div class="row-main">
            <div class="row-title">${f.esc(nameOf(p.symbol))}</div>
            <div class="row-sub" data-k="sub"></div>
          </div>
          <span data-k="spark"></span>
          <div class="row-end">
            <div class="row-price num" data-k="price"></div>
            <div class="row-change" data-k="change"></div>
          </div>
        </a>`,
        )
        .join('');
    }
    for (const p of pos) {
      const row = list.querySelector(`[data-sym="${CSS.escape(p.symbol)}"]`);
      const q = api.prices.get(p.symbol);
      const value = q ? p.qty * q.price : p.cost;
      const pl = value - p.cost;
      row.querySelector('[data-k="sub"]').textContent = `${f.fmtQty(p.qty)} part${p.qty >= 2 ? 's' : ''}`;
      const priceEl = row.querySelector('[data-k="price"]');
      const old = priceEl._v;
      priceEl._v = value;
      priceEl.textContent = q ? f.fmtMoney(value) : '…';
      if (old != null && Math.abs(old - value) > 0.004) flash(priceEl, value > old);
      row.querySelector('[data-k="change"]').textContent = `${f.arrow(pl)} ${f.fmtSigned(pl)}`;
      if (q) row.querySelector('[data-k="spark"]').innerHTML = spark(q.spark, { baseline: q.prevClose });
    }
  }

  function updateRecapCta() {
    const last = state.recaps[0];
    const next = store.nextRecapTime();
    $('#recap-when').textContent = `Prochain dans ${f.fmtCountdown(next - Date.now())}${last ? ' · voir le dernier' : ''}`;
  }
  $('#recap-cta').addEventListener('click', () => {
    haptic(4);
    if (state.recaps[0]) openRecap(state.recaps[0]);
    else toast(`Premier récap ${store.nextRecapTime().getDate() === new Date().getDate() ? 'aujourd’hui' : 'demain'} à midi`, icons.clock);
  });

  setRange(range, true);
  const off1 = api.onPrices(() => {
    update();
    if (!scrubbing) chart.live(store.total(api.prices).total);
  });
  const off2 = store.onChange(() => {
    update();
    drawChart(false);
  });
  const iv = setInterval(updateRecapCta, 30_000);
  cleanup.push(off1, off2, () => clearInterval(iv), () => chart.destroy());
}
let homeTotalShown = null;

function flash(el, up) {
  el.classList.remove('tick-up', 'tick-down');
  void el.offsetWidth;
  el.classList.add(up ? 'tick-up' : 'tick-down');
}

function rangePill(container, key) {
  const btn = container.querySelector(`[data-r="${key}"]`);
  const pill = container.querySelector('.range-pill');
  container.querySelectorAll('.range').forEach((b) => {
    b.classList.toggle('active', b === btn);
    b.setAttribute('aria-selected', b === btn);
  });
  if (!btn || !pill) return;
  requestAnimationFrame(() => {
    pill.style.width = `${btn.offsetWidth}px`;
    pill.style.transform = `translateX(${btn.offsetLeft}px)`;
  });
}

// ============================================================ MARCHÉS ====
function renderMarkets() {
  let cat = sessionStorage.getItem('mcat') || 'all';
  let query = '';
  let remote = [];
  view.innerHTML = `
    <h1 class="page-title">Marchés</h1>
    <label class="search">
      ${icons.search}
      <input id="q" type="search" placeholder="Rechercher : Apple, CAC, Bitcoin…" autocomplete="off" enterkeyhint="search" aria-label="Rechercher un actif" />
      <button class="clear" id="q-clear" aria-label="Effacer" hidden>${icons.x}</button>
    </label>
    <div class="chips" id="chips">
      <button class="chip" data-c="all">Tout</button>
      ${state.positions && Object.keys(state.positions).length ? '<button class="chip" data-c="mine">Mes actifs</button>' : ''}
      ${CATEGORIES.map((c) => `<button class="chip" data-c="${c.id}">${c.label}</button>`).join('')}
    </div>
    <p class="hint" id="hint"></p>
    <div class="list" id="mlist"></div>
  `;

  function items() {
    if (query) {
      const q = query.toLowerCase();
      const local = CATALOG.filter((c) => c.name.toLowerCase().includes(q) || c.symbol.toLowerCase().includes(q));
      const seen = new Set(local.map((c) => c.symbol));
      return [...local, ...remote.filter((r) => !seen.has(r.symbol))];
    }
    if (cat === 'all') return CATALOG;
    if (cat === 'mine') return Object.values(state.positions).map((p) => ({ symbol: p.symbol, name: p.name }));
    return CATALOG.filter((c) => c.cat === cat);
  }

  function render() {
    const list = items();
    $$('#chips .chip').forEach((c) => c.classList.toggle('active', !query && c.dataset.c === cat));
    const catInfo = CATEGORIES.find((c) => c.id === cat);
    $('#hint').textContent = query
      ? list.length
        ? `${list.length} résultat${list.length > 1 ? 's' : ''}`
        : 'Recherche…'
      : catInfo?.hint || (cat === 'mine' ? 'Les actifs que vous détenez.' : 'Prix en euros, mis à jour en direct.');
    $('#mlist').innerHTML = list
      .map(
        (it) => `
      <a class="row" href="#/actif/${encodeURIComponent(it.symbol)}" data-sym="${f.esc(it.symbol)}">
        ${avatar(it.symbol, !!state.positions[it.symbol])}
        <div class="row-main">
          <div class="row-title">${f.esc(nameOf(it.symbol) || it.name)}</div>
          <div class="row-sub"><span>${f.esc(it.symbol)}</span><span data-k="closed"></span></div>
        </div>
        <span data-k="spark">${spark(null)}</span>
        <div class="row-end">
          <div class="row-price num" data-k="price"><span class="skel">000,00 €</span></div>
          <div class="row-change" data-k="change"></div>
        </div>
      </a>`,
      )
      .join('');
    api.watch('markets', list.map((i) => i.symbol));
    fill(new Set(list.map((i) => i.symbol)));
  }

  function fill(changed) {
    for (const row of $$('#mlist .row')) {
      const sym = row.dataset.sym;
      const q = api.prices.get(sym);
      if (!q) {
        const fail = api.failures.get(sym);
        if (fail) {
          row.querySelector('[data-k="price"]').textContent = '—';
          row.querySelector('[data-k="change"]').textContent = fail.status === 404 ? 'Introuvable' : 'Indisponible';
        }
        continue;
      }
      const priceEl = row.querySelector('[data-k="price"]');
      const old = priceEl._v;
      priceEl._v = q.price;
      priceEl.textContent = f.fmtEUR(q.price);
      if (old != null && changed?.has(sym) && Math.abs(old - q.price) > 1e-9) flash(priceEl, q.price > old);
      const ch = q.prevClose ? q.price / q.prevClose - 1 : 0;
      row.querySelector('[data-k="change"]').textContent = `${f.arrow(ch)} ${f.fmtPct(ch)}`;
      row.querySelector('[data-k="spark"]').innerHTML = spark(q.spark, { baseline: q.prevClose });
      row.querySelector('[data-k="closed"]').innerHTML = q.marketOpen ? '' : '<span class="closed-tag">Fermé</span>';
    }
  }

  $$('#chips .chip').forEach((c) =>
    c.addEventListener('click', () => {
      haptic(4);
      cat = c.dataset.c;
      sessionStorage.setItem('mcat', cat);
      $('#q').value = '';
      query = '';
      $('#q-clear').hidden = true;
      render();
      c.scrollIntoView({ inline: 'center', behavior: 'smooth', block: 'nearest' });
    }),
  );

  let deb;
  let seq = 0;
  $('#q').addEventListener('input', (e) => {
    query = e.target.value.trim();
    $('#q-clear').hidden = !query;
    remote = [];
    render();
    clearTimeout(deb);
    if (query.length < 2) return;
    const my = ++seq;
    deb = setTimeout(async () => {
      try {
        const res = await api.search(query);
        if (my !== seq) return;
        res.forEach((r) => knownNames.set(r.symbol, r.name));
        remote = res;
        render();
        if (!items().length) $('#hint').textContent = 'Aucun résultat. Essayez un autre nom ou un symbole (ex. AAPL).';
      } catch {
        if (my === seq) $('#hint').textContent = 'Recherche indisponible pour le moment.';
      }
    }, 300);
  });
  $('#q-clear').addEventListener('click', (e) => {
    e.preventDefault();
    $('#q').value = '';
    $('#q').dispatchEvent(new Event('input'));
    $('#q').focus();
  });

  render();
  cleanup.push(api.onPrices(fill), () => api.unwatch('markets'));
}

// ============================================================== ACTIF ====
const RANGE_LABEL = { '1d': 'aujourd’hui', '5d': 'sur 1 semaine', '1mo': 'sur 1 mois', '1y': 'sur 1 an', '5y': 'sur 5 ans' };
const ABOUT = {
  ETF: 'Un ETF (fonds indiciel) regroupe des dizaines voire des centaines d’entreprises en un seul titre. C’est la manière la plus simple de diversifier.',
  EQUITY: 'Une action est une part d’une entreprise. Son prix varie selon ses résultats et ce que le marché anticipe pour l’avenir.',
  CRYPTOCURRENCY: 'Une cryptomonnaie s’échange 24 h/24, 7 j/7. Les variations peuvent être très fortes, à la hausse comme à la baisse.',
  FUTURE: 'Prix d’un contrat à terme sur une matière première. Il réagit à l’offre, à la demande et à la conjoncture mondiale.',
  MUTUALFUND: 'Un fonds d’investissement géré par une société de gestion.',
};

function renderAsset(symbol) {
  let range = '1d';
  let q = api.prices.get(symbol);
  let chartData = null;
  let scrubbing = false;
  view.innerHTML = `
    <div class="asset-head">
      ${avatar(symbol, !!state.positions[symbol])}
      <div>
        <div class="asset-name">${f.esc(nameOf(symbol, q))}</div>
        <div class="asset-meta" id="a-meta">${f.esc(symbol)}</div>
      </div>
    </div>
    <section class="hero">
      <div class="eyebrow" id="a-label">Prix</div>
      <div class="hero-value" id="a-price"><span class="skel">000,00 €</span></div>
      <div class="delta" id="a-delta"></div>
    </section>
    <div class="chart" id="achart"><div class="chart-skeleton skel"></div></div>
    <div class="ranges" id="aranges">
      <span class="range-pill"></span>
      ${[['1d', '1J'], ['5d', '1S'], ['1mo', '1M'], ['1y', '1A'], ['5y', '5A']].map(([k, l]) => `<button class="range" data-r="${k}">${l}</button>`).join('')}
    </div>
    <div id="a-position"></div>
    <h2 class="section-title">En bref</h2>
    <div class="stats" id="a-stats"></div>
    <p class="about" id="a-about"></p>
    <div class="trade-bar" id="trade-bar">
      <button class="btn outline" id="sell-btn" hidden>Vendre</button>
      <button class="btn" id="buy-btn" disabled>Acheter</button>
    </div>
  `;
  $('#topbar-title').textContent = nameOf(symbol, q);

  const chart = createChart($('#achart'), {
    height: 200,
    onScrub(p) {
      scrubbing = !!p;
      if (!p) return update();
      $('#a-label').textContent = f.fmtChartDate(p.t, range);
      const el = $('#a-price');
      el._v = p.v;
      el.innerHTML = heroFmt(p.v);
      setDelta($('#a-delta'), p.v - p.first, (p.v - p.first) / p.first, '');
    },
  });

  async function loadChart(animate = true) {
    const r = range;
    try {
      const data = await api.getChart(symbol, r);
      if (r !== range) return;
      chartData = data;
      $('#achart .chart-skeleton')?.remove();
      chart.set(data.points.map((p) => [...p]), { baseline: r === '1d' ? data.prevClose : null, animate });
      update();
    } catch (err) {
      if ($('#achart')) $('#achart').innerHTML = `<div class="chart-empty">Graphique indisponible.<br>${f.esc(err.message)}</div>`;
    }
  }

  function update(changed) {
    q = api.prices.get(symbol);
    if (!q) return;
    // Le cours est arrivé après le message « indisponible » : on réaffiche la fiche
    if (!$('#a-price')) return route();
    $('#buy-btn').disabled = false;
    $('#topbar-title').textContent = nameOf(symbol, q);
    $('.asset-name').textContent = nameOf(symbol, q);
    $('#a-meta').innerHTML = `${f.esc(symbol)} · ${f.esc(TYPE_LABEL[q.type] || q.type)} · <span class="market-state ${q.marketOpen ? '' : 'closed'}"><i></i>${q.marketOpen ? 'Ouvert' : 'Fermé'}</span>`;
    if (range === '1d' && chartData && changed?.has(symbol)) chart.live(q.price);
    if (!scrubbing) {
      $('#a-label').textContent = 'Prix';
      const el = $('#a-price');
      if (el.querySelector('.skel')) el._v = null;
      tween(el, q.price, (n) => (q.price < 1 ? f.fmtEUR(n) : heroFmt(n)), 500);
      let base = q.prevClose;
      if (range !== '1d' && chartData?.points?.length) base = chartData.points[0][1];
      const when = range === '1d' && q.type === 'CRYPTOCURRENCY' ? 'sur 24 h' : RANGE_LABEL[range];
      setDelta($('#a-delta'), q.price - base, base ? q.price / base - 1 : 0, when);
    }

    const pos = state.positions[symbol];
    $('#sell-btn').hidden = !pos;
    $('.asset-head .avatar').classList.toggle('dark', !!pos);
    if (pos) {
      const value = pos.qty * q.price;
      const pl = value - pos.cost;
      $('#a-position').innerHTML = `
        <h2 class="section-title">Votre position</h2>
        <div class="position-card">
          <div class="kv"><span>Valeur</span><span>${f.fmtMoney(value)}</span></div>
          <div class="kv"><span>Plus-value</span><span>${f.arrow(pl)} ${f.fmtSigned(pl)} (${f.fmtPct(pl / pos.cost)})</span></div>
          <div class="kv"><span>Parts</span><span>${f.fmtQty(pos.qty)}</span></div>
          <div class="kv"><span>Prix moyen d’achat</span><span>${f.fmtEUR(pos.cost / pos.qty)}</span></div>
        </div>`;
    } else $('#a-position').innerHTML = '';

    const crypto = q.type === 'CRYPTOCURRENCY';
    const stats = [
      [crypto ? 'Il y a 24 h' : 'Clôture veille', f.fmtEUR(q.prevClose)],
      [crypto ? 'Variation 24 h' : 'Variation jour', f.fmtPct(q.price / q.prevClose - 1)],
      q.dayHigh != null && [crypto ? 'Plus haut 24 h' : 'Plus haut jour', f.fmtEUR(q.dayHigh)],
      q.dayLow != null && [crypto ? 'Plus bas 24 h' : 'Plus bas jour', f.fmtEUR(q.dayLow)],
      ['Devise d’origine', q.currency],
      ['Place', q.exchange || '—'],
    ].filter(Boolean);
    $('#a-stats').innerHTML = stats.map(([k, v]) => `<div class="kv"><span>${k}</span><span>${f.esc(v)}</span></div>`).join('');
    $('#a-about').textContent =
      (ABOUT[q.type] || '') +
      (q.currency !== 'EUR' ? ` Coté en ${q.currency} : le prix est converti en euros au taux du moment, qui influence aussi votre gain.` : '');
  }

  $$('#aranges .range').forEach((b) =>
    b.addEventListener('click', () => {
      if (range === b.dataset.r) return;
      haptic(4);
      range = b.dataset.r;
      rangePill($('#aranges'), range);
      loadChart(true);
    }),
  );
  rangePill($('#aranges'), range);

  $('#buy-btn').addEventListener('click', () => openTrade(symbol, 'buy'));
  $('#sell-btn').addEventListener('click', () => openTrade(symbol, 'sell'));

  api.watch('asset', [symbol]);
  api.refresh([symbol]).then(() => {
    if (api.prices.get(symbol) || location.hash !== `#/actif/${encodeURIComponent(symbol)}`) return;
    const notFound = api.failures.get(symbol)?.status === 404;
    view.innerHTML = notFound
      ? `<div class="empty" style="margin-top:40px"><h3>Actif introuvable</h3><p>Aucun cours n’existe pour « ${f.esc(symbol)} ».</p><a class="btn small" href="#/marches">Retour aux marchés</a></div>`
      : `<div class="empty" style="margin-top:40px"><h3>Cours indisponible pour le moment</h3><p>Le prix de ${f.esc(nameOf(symbol))} n’arrive pas. Réessayez dans un instant.</p><button class="btn small" id="retry">Réessayer</button></div>`;
    $('#retry')?.addEventListener('click', () => route());
  });
  update();
  loadChart(true);
  const iv = setInterval(() => range === '1d' && document.visibilityState === 'visible' && loadChart(false), 120_000);
  cleanup.push(api.onPrices(update), store.onChange(() => update()), () => api.unwatch('asset'), () => clearInterval(iv), () => chart.destroy());
}

// ============================================================== ORDRE ====
function openTrade(symbol, side = 'buy') {
  const q0 = api.prices.get(symbol);
  if (!q0) return;
  haptic(6);
  const offs = [];
  const s = sheet(`
    <div class="seg" id="t-seg" data-i="${side === 'buy' ? 0 : 1}">
      <span class="seg-pill"></span>
      <button data-s="buy">Acheter</button>
      <button data-s="sell">Vendre</button>
    </div>
    <div class="amount-wrap">
      <input class="amount" id="t-amount" inputmode="decimal" placeholder="0" autocomplete="off" aria-label="Montant en euros" autofocus />
      <div class="amount-unit" id="t-unit"></div>
      <div class="amount-err" id="t-err"></div>
    </div>
    <div class="quick" id="t-quick">
      <button data-p=".1">10 %</button><button data-p=".25">25 %</button><button data-p=".5">50 %</button><button data-p="1">Max</button>
    </div>
    <div class="order-summary" id="t-sum"></div>
    <button class="hold" id="t-hold" disabled><span class="fill"></span><span class="label" id="t-label"></span></button>
    <div class="hold-hint" id="t-hint">Maintenez appuyé pour confirmer</div>
  `, { onClose: () => offs.forEach((fn) => fn()) });
  const el = s.el;
  const input = $('#t-amount', el);
  let all = false;

  function maxAmount() {
    const q = api.prices.get(symbol);
    if (side === 'buy') return state.cash;
    const pos = state.positions[symbol];
    return pos ? Math.floor(pos.qty * q.price * 100) / 100 : 0;
  }

  function sync() {
    if ($('#t-hold', el).classList.contains('done')) return;
    const q = api.prices.get(symbol);
    const pos = state.positions[symbol];
    $('#t-seg', el).dataset.i = side === 'buy' ? 0 : 1;
    $$('#t-seg button', el).forEach((b) => b.classList.toggle('active', b.dataset.s === side));
    $('#t-seg [data-s="sell"]', el).disabled = !pos;
    $('#t-seg [data-s="sell"]', el).style.opacity = pos ? '' : '.35';
    const max = maxAmount();
    $('#t-unit', el).textContent = side === 'buy' ? `euros · ${f.fmtMoney(max)} disponibles` : `euros · position de ${f.fmtMoney(max)}`;
    const amount = all ? max : f.parseAmount(input.value);
    const qty = all && side === 'sell' ? pos.qty : amount / q.price;
    const after = side === 'buy' ? state.cash - amount : state.cash + amount;
    let err = '';
    if (amount > max + 0.001) err = side === 'buy' ? 'Liquidités insuffisantes' : 'Montant supérieur à votre position';
    $('#t-err', el).textContent = err;
    $('#t-sum', el).innerHTML = `
      <div class="kv"><span>${f.esc(nameOf(symbol, q))}</span><span>${f.fmtEUR(q.price)} / part</span></div>
      <div class="kv"><span>Quantité</span><span>${amount > 0 ? '≈ ' + f.fmtQty(qty) : '—'}</span></div>
      <div class="kv"><span>Liquidités après</span><span>${f.fmtMoney(Math.max(0, after))}</span></div>
      ${q.marketOpen ? '' : '<div class="kv"><span>Marché fermé</span><span>Exécuté au dernier cours</span></div>'}`;
    const ok = amount > 0 && !err;
    const hold = $('#t-hold', el);
    if (!hold.classList.contains('done')) {
      hold.disabled = !ok;
      $('#t-label', el).innerHTML = `${icons.hold}${side === 'buy' ? 'Maintenir pour acheter' : 'Maintenir pour vendre'}`;
    }
    $$('#t-quick button', el).forEach((b) => {
      const v = Math.floor(max * +b.dataset.p * 100) / 100;
      b.classList.toggle('on', amount > 0 && (b.dataset.p === '1' ? all || Math.abs(amount - max) < 0.01 : Math.abs(amount - v) < 0.01));
    });
    input.style.fontSize = input.value.length > 8 ? '38px' : input.value.length > 6 ? '44px' : '';
  }

  input.addEventListener('input', () => {
    all = false;
    let v = input.value.replace(/[^\d.,]/g, '').replace('.', ',');
    const [i, d] = v.split(',');
    v = d !== undefined ? `${i.slice(0, 9)},${d.slice(0, 2)}` : i.slice(0, 9);
    input.value = v;
    sync();
  });
  $$('#t-quick button', el).forEach((b) =>
    b.addEventListener('click', () => {
      haptic(5);
      const max = maxAmount();
      const p = +b.dataset.p;
      all = p === 1 && side === 'sell';
      const v = Math.floor(max * p * 100) / 100;
      input.value = v.toFixed(2).replace('.', ',');
      sync();
    }),
  );
  $$('#t-seg button', el).forEach((b) =>
    b.addEventListener('click', () => {
      if (b.disabled || side === b.dataset.s) return;
      haptic(5);
      side = b.dataset.s;
      all = false;
      input.value = '';
      sync();
      input.focus();
    }),
  );

  holdButton($('#t-hold', el), () => {
    const q = api.prices.get(symbol);
    const amount = all ? maxAmount() : f.parseAmount(input.value);
    try {
      const tx = side === 'buy' ? store.buy({ ...q, displayName: nameOf(symbol, q) }, amount) : store.sell(q, amount, all);
      const hold = $('#t-hold', el);
      hold.classList.add('done');
      $('#t-label', el).innerHTML = `${icons.check}${side === 'buy' ? 'Achat confirmé' : 'Vente confirmée'}`;
      $('#t-hint', el).textContent = `${f.fmtQty(tx.qty)} part${tx.qty >= 2 ? 's' : ''} à ${f.fmtEUR(tx.price)}`;
      haptic([12, 40, 24]);
      burst(hold);
      store.snapshot(store.total(api.prices).total, true);
      setTimeout(() => {
        s.close();
        toast(
          side === 'buy'
            ? `${f.fmtMoney(tx.amount)} investis dans ${f.esc(tx.name)}`
            : `Vendu ${f.fmtMoney(tx.amount)} · ${f.arrow(tx.pnl)} ${f.fmtSigned(tx.pnl)}`,
        );
      }, 950);
    } catch (err) {
      $('#t-err', el).textContent = err.message;
      $('.amount-wrap', el).classList.remove('shake');
      void el.offsetWidth;
      $('.amount-wrap', el).classList.add('shake');
      haptic([20, 30, 20]);
    }
  });

  offs.push(api.onPrices(sync), store.onChange(sync));
  sync();
}

// ============================================================ ACTIVITÉ ====
function renderActivity() {
  let tab = sessionStorage.getItem('atab') || 'orders';
  view.innerHTML = `
    <h1 class="page-title">Activité</h1>
    <div class="tiles" style="margin-top:0">
      <div class="tile"><div class="tile-label">Gains réalisés</div><div class="tile-value">${f.fmtSigned(state.realized)}</div></div>
      <div class="tile"><div class="tile-label">Partie</div><div class="tile-value">n° ${state.resets + 1}</div></div>
    </div>
    <div class="seg" id="a-seg" style="margin-top:24px">
      <span class="seg-pill"></span>
      <button data-t="orders">Ordres</button>
      <button data-t="recaps">Récaps</button>
    </div>
    <div id="a-list"></div>
  `;
  function render() {
    $('#a-seg').dataset.i = tab === 'orders' ? 0 : 1;
    $$('#a-seg button').forEach((b) => b.classList.toggle('active', b.dataset.t === tab));
    const list = $('#a-list');
    if (tab === 'orders') {
      if (!state.tx.length) {
        list.innerHTML = `<div class="empty" style="margin-top:24px"><h3>Aucun ordre</h3><p>Vos achats et ventes apparaîtront ici.</p><a class="btn small" href="#/marches">Investir</a></div>`;
        return;
      }
      let html = '';
      let day = '';
      for (const tx of state.tx.slice(0, 300)) {
        const d = f.fmtDay(tx.t);
        if (d !== day) {
          day = d;
          html += `<div class="group-label">${d}</div><div class="list">`;
        }
        if (tx.side === 'reset') {
          html += `<div class="row"><span class="tx-icon">${icons.reset}</span><div class="row-main"><div class="row-title">Recrédit de 1 000 €</div><div class="row-sub">Portefeuille tombé à zéro · ${f.fmtTime(tx.t)}</div></div><div class="row-end"><div class="row-price">+${f.fmtMoney(tx.amount)}</div></div></div>`;
        } else {
          const buy = tx.side === 'buy';
          html += `
          <a class="row" href="#/actif/${encodeURIComponent(tx.symbol)}">
            <span class="tx-icon ${buy ? 'buy' : ''}">${buy ? icons.buy : icons.sell}</span>
            <div class="row-main">
              <div class="row-title">${buy ? 'Achat' : 'Vente'} · ${f.esc(nameOf(tx.symbol) || tx.name)}</div>
              <div class="row-sub">${f.fmtQty(tx.qty)} à ${f.fmtEUR(tx.price)} · ${f.fmtTime(tx.t)}</div>
            </div>
            <div class="row-end">
              <div class="row-price num">${buy ? '−' : '+'}${f.fmtMoney(tx.amount)}</div>
              ${buy ? '' : `<div class="row-change">${f.arrow(tx.pnl)} ${f.fmtSigned(tx.pnl)}</div>`}
            </div>
          </a>`;
        }
        const next = state.tx[state.tx.indexOf(tx) + 1];
        if (!next || f.fmtDay(next.t) !== day) html += '</div>';
      }
      list.innerHTML = html;
    } else {
      if (!state.recaps.length) {
        const next = store.nextRecapTime();
        list.innerHTML = `<div class="empty" style="margin-top:24px"><div class="empty-icon">${icons.sun}</div><h3>Premier récap à midi</h3><p>Chaque jour à 12 h, faites le point sur vos gains. Prochain dans ${f.fmtCountdown(next - Date.now())}.</p></div>`;
        return;
      }
      list.innerHTML =
        '<div class="list" style="margin-top:12px">' +
        state.recaps
          .map(
            (r, i) => `
        <button class="row" data-i="${i}">
          <span class="tx-icon">${icons.sun}</span>
          <div class="row-main">
            <div class="row-title">${f.esc(f.fmtDay(r.t))}</div>
            <div class="row-sub">Valeur ${f.fmtMoney(r.to)}</div>
          </div>
          ${spark(r.series?.length > 1 ? r.series : null, { w: 56, h: 24 })}
          <div class="row-end">
            <div class="row-price num">${f.fmtSigned(r.change)}</div>
            <div class="row-change">${f.arrow(r.change)} ${f.fmtPct(r.pct)}</div>
          </div>
        </button>`,
          )
          .join('') +
        '</div>';
      $$('#a-list .row').forEach((b) => b.addEventListener('click', () => openRecap(state.recaps[+b.dataset.i])));
    }
  }
  $$('#a-seg button').forEach((b) =>
    b.addEventListener('click', () => {
      if (tab === b.dataset.t) return;
      haptic(5);
      tab = b.dataset.t;
      sessionStorage.setItem('atab', tab);
      render();
    }),
  );
  render();
  cleanup.push(store.onChange(render));
}

// ============================================================ RÉCAP 12H ====
function recapMessage(r) {
  if (!r.invested && !r.trades) return 'Votre argent dort encore. Investissez pour le voir travailler.';
  if (r.pct > 0.02) return 'Excellente séance. Vos placements ont bien travaillé.';
  if (r.pct > 0.0005) return 'Une journée dans le vert. Continuez comme ça.';
  if (r.pct < -0.02) return 'Séance difficile. En bourse, la patience paie souvent.';
  if (r.pct < -0.0005) return 'Léger recul. Les marchés montent et descendent : gardez le cap.';
  return 'Journée calme sur votre portefeuille.';
}

function openRecap(r, fresh = false) {
  const best = r.movers?.[0];
  const worst = r.movers?.length > 1 ? r.movers.at(-1) : null;
  const date = new Date(r.t).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const s = sheet(
    `
    <div class="center">
      <div class="stamp">${icons.sun}</div>
      <div class="recap-date">${fresh ? 'Récap de midi · ' + f.esc(date) : f.esc(f.cap(date))}</div>
      <div class="recap-big ${f.dir(r.change)}" id="r-big"></div>
      <div class="delta ${f.dir(r.change)}" style="justify-content:center;margin-top:6px"><span class="arr">${f.arrow(r.change)}</span><span>${f.fmtPct(r.pct)}</span><span class="when">depuis le dernier récap</span></div>
    </div>
    <div class="recap-chart">${r.series?.length > 1 ? spark(r.series, { w: 360, h: 90 }).replace('<svg ', '<svg preserveAspectRatio="none" ') : ''}</div>
    <p class="lead center" style="margin:0 0 4px">${recapMessage(r)}</p>
    <div class="recap-grid">
      <div class="tile"><div class="tile-label">Valeur totale</div><div class="tile-value">${f.fmtMoney(r.to)}</div></div>
      <div class="tile"><div class="tile-label">Depuis le départ</div><div class="tile-value">${f.fmtSigned(r.sinceStart)}</div></div>
      ${best ? `<div class="tile"><div class="tile-label">Meilleur</div><div class="tile-value" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${f.esc(nameOf(best.symbol))}</div><div class="medal">${f.arrow(best.pct)} ${f.fmtPct(best.pct)}</div></div>` : ''}
      ${worst ? `<div class="tile"><div class="tile-label">Moins bon</div><div class="tile-value" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${f.esc(nameOf(worst.symbol))}</div><div class="medal">${f.arrow(worst.pct)} ${f.fmtPct(worst.pct)}</div></div>` : ''}
      ${!best ? `<div class="tile"><div class="tile-label">Liquidités</div><div class="tile-value">${f.fmtMoney(r.cash)}</div></div><div class="tile"><div class="tile-label">Ordres passés</div><div class="tile-value">${r.trades}</div></div>` : ''}
    </div>
    <button class="btn block" id="r-ok">${fresh ? 'Continuer' : 'Fermer'}</button>
  `,
    { center: true },
  );
  const big = $('#r-big', s.el);
  big._v = 0;
  setTimeout(() => tween(big, r.change, f.fmtSigned, 1100), 250);
  if (fresh) setTimeout(() => (haptic([10, 60, 10, 60, 30]), r.change > 0 && burst($('.stamp', s.el))), 600);
  $('#r-ok', s.el).addEventListener('click', () => s.close());
}

let recapBusy = false;
async function maybeRecap() {
  if (recapBusy || !state.onboarded || !store.recapDue()) return;
  const syms = Object.keys(state.positions);
  if (syms.length) {
    await api.refresh(syms);
    if (!store.holdings(api.prices).complete) return; // on attend d'avoir tous les cours
  }
  recapBusy = true;
  const r = store.makeRecap(api.prices);
  openRecap(r, true);
  notify('Votre récap de midi est prêt', `${f.fmtSigned(r.change)} (${f.fmtPct(r.pct)}) · valeur ${f.fmtMoney(r.to)}`);
  recapBusy = false;
  scheduleNoon();
}

let noonTimer;
function scheduleNoon() {
  clearTimeout(noonTimer);
  const ms = store.nextRecapTime() - Date.now();
  noonTimer = setTimeout(maybeRecap, Math.min(ms + 500, 2 ** 31 - 1));
}

async function notify(title, body) {
  if (!state.notif || !('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) reg.showNotification(title, { body, icon: './icon.svg', badge: './icon.svg', tag: 'recap' });
    else new Notification(title, { body, icon: './icon.svg' });
  } catch {
    /* ignore */
  }
}

// ======================================================= REMISE À ZÉRO ====
function checkZero() {
  const res = store.checkZero(api.prices);
  if (!res) return;
  homeTotalShown = 0;
  haptic([30, 60, 30]);
  const s = sheet(
    `
    <div class="center">
      <div class="stamp">${icons.reset}</div>
      <h2>Portefeuille à zéro</h2>
      <p class="lead">Vous avez tout perdu… mais rien n’est fini. On vous recrédite</p>
      <div class="big-coin" id="z-coin">0 €</div>
      <p class="lead" style="margin-top:8px">Partie n° ${res.run}. Diversifier aide à limiter les chutes.</p>
      <button class="btn block" id="z-ok">Recommencer</button>
    </div>`,
    { center: true, dismissable: false },
  );
  const coin = $('#z-coin', s.el);
  coin._v = 0;
  setTimeout(() => tween(coin, START_CASH, f.fmtMoney, 1200), 300);
  $('#z-ok', s.el).addEventListener('click', () => {
    s.close();
    location.hash = '#/';
  });
}

// =============================================================== AIDE ====
function openHelp() {
  const notifSupported = 'Notification' in window;
  const s = sheet(`
    <h2>Comment ça marche</h2>
    <p class="lead">Un jeu pour apprendre à investir, sans risquer un centime.</p>
    <ol class="help-list">
      <li><span class="n">1</span><div><b>1 000 € virtuels</b><span>C’est votre capital de départ. Impossible d’en ajouter : il ne grandit que grâce à vos placements.</span></div></li>
      <li><span class="n">2</span><div><b>Les vrais cours, en direct</b><span>ETF, actions, crypto et matières premières suivent le marché réel (crypto en direct ; actions et ETF rafraîchis toutes les 5 min environ sur la version en ligne). Tout est converti en euros.</span></div></li>
      <li><span class="n">3</span><div><b>Achetez au montant</b><span>Choisissez combien d’euros investir : les fractions de parts sont autorisées. Aucuns frais.</span></div></li>
      <li><span class="n">4</span><div><b>Récap chaque jour à midi</b><span>Vos gains ou pertes depuis le dernier récap, vos meilleurs et moins bons placements.</span></div></li>
      <li><span class="n">5</span><div><b>À zéro ? On recommence</b><span>Si votre portefeuille tombe sous 1 €, vous êtes recrédité de 1 000 € et une nouvelle partie commence.</span></div></li>
    </ol>
    ${notifSupported ? `<div class="switch-row"><div><b style="font-size:15px">Notification à midi</b><div class="muted" style="font-size:13px">Quand l’app est ouverte ou installée</div></div><button class="switch" id="notif" role="switch" aria-checked="${state.notif && Notification.permission === 'granted'}" aria-label="Notification à midi"></button></div>` : ''}
    <p class="muted" style="font-size:12px;margin:16px 0 20px">Données de marché : Yahoo Finance et Binance (crypto). Application pédagogique, ceci n’est pas un conseil en investissement.</p>
    <button class="btn block ghost" id="h-ok">Compris</button>
  `);
  $('#h-ok', s.el).addEventListener('click', () => s.close());
  $('#notif', s.el)?.addEventListener('click', async (e) => {
    const sw = e.currentTarget;
    haptic(6);
    if (sw.getAttribute('aria-checked') === 'true') {
      sw.setAttribute('aria-checked', 'false');
      state.notif = false;
      store.save();
      return;
    }
    const perm = await Notification.requestPermission();
    const on = perm === 'granted';
    sw.setAttribute('aria-checked', on);
    state.notif = on;
    store.save();
    if (on) toast('Rendez-vous demain à midi', icons.clock);
    else toast('Notifications refusées par le navigateur', icons.x);
  });
}
$('#help-btn').addEventListener('click', () => {
  haptic(4);
  openHelp();
});

// ========================================================= ONBOARDING ====
function onboarding() {
  const wrap = document.createElement('div');
  wrap.className = 'onb';
  wrap.innerHTML = `
    <div class="onb-track" id="onb-track">
      <section class="onb-slide">
        <div class="onb-art"><div class="big-coin" id="onb-coin">0 €</div></div>
        <h1>1 000 € virtuels pour apprendre à investir.</h1>
        <p>Aucun risque réel. Votre argent ne peut grandir que grâce à vos placements.</p>
      </section>
      <section class="onb-slide">
        <div class="onb-art">
          <svg viewBox="0 0 240 120" width="260" height="130" style="overflow:visible">
            <path id="onb-line" d="M0 95 L30 88 L55 96 L85 70 L110 78 L140 50 L165 58 L195 30 L240 18" stroke="var(--up)" stroke-width="3" fill="none" stroke-dasharray="320" stroke-dashoffset="320"/>
            <circle cx="240" cy="18" r="5" fill="var(--up)" stroke="none" opacity="0" id="onb-dot"/>
          </svg>
        </div>
        <h1>Les vrais cours du marché, en direct.</h1>
        <p>ETF, actions françaises et américaines, crypto, or : les prix suivent la bourse réelle.</p>
      </section>
      <section class="onb-slide">
        <div class="onb-art"><div class="stamp" style="width:120px;height:120px;animation:none"><svg viewBox="0 0 24 24" style="width:56px;height:56px"><circle cx="12" cy="12" r="8.5"/><path d="M12 6.5V12" /></svg></div></div>
        <h1>Chaque jour à midi, votre récap.</h1>
        <p>Gains, pertes, meilleur placement. Et si vous tombez à zéro, on vous recrédite 1 000 €.</p>
      </section>
    </div>
    <div class="onb-foot">
      <div class="dots" id="onb-dots"><i class="on"></i><i></i><i></i></div>
      <button class="btn" id="onb-next">Suivant</button>
    </div>`;
  document.body.append(wrap);
  let i = 0;
  const go = (n) => {
    i = Math.max(0, Math.min(2, n));
    $('#onb-track', wrap).style.transform = `translateX(${-i * 100}%)`;
    $$('#onb-dots i', wrap).forEach((d, k) => d.classList.toggle('on', k === i));
    $('#onb-next', wrap).textContent = i === 2 ? 'Commencer' : 'Suivant';
    if (i === 1) {
      const l = $('#onb-line', wrap);
      l.style.transition = 'stroke-dashoffset 1.2s cubic-bezier(.2,.8,.2,1) .2s';
      l.style.strokeDashoffset = 0;
      $('#onb-dot', wrap).style.transition = 'opacity .3s 1.3s';
      $('#onb-dot', wrap).style.opacity = 1;
    }
    if (i === 2) {
      const hand = $('.onb-slide:nth-child(3) path', wrap);
      hand.animate([{ transform: 'rotate(-180deg)' }, { transform: 'rotate(0)' }], { duration: 900, easing: 'cubic-bezier(.34,1.56,.64,1)', transformOrigin: '12px 12px' });
      hand.style.transformOrigin = '12px 12px';
    }
  };
  const coin = $('#onb-coin', wrap);
  coin._v = 0;
  setTimeout(() => tween(coin, START_CASH, f.fmtMoney, 1400), 300);
  $('#onb-next', wrap).addEventListener('click', () => {
    haptic(6);
    if (i < 2) return go(i + 1);
    state.onboarded = true;
    store.save();
    homeTotalShown = 0;
    wrap.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(1.03)' }], { duration: 350, easing: 'ease' }).onfinish = () => wrap.remove();
    route();
    setTimeout(openHelpHint, 1200);
  });
  // Balayage
  let x0 = null;
  wrap.addEventListener('pointerdown', (e) => (x0 = e.clientX));
  wrap.addEventListener('pointerup', (e) => {
    if (x0 == null) return;
    const dx = e.clientX - x0;
    x0 = null;
    if (Math.abs(dx) > 50) go(i + (dx < 0 ? 1 : -1));
  });
}
function openHelpHint() {
  toast('Astuce : glissez le doigt sur une courbe pour voir l’historique', icons.chev);
}

// ============================================================== GLOBAL ====
function updateStatus() {
  const pill = $('#live-pill');
  pill.classList.toggle('off', !api.status.online || api.status.unavailable > 0);
  pill.querySelector('span').textContent = !api.status.online
    ? 'Hors ligne'
    : api.status.unavailable > 0 && !api.status.demo
      ? 'Incomplet'
    : api.status.demo
      ? 'Démo'
      : api.status.delayed
        ? 'Différé'
        : 'Direct';
  pill.title = api.status.delayed
    ? 'Actions et ETF : cours mis à jour toutes les 5 minutes. Crypto : en direct.'
    : 'Cours en direct';
  const banner = $('#banner');
  if (api.status.online && api.status.unavailable > 0 && !api.status.demo) {
    banner.hidden = false;
    banner.textContent = 'Certains cours n’arrivent pas pour le moment. Nouvelle tentative automatique…';
  } else if (!api.status.online) {
    banner.hidden = false;
    banner.textContent =
      api.status.mode === 'browser'
        ? 'Cours momentanément indisponibles (les relais de données ne répondent pas). Nouvelle tentative automatique…'
        : 'Marchés injoignables pour le moment. Nouvelle tentative automatique…';
  } else if (api.status.demo) {
    banner.hidden = false;
    banner.textContent = 'Mode démo : les cours sont simulés.';
  } else banner.hidden = true;
}

api.onPrices(() => {
  updateStatus();
  const t = store.total(api.prices);
  if (t.complete) {
    store.snapshot(t.total);
    checkZero();
  }
  maybeRecap();
});
store.onChange(() => {
  api.watch('positions', Object.keys(state.positions));
  if (store.holdings(api.prices).complete) checkZero();
});

api.watch('positions', Object.keys(state.positions));
api.startPolling();
scheduleNoon();
setInterval(maybeRecap, 60_000);
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && (scheduleNoon(), maybeRecap()));

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});

if (!state.onboarded) onboarding();
route();
api.init().then(updateStatus);
window.__appStarted = true;
document.getElementById('boot-error')?.remove();
// Portefeuille sans position : on peut vérifier tout de suite
if (store.holdings(api.prices).complete) {
  checkZero();
  maybeRecap();
}
