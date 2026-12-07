const eur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const eurPrecise = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});
const pct = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 6 });

export const fmtEUR = (n) => (Math.abs(n) > 0 && Math.abs(n) < 1 ? eurPrecise : eur).format(n || 0);
export const fmtMoney = (n) => eur.format(n || 0);
export const fmtSigned = (n) => (n > 0.004 ? '+' : n < -0.004 ? '−' : '') + eur.format(Math.abs(n || 0));
export const fmtPct = (n) => (n > 0.00004 ? '+' : n < -0.00004 ? '−' : '') + pct.format(Math.abs((n || 0) * 100)) + ' %';
export const fmtQty = (n) => qty.format(n || 0);
export const arrow = (n) => (n > 0.00004 ? '▲' : n < -0.00004 ? '▼' : '•');
export const dir = (n) => (n > 0.00004 ? 'up' : n < -0.00004 ? 'down' : 'flat');

export function parseAmount(str) {
  if (typeof str === 'number') return str;
  const n = parseFloat(String(str).replace(/\s|€/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

export function fmtDay(date) {
  const d = new Date(date);
  const today = new Date();
  const yest = new Date(Date.now() - 86400e3);
  if (d.toDateString() === today.toDateString()) return 'Aujourd’hui';
  if (d.toDateString() === yest.toDateString()) return 'Hier';
  return cap(d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }));
}

export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export const fmtTime = (t) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

export function fmtChartDate(t, range) {
  const d = new Date(t);
  if (range === '1d') return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  if (range === '5d' || range === '1w')
    return d.toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  if (range === '5y' || range === 'all' || range === '1y')
    return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
  return d.toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function fmtCountdown(ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r} min`;
  return `${h} h ${String(r).padStart(2, '0')}`;
}

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
