import { fmt, h } from '../../ui.js';
import { COPY } from '../calls.js';
import { f1, L, R, svgEl, T } from './player-chart-common.js';

/** Two players compared (the card title's →), as chart design guidance has it (owner, 2026-11-09, "find proper
 *  design"): two time series compared on line graphs (Few, perceptualedge.com/blog/?p=2578), points and the forecast's
 *  xP each a panel on its own scale; the two players blue and orange (Okabe-Ito, the safe pair), told apart by line and
 *  marker too (solid, filled: the first; dashed, hollow: the second); each value at its point, the higher over it,
 *  the lower under it; under the GWs each player's row of fixture difficulty squares (no team names: the colour says
 *  it). Over it his and his totals, a ✓ at the better. rows: the two players' bundle rows. → node */
export function pairView(m, _rows, W) {
  const c2 = m.comp;
  const past = m.past.filter((x) => x.gw != null),
    fut = m.futAll ?? m.fut;
  const ptsA = past.map((x) => x.points ?? null);
  const ptsB = past.map((x) => c2?.past?.get(Number(x.gw))?.points ?? null);
  // (the forecast's next four from the week it was opened from (`from`, GW g): from GW13, GW13-16, never the plan's
  // GW11-14; owner, 2026-11-09, "why it not shows forecast for next gws when i click compare from gw13")
  const from = m.from ?? fut.find((f) => f.inPlan)?.gw ?? fut[0]?.gw;
  const plan4 = fut.filter((f) => f.gw >= from).slice(0, 4),
    xp4A = plan4.map((f) => f.xp ?? null),
    xp4B = plan4.map((f) => c2?.xp[fut.indexOf(f)] ?? null);
  const tot = (xs) => xs.reduce((t, v) => t + (v ?? 0), 0);
  const lines = [
    past.length ? [`Points ${COPY.span(past.map((x) => x.gw))}`, tot(ptsA), tot(ptsB), String] : null,
    [`Forecast xP ${COPY.span(plan4.map((f) => f.gw))}`, tot(xp4A), tot(xp4B), f1],
  ].filter(Boolean);
  const cellOf = (v, w, show, side) => {
    const best = v > w + 1e-9;
    return h(
      `span.ps-hh-v.${side}.m-num`,
      { class: { best } },
      side === 'b' && best ? h('i.ps-ok', null, '✓') : null,
      show(v),
      side === 'a' && best ? h('i.ps-ok', null, '✓') : null,
    );
  };
  const table = h(
    'div.ps-hh',
    null,
    lines.map(([l, a, b, show]) =>
      h('div.ps-hh-r', null, cellOf(a, b, show, 'a'), h('span.ps-hh-l', null, l), cellOf(b, a, show, 'b')),
    ),
  );
  // (one row: the past points, then the forecast's xP for your plan's weeks, each part its own scale, a rule between;
  // owner, 2026-11-09, "merge in one row, show forecast only for next 4")
  const GUT = 14,
    PH = 78,
    top = 34;
  const parts = [
    past.length
      ? {
          title: `Points · ${COPY.span(past.map((x) => x.gw))}`,
          gws: past.map((x) => x.gw),
          a: ptsA,
          b: ptsB,
          fa: past.map((x) => ({ fdr: x.fdr })),
          fb: past.map((x) => ({ fdr: c2?.past?.get(Number(x.gw))?.fdr })),
          xp: false,
        }
      : null,
    {
      title: `Forecast xP · ${COPY.span(plan4.map((f) => f.gw))}`,
      gws: plan4.map((f) => f.gw),
      a: xp4A,
      b: xp4B,
      fa: plan4.map((f) => f.fx[0]),
      fb: plan4.map((f) => c2?.fx?.[fut.indexOf(f)]?.[0]),
      xp: true,
    },
  ].filter(Boolean);
  const n = parts.reduce((t, p) => t + p.gws.length, 0),
    SEP = 10,
    cw = (W - GUT - SEP * (parts.length - 1)) / n;
  const out = [];
  let i0 = 0;
  parts.forEach((part, k) => {
    const x0 = GUT + i0 * cw + k * SEP,
      hi = Math.max(1, ...part.a.map((v) => v ?? 0), ...part.b.map((v) => v ?? 0));
    const y = (v) => top + PH - (Math.max(v, 0) / hi) * PH;
    const cx = (i) => x0 + i * cw + cw / 2;
    const say = (v) => (part.xp ? fmt.pts(v) : String(v));
    out.push(
      T(x0, 12, part.title, { anchor: 'start' }),
      L(x0, top + PH, x0 + part.gws.length * cw, top + PH, 'var(--border-2)'),
    );
    if (k) out.push(L(x0 - SEP / 2, 4, x0 - SEP / 2, top + PH + 60, 'var(--hair)'));
    const line = (vals, color, dash) => {
      const runs = [[]];
      vals.forEach((v, i) => {
        v == null ? runs.push([]) : runs.at(-1).push(`${cx(i).toFixed(1)},${y(v).toFixed(1)}`);
      });
      return runs
        .filter((r) => r.length > 1)
        .map(
          (r) =>
            `<polyline points="${r.join(' ')}" fill="none" stroke="${color}" stroke-width="2.2"${dash ? ' stroke-dasharray="5 3"' : ''}/>`,
        )
        .join('');
    };
    out.push(line(part.b, 'var(--pair-b)', true), line(part.a, 'var(--pair-a)', false));
    part.gws.forEach((g, i) => {
      const va = part.a[i],
        vb = part.b[i],
        aUp = vb == null || (va != null && va >= vb);
      if (vb != null)
        out.push(
          `<circle cx="${cx(i).toFixed(1)}" cy="${y(vb).toFixed(1)}" r="3.8" fill="var(--surface)" stroke="var(--pair-b)" stroke-width="2"/>`,
          T(cx(i), y(vb) + (aUp ? 16 : -8), say(vb), { fill: 'var(--pair-b)', cls: 'v' }),
        );
      if (va != null)
        out.push(
          `<circle cx="${cx(i).toFixed(1)}" cy="${y(va).toFixed(1)}" r="3.8" fill="var(--pair-a)"/>`,
          T(cx(i), y(va) + (aUp ? -8 : 16), say(va), { fill: 'var(--pair-a)', cls: 'v' }),
        );
      out.push(T(cx(i), top + PH + 30, g));
      [
        [part.fa[i], top + PH + 40],
        [part.fb[i], top + PH + 52],
      ].forEach(([o, yy]) => {
        out.push(
          R(
            cx(i) - Math.min(9, cw / 2 - 2),
            yy,
            Math.min(18, cw - 4),
            7,
            o?.fdr ? `var(--fdr-${o.fdr})` : 'var(--hair)',
            'rx="2"',
          ),
        );
      });
    });
    i0 += part.gws.length;
  });
  out.push(
    `<circle cx="4.5" cy="${top + PH + 43.5}" r="3.5" fill="var(--pair-a)"/>`,
    `<circle cx="4.5" cy="${top + PH + 55.5}" r="3.2" fill="var(--surface)" stroke="var(--pair-b)" stroke-width="1.8"/>`,
  );
  return h(
    'div.m-sec.ps-pair',
    null,
    table,
    svgEl(W, top + PH + 64, out.join(''), `${c2?.name ?? ''} compared by gameweek`, 'ps-chart.ps-pairline'),
  );
}
