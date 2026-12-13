// Forkcast · Why (IPHONE_DESIGN §5.3): a medium sheet, draggable to large, for a move or a plan's week against the plan
// without it (ahead.js openWhy: a transfer row; openPlanWhy: a suggested plan). Every fact once, in this order (owner,
// 2026-10-19): the title (the move, "Saka → Palmer") and sub (the one gain, "GW8 · +5.6 xP over GW8–11 vs no
// transfers": ahead.js whySub); buttons, two to a row (Remove, Keep, Not; Take), the sheet closing when one acts; each
// move's two players side by side, the buy first (pairTable), then once what the stats are against the forecast ("Stats
// are past matches; the GW8–11 points above are the forecast."); a Wildcard's or Free Hit's changes instead
// (ahead.squadChanges, no × or swipe); what else it changes, one fact a line (ahead.whyFacts), then the When line;
// "Counted after GW8" (ahead.countedAfter): the two plans' later weeks in words; the run strip ("Every forecast run"):
// model internals, on a local page only (Dev mode). Never "objective", "τ" or "seed" in the copy.
//
// open(ctx, {title, sub, reason? (a plan's why), gw (the move's GW: the table's first), pairs: [{in, out, buy, sell,
// yours?}], facts: [text], when?, acts?: [{label, act, fill, disabled}], changes?: {head, rows: [node]}, later?: {head,
// lines: [text]}, a: {road, label}, b: {road, label, short}}) → sheet.

import { num, solverWeeks } from '../ahead/core.js';
import * as C from '../calls.js';
import { h, svg, fmt, fill, xpGain } from '../../ui.js';
import { inputsOf, plan, presolveTaps } from '../ahead.js';
import { pairTable } from './why-pair-table.js';

const span = (gws) => C.COPY.span(gws);
/** A fact of whyFacts as a line of its own: "Frees £0.2m". */
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

