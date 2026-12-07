// Graphiques SVG : courbe principale interactive + mini-courbes.
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};
let gid = 0;

export function trendColor(first, last) {
  return last >= first ? 'var(--up)' : 'var(--down)';
}

/**
 * Courbe interactive.
 * onScrub(point | null) est appelé quand on glisse le doigt / la souris.
 */
export function createChart(host, { height = 200, onScrub } = {}) {
  const id = `g${++gid}`;
  const svg = el('svg', { class: 'chart-svg', height, preserveAspectRatio: 'none', role: 'img' });
  const defs = el('defs');
  const grad = el('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 });
  const s1 = el('stop', { offset: '0%', 'stop-opacity': 0.18 });
  const s2 = el('stop', { offset: '100%', 'stop-opacity': 0 });
  grad.append(s1, s2);
  defs.append(grad);
  const base = el('line', { class: 'chart-base' });
  const area = el('path', { class: 'chart-area', fill: `url(#${id})` });
  const line = el('path', { class: 'chart-line' });
  const cursor = el('g', { class: 'chart-cursor' });
  const cLine = el('line', { class: 'chart-cursor-line' });
  const cDot = el('circle', { r: 5, class: 'chart-cursor-dot' });
  cursor.append(cLine, cDot);
  const live = el('g', { class: 'chart-live' });
  const pulse = el('circle', { r: 4, class: 'chart-pulse' });
  const dot = el('circle', { r: 3.5 });
  live.append(pulse, dot);
  svg.append(defs, base, area, line, live, cursor);
  host.innerHTML = '';
  host.append(svg);

  let pts = [];
  let baseline = null;
  let width = host.clientWidth || 320;
  let coords = [];
  let scrubbing = false;
  let lastIdx = -1;
  const pad = 6;

  function layout(animate) {
    width = host.clientWidth || width;
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('width', width);
    if (pts.length < 2) {
      line.setAttribute('d', '');
      area.setAttribute('d', '');
      live.style.display = 'none';
      base.style.display = 'none';
      return;
    }
    const vals = pts.map((p) => p[1]);
    if (baseline != null) vals.push(baseline);
    let min = Math.min(...vals);
    let max = Math.max(...vals);
    if (max - min < 1e-9) {
      max += 1;
      min -= 1;
    }
    const x = (i) => (i / (pts.length - 1)) * (width - 2) + 1;
    const y = (v) => pad + (1 - (v - min) / (max - min)) * (height - pad * 2);
    coords = pts.map((p, i) => [x(i), y(p[1])]);
    const d = coords.map((c, i) => (i ? 'L' : 'M') + c[0].toFixed(1) + ' ' + c[1].toFixed(1)).join(' ');
    line.setAttribute('d', d);
    area.setAttribute('d', `${d} L ${coords.at(-1)[0].toFixed(1)} ${height} L ${coords[0][0].toFixed(1)} ${height} Z`);

    const ref = baseline ?? pts[0][1];
    const color = trendColor(ref, pts.at(-1)[1]);
    svg.style.setProperty('--trend', color);
    s1.setAttribute('stop-color', color);
    s2.setAttribute('stop-color', color);

    if (baseline != null) {
      base.style.display = '';
      const by = y(baseline);
      base.setAttribute('x1', 0);
      base.setAttribute('x2', width);
      base.setAttribute('y1', by);
      base.setAttribute('y2', by);
    } else base.style.display = 'none';

    const [lx, ly] = coords.at(-1);
    live.style.display = '';
    live.setAttribute('transform', `translate(${lx} ${ly})`);

    if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const len = line.getTotalLength();
      line.style.transition = 'none';
      line.style.strokeDasharray = `${len} ${len}`;
      line.style.strokeDashoffset = len;
      area.style.transition = 'none';
      area.style.opacity = 0;
      live.style.opacity = 0;
      line.getBoundingClientRect();
      line.style.transition = 'stroke-dashoffset 900ms cubic-bezier(.2,.8,.2,1)';
      line.style.strokeDashoffset = 0;
      area.style.transition = 'opacity 600ms ease 400ms';
      area.style.opacity = 1;
      live.style.transition = 'opacity 300ms ease 850ms';
      live.style.opacity = 1;
      setTimeout(() => {
        line.style.strokeDasharray = '';
      }, 950);
    }
  }

  function scrubAt(clientX) {
    if (!coords.length) return;
    const r = svg.getBoundingClientRect();
    const rx = Math.min(Math.max(clientX - r.left, 0), r.width);
    const idx = Math.round((rx / r.width) * (pts.length - 1));
    if (idx === lastIdx) return;
    lastIdx = idx;
    const [cx, cy] = coords[idx];
    cLine.setAttribute('x1', cx);
    cLine.setAttribute('x2', cx);
    cLine.setAttribute('y1', 0);
    cLine.setAttribute('y2', height);
    cDot.setAttribute('cx', cx);
    cDot.setAttribute('cy', cy);
    onScrub?.({ t: pts[idx][0], v: pts[idx][1], first: baseline ?? pts[0][1] });
  }

  svg.addEventListener('pointerdown', (e) => {
    if (pts.length < 2) return;
    scrubbing = true;
    svg.setPointerCapture(e.pointerId);
    svg.classList.add('scrubbing');
    navigator.vibrate?.(4);
    lastIdx = -1;
    scrubAt(e.clientX);
  });
  svg.addEventListener('pointermove', (e) => {
    if (scrubbing || e.pointerType === 'mouse') {
      if (pts.length < 2) return;
      svg.classList.add('scrubbing');
      scrubAt(e.clientX);
    }
  });
  const end = () => {
    scrubbing = false;
    lastIdx = -1;
    svg.classList.remove('scrubbing');
    onScrub?.(null);
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
  svg.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && end());

  const ro = new ResizeObserver(() => {
    if (Math.abs((host.clientWidth || 0) - width) > 1) layout(false);
  });
  ro.observe(host);

  return {
    set(points, opts = {}) {
      pts = points || [];
      baseline = opts.baseline ?? null;
      layout(opts.animate !== false);
    },
    /** Met à jour la dernière valeur (cours en direct) sans réanimer la courbe. */
    live(v, t = Date.now()) {
      if (!pts.length) return;
      pts[pts.length - 1] = [t, v];
      if (!scrubbing) layout(false);
    },
    get points() {
      return pts;
    },
    destroy() {
      ro.disconnect();
    },
  };
}

/** Mini-courbe (liste des actifs). */
export function spark(values, { w = 72, h = 28, baseline } = {}) {
  if (!values || values.length < 2) return `<svg class="spark" width="${w}" height="${h}" aria-hidden="true"></svg>`;
  const all = baseline != null ? [...values, baseline] : values;
  let min = Math.min(...all);
  let max = Math.max(...all);
  if (max - min < 1e-9) {
    max += 1;
    min -= 1;
  }
  const p = 2;
  const d = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * (w - p * 2) + p;
      const y = p + (1 - (v - min) / (max - min)) * (h - p * 2);
      return (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
    })
    .join(' ');
  const color = trendColor(baseline ?? values[0], values.at(-1));
  let by = '';
  if (baseline != null) {
    const y = p + (1 - (baseline - min) / (max - min)) * (h - p * 2);
    by = `<line x1="0" x2="${w}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" class="spark-base"/>`;
  }
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${by}<path d="${d}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
