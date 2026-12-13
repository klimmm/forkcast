// Studio SVG line charts, axes, responsive layout, and tooltips.

import { DASH, fin, fmt, h, svg, toNum } from '../ui.js';

function niceStep(span, count) {
  const raw = span / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
}
function niceTicks(lo, hi, count = 5) {
  if (lo === hi) {
    lo -= 1;
    hi += 1;
  }
  const step = niceStep(hi - lo, count);
  const a = Math.floor(lo / step) * step,
    b = Math.ceil(hi / step) * step;
  const out = [];
  for (let v = a; v <= b + step / 2; v += step) out.push(+v.toFixed(10));
  return out;
}

/**
 * lineChart({series:[{name, points:[[x,y]], band:[[x,lo,hi]], color, dashed}], …}) → <figure> with legend, SVG plot
 * (redrawn on resize), crosshair tooltip. yZero (default: all y ≥ 0) pulls the axis to 0; labels=false drops
 * end-of-line names. Colours follow series order (--s1…--s8) unless `color`. y=null breaks a line.
 */
export function lineChart(
  {
    series = [],
    xLabel = '',
    yLabel = '',
    height = 240,
    xFmt = (x) => String(x),
    yFmt,
    yZero,
    labels = true,
    ariaLabel,
  } = /** @type {{series?: object[], xLabel?: string, yLabel?: string, height?: number, xFmt?: (x: number) => string, yFmt?: (y: number) => string, yZero?: boolean, labels?: boolean, ariaLabel?: string}} */ ({}),
) {
  const color = (s, i) => s.color || `var(--s${(i % 8) + 1})`;
  const legend =
    series.length > 1
      ? h(
          'div.chart-legend',
          null,
          series.map((s, i) =>
            h(
              'span.lg-item',
              null,
              h('span.lg-key', { class: { dashed: s.dashed }, style: { '--c': color(s, i) } }),
              s.name,
            ),
          ),
        )
      : null;
  const plot = h('div.chart-plot', {
    tabindex: 0,
    style: { height: `${height}px` },
    'aria-label': ariaLabel || [yLabel, xLabel].filter(Boolean).join(' by ') || 'Chart',
  });
  const tip = h('div.chart-tip', { hidden: true });
  const root = h('figure.chart', null, legend, plot);
  plot.append(tip);

  const xsAll = [
    ...new Set(
      series.flatMap((s) => [...(s.points || []), ...(s.band || [])].map((p) => toNum(p[0])).filter(Number.isFinite)),
    ),
  ].sort((a, b) => a - b);
  const ys = series
    .flatMap((s) => [...(s.points || []).map((p) => p[1]), ...(s.band || []).flatMap((b) => [b[1], b[2]])])
    .filter(fin)
    .map(toNum);
  if (!xsAll.length || !ys.length) {
    plot.append(h('div.chart-empty', null, 'No data to chart.'));
    return root;
  }
  let yLo = Math.min(...ys),
    yHi = Math.max(...ys);
  if (yZero ?? yLo >= 0) yLo = Math.min(0, yLo);
  const yt = niceTicks(yLo, yHi, Math.max(3, Math.round(height / 55)));
  yLo = yt[0];
  yHi = yt[yt.length - 1];
  // Without a yFmt, ticks get just enough decimals for their step, values one more.
  const step = yt.length > 1 ? yt[1] - yt[0] : 1;
  const tickD = step >= 1 ? 0 : Math.min(4, Math.ceil(-Math.log10(step) - 1e-9));
  const tickFmt = yFmt || ((v) => fmt.num(v, tickD));
  const valFmt = yFmt || ((v) => fmt.num(v, step >= 10 ? 0 : Math.max(1, tickD + 1)));
  let hover = -1;
  let geom = null;

  function draw(W) {
    const H = height;
    const direct = labels && series.length > 1 && series.length <= 4 && W >= 480;
    const labW = direct ? Math.min(120, 10 + 6.6 * Math.max(...series.map((s) => String(s.name).length))) : 0;
    const m = { l: yLabel ? 50 : 38, r: 12 + labW, t: 10, b: xLabel ? 40 : 26 };
    const pw = Math.max(10, W - m.l - m.r),
      ph = Math.max(10, H - m.t - m.b);
    const x0 = xsAll[0],
      x1 = xsAll[xsAll.length - 1];
    const X = (x) => (x1 === x0 ? m.l + pw / 2 : m.l + ((x - x0) / (x1 - x0)) * pw);
    const Y = (y) => m.t + ph - ((y - yLo) / (yHi - yLo || 1)) * ph;
    const maxXT = Math.max(2, Math.floor(pw / 52));
    let xt = xsAll;
    if (xt.length > maxXT) {
      xt = niceTicks(x0, x1, maxXT).filter((v) => v >= x0 && v <= x1);
      if (xsAll.every(Number.isInteger)) xt = xt.filter(Number.isInteger);
    }
    const g = svg('svg', {
      width: W,
      height: H,
      viewBox: `0 0 ${W} ${H}`,
      class: 'chart-svg',
      role: 'img',
      'aria-hidden': 'true',
    });
    for (const v of yt) {
      g.append(svg('line', { x1: m.l, x2: m.l + pw, y1: Y(v), y2: Y(v), class: v === 0 && yLo < 0 ? 'axis' : 'grid' }));
      g.append(
        svg(
          'text',
          { x: m.l - 6, y: Y(v), class: 'tick', 'text-anchor': 'end', 'dominant-baseline': 'middle' },
          tickFmt(v),
        ),
      );
    }
    g.append(svg('line', { x1: m.l, x2: m.l + pw, y1: m.t + ph, y2: m.t + ph, class: 'axis' }));
    for (const v of xt)
      g.append(svg('text', { x: X(v), y: m.t + ph + 16, class: 'tick', 'text-anchor': 'middle' }, xFmt(v)));
    if (xLabel)
      g.append(svg('text', { x: m.l + pw / 2, y: H - 4, class: 'axis-label', 'text-anchor': 'middle' }, xLabel));
    if (yLabel)
      g.append(
        svg(
          'text',
          {
            x: 12,
            y: m.t + ph / 2,
            class: 'axis-label',
            'text-anchor': 'middle',
            transform: `rotate(-90 12 ${m.t + ph / 2})`,
          },
          yLabel,
        ),
      );

    const ends = [];
    series.forEach((s, i) => {
      const style = { '--c': color(s, i) };
      const band = (s.band || [])
        .filter((b) => fin(b[0]) && fin(b[1]) && fin(b[2]))
        .map((b) => b.map(toNum))
        .sort((a, b) => a[0] - b[0]);
      if (band.length > 1) {
        const up = band.map((b) => `${X(b[0])},${Y(b[2])}`),
          lo = band
            .slice()
            .reverse()
            .map((b) => `${X(b[0])},${Y(b[1])}`);
        g.append(svg('path', { d: `M${up.join('L')}L${lo.join('L')}Z`, class: 'band', style }));
      }
      const pts = (s.points || [])
        .filter((p) => fin(p[0]))
        .map((p) => [toNum(p[0]), fin(p[1]) ? toNum(p[1]) : null])
        .sort((a, b) => a[0] - b[0]);
      let d = '',
        pen = false;
      for (const [x, y] of pts) {
        if (y == null) {
          pen = false;
          continue;
        }
        d += `${pen ? 'L' : 'M'}${X(x).toFixed(1)},${Y(y).toFixed(1)}`;
        pen = true;
      }
      if (d) g.append(svg('path', { d, class: ['line', s.dashed && 'dashed'], style }));
      const valid = pts.filter((p) => p[1] != null);
      if (valid.length <= 40)
        for (const [x, y] of valid) g.append(svg('circle', { cx: X(x), cy: Y(y), r: 3, class: 'dot', style }));
      if (direct && valid.length) {
        const [x, y] = valid[valid.length - 1];
        ends.push({ x: X(x), y: Y(y), name: s.name });
      }
    });
    ends.sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
    for (const e of ends)
      g.append(svg('text', { x: m.l + pw + 8, y: e.y, class: 'end-label', 'dominant-baseline': 'middle' }, e.name));
    const cross = svg('line', { y1: m.t, y2: m.t + ph, class: 'crosshair', visibility: 'hidden' });
    const marks = svg('g');
    g.append(cross, marks);
    plot.querySelector('svg')?.remove();
    plot.prepend(g);
    geom = { X, Y, m, pw, cross, marks };
    if (hover >= 0) showAt(hover);
  }

  function showAt(i) {
    if (!geom) return;
    hover = Math.max(0, Math.min(xsAll.length - 1, i));
    const x = xsAll[hover];
    const { X, Y, cross, marks, m, pw } = geom;
    const px = X(x);
    cross.setAttribute('x1', px);
    cross.setAttribute('x2', px);
    cross.setAttribute('visibility', 'visible');
    marks.replaceChildren();
    const rows = [];
    series.forEach((s, si) => {
      const p = (s.points || []).find((q) => toNum(q[0]) === x);
      const b = (s.band || []).find((q) => toNum(q[0]) === x);
      const y = p && fin(p[1]) ? toNum(p[1]) : null;
      if (y != null)
        marks.append(svg('circle', { cx: px, cy: Y(y), r: 4.5, class: 'dot hot', style: { '--c': color(s, si) } }));
      if (y != null || b) rows.push({ s, si, y, b });
    });
    rows.sort((a, b) => (b.y ?? -Infinity) - (a.y ?? -Infinity));
    tip.replaceChildren(
      h('div.tip-x', null, xFmt(x)),
      ...rows.map(({ s, si, y, b }) =>
        h(
          'div.tip-row',
          null,
          h('span.lg-key', { class: { dashed: s.dashed }, style: { '--c': color(s, si) } }),
          h('strong.num', null, y == null ? DASH : valFmt(y)),
          h('span.tip-name', null, s.name),
          b && fin(b[1]) && fin(b[2])
            ? h('span.tip-band', null, `${valFmt(toNum(b[1]))}–${valFmt(toNum(b[2]))}`)
            : null,
        ),
      ),
    );
    tip.hidden = false;
    const right = px > m.l + pw / 2;
    tip.style.left = right ? '' : `${px + 12}px`;
    tip.style.right = right ? `${plot.clientWidth - px + 12}px` : '';
  }
  function hide() {
    hover = -1;
    tip.hidden = true;
    geom?.cross.setAttribute('visibility', 'hidden');
    geom?.marks.replaceChildren();
  }
  plot.addEventListener('pointermove', (e) => {
    if (!geom) return;
    const r = plot.getBoundingClientRect();
    const px = e.clientX - r.left;
    let best = 0;
    xsAll.forEach((x, i) => {
      if (Math.abs(geom.X(x) - px) < Math.abs(geom.X(xsAll[best]) - px)) best = i;
    });
    showAt(best);
  });
  plot.addEventListener('pointerleave', hide);
  plot.addEventListener('blur', hide);
  plot.addEventListener('focus', () => showAt(hover >= 0 ? hover : xsAll.length - 1));
  plot.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      showAt(hover + (e.key === 'ArrowRight' ? 1 : -1));
    }
    if (e.key === 'Escape') hide();
  });

  let lastW = 0;
  const redraw = () => {
    const w = Math.round(plot.clientWidth);
    if (w > 0 && w !== lastW) {
      lastW = w;
      draw(w);
    }
  };
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => {
      if (!root.isConnected && lastW) ro.disconnect();
      else redraw();
    });
    ro.observe(plot);
  } else draw(640);
  return root;
}