export function open(ctx, spec = {}) {
  const inputs = ctx.bundle?.entry && ctx.data ? inputsOf(ctx) : null;
  const P = inputs ? plan(ctx) : null;
  if (!P || !spec.a || !spec.b) return null;
  const g = spec.gw ?? P.A;
  const gws = spec.gws ?? solverWeeks(P, g);
  const why = {
    a: spec.a,
    b: spec.b,
    cmp: C.compare(inputs, spec.a.road, spec.b.road, gws),
    noise: num(inputs.noise) ?? 0,
    A: inputs.A,
  };
  let me = null;
  return ctx.sheets.open({
    title: spec.title,
    sub: spec.sub,
    detent: 'medium',
    detents: ['medium', 'large'],
    cls: 'wy-sheet',
    // its taps (spec.presolve: Take it, Remove, Keep, Not, Move to GWn) solved ahead while it is open (owner,
    // 2026-10-26)
    onClose: () => presolveTaps(ctx, null, { owner: me }),
    build(body, sheet) {
      me = sheet;
      if (spec.presolve?.length) presolveTaps(ctx, spec.presolve, { gw: spec.gw ?? null, owner: sheet });
      // the move's answers by tap: "Keep Scott · GW6", "Not Groß · GW6" (the row's left swipe by tap), each with its
      // toast and Undo; the sheet closes when one acts. The row's own one ("Remove") is filled only when it beats the
      // noise (a.fill)
      // why a plan's moves go together, first under the title (ahead.openPlanWhy)
      if (spec.reason) body.append(h('p.wy-reason', null, spec.reason));
      if (spec.acts?.length) {
        // (one filled green, the act the plan advises; a take-back's words red (`danger`); a way to another view
        // (`link`: his place) a green row with ›, under the acts, never one of their boxes)
        const btn = (a, cls) =>
          h(
            cls,
            {
              // `said`: its spoken label where the shown one is short ("Take it": the title names the move)
              // (a take, a.swap: the one mark, .m-swap, as its row's and its place's)
              type: 'button',
              class: a.swap
                ? { 'm-swap': true, best: a.swap === 'best', quiet: a.swap === 'quiet' }
                : { acc: !!a.fill, 'm-danger': !!a.danger && !a.fill },
              disabled: !!a.disabled,
              'aria-label': a.said ?? null,
              onClick: () => {
                if (a.act() !== false) sheet.close();
              },
            },
            a.label,
          );
        const acts = spec.acts.filter((a) => !a.link),
          links = spec.acts.filter((a) => a.link);
        if (acts.length)
          body.append(
            h(
              'div.ah-btnrow.wy-acts',
              null,
              acts.map((a) => btn(a, 'button')),
            ),
          );
        for (const a of links) body.append(btn(a, 'button.m-nav'));
      }
      // under the tables, once, what the stats are against the forecast (COPY.statsPast; owner, 2026-10-21), there once
      // a table draws its stats
      const past = h('p.m-foot.wy-fn.wy-past', { hidden: true }, C.COPY.statsPast(gws));
      for (const pr of spec.pairs || [])
        body.append(
          pairTable(ctx, P, pr, g, gws, () => {
            past.hidden = false;
          }),
        );
      body.append(past);
      // a Wildcard's or Free Hit's changes in their place, read-only
      if (spec.changes?.rows.length)
        body.append(
          h('div.m-sec.wy-chg', null, h('h3', null, spec.changes.head), h('div.ah-moves.sq', null, spec.changes.rows)),
        );
      const when = spec.when?.weeks?.length ? whenLine(spec.when, sheet) : null;
      if (spec.facts?.length || when) {
        body.append(
          h(
            'div.m-sec.wy-also',
            null,
            h('h3', null, 'What else changes'),
            spec.facts?.length
              ? h(
                  'ul.wy-facts',
                  null,
                  spec.facts.map((t) => h('li', null, cap(t))),
                )
              : null,
            when?.line,
            when?.note,
            when?.go,
          ),
        );
      }
      // what its number counts after its week, both plans in words, read-only
      if (spec.later)
        body.append(
          h(
            'div.m-sec.wy-after',
            null,
            h('h3', null, spec.later.head),
            h(
              'ul.wy-facts',
              null,
              spec.later.lines.map((t) => h('li', null, t)),
            ),
          ),
        );
      const runs = h('div');
      body.append(runs);
      // (a local page alone: the runs come for it, ctx.localRuns)
      Promise.resolve(ctx.localRuns?.())
        .then((seeds) => {
          const cmp = seeds && runs.isConnected ? C.compare({ ...inputs, seeds }, spec.a.road, spec.b.road, gws) : null;
          if (cmp?.runs) runs.replaceWith(runStrip({ ...why, cmp }, sheet));
        })
        .catch(() => {});
    },
  });
}

// ================================================================ When (the same move in each GW)

/**
 * The When line, labelled "If made in" over a tile a GW, "GW6 +6.2 | GW7 +4.0 | GW8 +2.1": the same move made in each
 * GW of the plan, each against the sheet's own baseline (ahead.whenOf). The tiles are Add a player's (wish.js
 * .ah-apills / .ah-ap, the chosen one .sel); the move's own week has its GW in ink; a week where it can't be made is
 * "—". A tap chooses the week and one button under the line moves the transfer there, "Move it to GW7" (when.pick(gw):
 * Ahead's moveTo, one edit with toast and Undo), then the sheet closes; the move's own week is chosen first, so its
 * button waits for another week. Each gain forecast points, blue with "xP" (ui.js xpGain; owner, 2026-10-22). Under
 * it, `vs`: what its numbers count against.
 * when: {weeks: [{gw, ok, current, delta, label}], pick(gw) → bool, disabled, vs}. → {line, note, go (the button's
 * row)}
 */
function whenLine(when, sheet) {
  let sel = when.weeks.find((w) => w.current && w.ok)?.gw ?? null;
  const items = when.weeks.map((w) => {
    // a week it can't be made in: read out in words, not "em dash"
    const unsaid = w.ok ? null : { 'aria-hidden': 'true' };
    const kids = [
      h('span.g', unsaid, `GW${w.gw}`),
      h('span.v.m-num.wy-wv', unsaid, w.ok ? (w.delta == null ? '' : xpGain(w.delta)) : '—'),
    ];
    if (w.ok) {
      return h(
        'button.ah-ap.wy-wk',
        {
          type: 'button',
          class: { cur: w.current },
          dataset: { gw: w.gw },
          'aria-pressed': 'false',
          'aria-label': w.current ? C.COPY.whenHere(w.gw, w.delta) : C.COPY.whenWeek(w.gw, w.delta),
          onClick: () => {
            sel = w.gw;
            paint();
          },
        },
        kids,
      );
    }
    return h(
      'span.ah-ap.bad.wy-wk.off',
      { dataset: { gw: w.gw } },
      kids,
      h('span.sr-only', null, C.COPY.whenNone(w.gw)),
    );
  });
  const line = h(
    'div.wy-when',
    { role: 'group', 'aria-label': when.vs ? `${C.COPY.whenHead}: ${when.vs}` : C.COPY.whenHead },
    h('span.wy-wl', { 'aria-hidden': 'true' }, C.COPY.whenHead),
    h('div.ah-apills', null, items),
  );
  const go = h('div.ah-btnrow.wy-go');
  // the chosen week pressed, and its button: none while it is your transfer's own week (nothing to move)
  function paint() {
    for (const b of line.querySelectorAll('button.wy-wk')) {
      const on = Number(b.dataset.gw) === sel;
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('sel', on);
    }
    const w = when.weeks.find((x) => x.gw === sel && x.ok);
    const can = !!w && !w.current;
    go.hidden = !can;
    fill(
      go,
      can
        ? h(
            'button',
            {
              type: 'button',
              disabled: !!when.disabled,
              'aria-label': C.COPY.whenMove(w.gw, w.delta),
              onClick: () => {
                if (when.pick(w.gw) !== false) sheet.close();
              },
            },
            `${C.COPY.whenVerb} GW${w.gw}`,
          )
        : null,
    );
  }
  paint();
  const note = when.vs ? h('p.wy-wnote', { 'aria-hidden': 'true' }, when.vs) : null;
  return { line, note, go };
}

// ================================================================ run strip (§5.3: dots, or "Show runs" lines)

function runStrip(why, sheet) {
  const c = why.cmp;
  const n = why.noise;
  const winner = c.delta >= 0 ? why.a.label : why.b.label;
  const lead = c.lead ?? 0;
  const agree = `${C.COPY.agreement(lead, c.runs)} back ${winner}`;
  // what a dot measures and what the band is, named; on GW A's scale when the gaps are put back on it (runGaps)
  const scale = runGaps(c) !== c.diffs ? ` on GW${why.A}'s scale` : '';
  const capDots = `Each dot is one forecast run: ${why.a.label} minus ${why.b.short}, ${span(c.gws)}, in points${scale}.${n > 0 ? ` Shaded: within ±${fmt.num(n, 2)} pts, ${C.COPY.chargeName}.` : ''}`;
  const capLines = `Each line is one forecast run: the running gain of ${why.a.label} over ${why.b.label}, ${span(c.gws)}.`;
  const box = h('div.m-well.wy-box');
  const caption = h('p.m-foot.wy-fn');
  let lines = false;
  const paint = () => {
    fill(box, lines ? linesSvg(c, n) : swarmSvg(c, n, agree));
    caption.textContent = lines ? capLines : capDots;
  };
  const multi = c.gws.length > 1;
  const btn = multi
    ? h(
        'button.wy-tgl',
        {
          type: 'button',
          'aria-pressed': 'false',
          onClick: () => {
            lines = !lines;
            btn.classList.toggle('on', lines);
            btn.setAttribute('aria-pressed', String(lines));
            btn.textContent = lines ? 'Show dots' : 'Show runs';
            paint();
            if (lines) sheet.setDetent('large');
          },
        },
        'Show runs',
      )
    : null;
  paint();
  return h(
    'div.m-sec',
    null,
    h('h3', null, h('span', null, 'Every forecast run'), btn),
    h(
      'p.wy-agree',
      null,
      agree,
      h('span.m-foot', null, '. For information only: Forkcast plans on the average forecast.'),
    ),
    box,
    caption,
  );
}

/** Each run's window gap put back on the anchor's scale (engine.compareRoads diffsRef: each week ×k_0/k_h); what the
 *  label and the noise floor (×k_0) read. */
const runGaps = (c) => c?.diffsRef ?? c?.diffs ?? [];

/** Each run's tone: 'pos' | 'neg' | 'mid' (inside the noise band): its gap (runGaps) against the noise floor, like with
 *  like. c: a compare result with runs. */
const runTones = (c, noise) => Array.from(runGaps(c), (v) => (v > noise ? 'pos' : v < -noise ? 'neg' : 'mid'));

/** One dot per run: a − b over the window, placed on the scale it is toned on (runGaps, runTones), so a dot's colour
 *  always matches its side of the band; the ±noise band reads "too close". */
function swarmSvg(c, noise, label) {
  const vals = [...runGaps(c)];
  const tones = runTones(c, noise);
  const w = 350,
    ht = 104,
    r = 4.3,
    cy = 56;
  const lo = Math.min(-noise * 2, ...vals),
    hi = Math.max(noise * 2, ...vals);
  const pad = (hi - lo) * 0.08 || 0.5;
  const x0 = lo - pad,
    x1 = hi + pad;
  const X = (v) => 10 + ((v - x0) / (x1 - x0)) * (w - 20);
  const placed = [];
  [...vals]
    .map((v, i) => ({ v, i }))
    .sort((p, q) => p.v - q.v)
    .forEach((o) => {
      const x = X(o.v);
      let k = 0,
        y = cy;
      while (placed.some((p) => Math.hypot(p.x - x, p.y - y) < 2 * r + 0.8) && k < 40) {
        k++;
        y = cy + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * (r * 1.05);
      }
      placed.push({ x, y, v: o.v, i: o.i });
    });
  const step = x1 - x0 > 6 ? 2 : x1 - x0 > 2.5 ? 1 : 0.5;
  const ticks = [];
  for (let t = Math.ceil(x0 / step) * step; t <= x1; t += step) ticks.push(Number(t.toFixed(2)));
  return svg(
    'svg',
    { class: 'wy-swarm', viewBox: `0 0 ${w} ${ht}`, width: '100%', role: 'img', 'aria-label': label },
    noise > 0
      ? svg('rect', { class: 'band', x: X(-noise), y: 10, width: X(noise) - X(-noise), height: ht - 34, rx: 6 })
      : null,
    svg('line', { class: 'zero', x1: X(0), x2: X(0), y1: 12, y2: ht - 24 }),
    ticks.map((t) =>
      svg('text', { x: X(t), y: ht - 8, 'text-anchor': 'middle' }, `${t > 0 ? '+' : t < 0 ? '−' : ''}${Math.abs(t)}`),
    ),
    placed.map((p, j) =>
      svg('circle', {
        class: `dot ${tones[p.i]}`,
        style: { 'animation-delay': `${j * 20}ms` },
        cx: p.x.toFixed(1),
        cy: p.y.toFixed(1),
        r,
      }),
    ),
  );
}

/** One cumulative line per run across the window (lines draw over 400 ms). */
function linesSvg(c, noise) {
  const w = 350,
    ht = 150;
  const all = c.cumRuns.flat();
  const lo = Math.min(-noise * 2, 0, ...all),
    hi = Math.max(noise * 2, 0, ...all);
  const pad = (hi - lo) * 0.1 || 0.5;
  const y = (v) => 14 + (1 - (v - lo + pad) / (hi - lo + 2 * pad)) * (ht - 34);
  const xs = c.gws.map((_, i) => 34 + i * ((w - 50) / Math.max(1, c.gws.length - 1)));
  const tones = runTones(c, noise);
  return svg(
    'svg',
    {
      class: 'wy-swarm wy-lines',
      viewBox: `0 0 ${w} ${ht}`,
      width: '100%',
      role: 'img',
      'aria-label': 'Cumulative gain per forecast run',
    },
    noise > 0
      ? svg('rect', { class: 'band', x: 30, y: y(noise), width: w - 40, height: y(-noise) - y(noise), rx: 4 })
      : null,
    svg('line', { class: 'zero', x1: 30, x2: w - 10, y1: y(0), y2: y(0) }),
    c.gws.map((g, i) => svg('text', { x: xs[i], y: ht - 6, 'text-anchor': 'middle' }, `GW${g}`)),
    svg('text', { x: 4, y: y(0) + 3 }, '0'),
    c.cumRuns.map((run, r) =>
      svg('polyline', {
        class: `ln ${tones[r]}`,
        style: { 'animation-delay': `${r * 16}ms` },
        points: run.map((v, i) => `${xs[i].toFixed(1)},${y(v).toFixed(1)}`).join(' '),
      }),
    ),
  );
}
