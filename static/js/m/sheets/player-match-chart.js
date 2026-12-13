import { fmt, h, posCode, xpNum } from '../../ui.js';
import { COPY } from '../calls.js';
import { LAST_N } from './player-chart-model.js';
import { pairView } from './player-pair-chart.js';
import * as S from './strip.js';
import {
  infoBtn,
  pastSums,
  sum,
  LABEL_ROOM,
  WORD,
  esc,
  f1,
  fixText,
  L,
  measure,
  niceMax,
  oppChip,
  R,
  svgEl,
  T,
  xpSvg,
} from './player-chart-common.js';

/** A strip's points scale: its lowest score (a negative one) and highest bar over past, forecast and the replaced
 *  player's ○ alike: a bar of 5 is as tall in both. */
function scaleOf(m, G) {
  const epl = G.cols.filter((c) => c.kind === 'epl'),
    gws = G.cols.filter((c) => c.kind === 'gw');
  const tops = [
    ...epl.map((x) => x.points ?? 0),
    ...gws.flatMap((f) => [f.xp ?? 0, ...f.runs]),
    ...(m.comp?.xp ?? []).map((v) => v ?? 0),
  ];
  return { low: Math.min(0, ...epl.map((x) => x.points ?? 0)), peak: Math.max(0, ...tops) };
}

/** A cup column's spoken words: "Champions League v Athletic, home, 59 minutes". */
function cupWords(c) {
  const day = Number.isFinite(c.kickoff)
    ? new Date(c.kickoff * 1000).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
    : null;
  const opp = c.opp_name || c.opp;
  const mins = c.next
    ? null
    : c.in_squad === false
      ? 'not in the squad'
      : Number.isFinite(c.minutes)
        ? `${c.minutes} minutes`
        : null;
  return [
    `${S.cupName(c.league)}${opp ? ` v ${opp}` : ''}`,
    c.home == null ? null : c.home ? 'home' : 'away',
    day,
    mins,
  ]
    .filter(Boolean)
    .join(', ');
}

/** LAST 6 over NEXT 5, two lines on one points scale (strip.js layout; owner, 2026-10-14): his matches as solid bars
 *  (width = minutes) on a dotted line at his position's average; cups between them as grey columns; under them the
 *  forecast as hollow green bars, the runs as ticks (a local page's), the replaced player of a buy as ○. Under each
 *  column: the GW (a cup: its competition) and the opponent on FPL's difficulty colour. */
export function matchStrip(m, G, { low, peak } = scaleOf(m, G)) {
  const { W, lines, cols } = G;
  const H = 64,
    RH = 16,
    CAP = 18,
    GAP = 14;
  const epl = cols.filter((c) => c.kind === 'epl');
  const ymin = low < 0 ? -5 * Math.ceil(-low / 5) : 0;
  // room above the tallest bar for its value label, under the captions; a step up when the label would not fit
  let ymax = niceMax(peak);
  while (((ymax - peak) / (ymax - ymin)) * H < LABEL_ROOM) ymax += 5;
  const avg = m.avg?.points;
  const avgText = Number.isFinite(avg) && epl.length ? `${posCode(m.pos)} avg ${f1(avg)}` : null;
  const b = [];
  // the lines one under the other (strip.js layout: past, then forecast; a too-long row goes on over the next), GAP
  // between
  let top = 0;
  lines.forEach((line, i) => {
    top = drawLine(line, top, i > 0 && !lines[i - 1].cols[0]?.ahead === !line.cols[0]?.ahead) + GAP;
  });
  const said = (c) =>
    c.kind === 'cup'
      ? cupWords(c)
      : `GW${c.gw} ${fixText(c.opp, c.home)} ${c.minutes ? `${c.points} pts in ${c.minutes} min` : c.minutes == null ? 'not played yet' : "didn't play"}`;
  const past = cols.filter((c) => !c.ahead);
  const label =
    `${past
      .filter((c) => c.kind !== 'slot')
      .map(said)
      .join(', ')}` +
    `${avgText ? `; ${WORD[m.pos] ?? m.pos} averaged ${f1(avg)} a match in those rounds` : ''}` +
    `; forecast ${cols
      .filter((c) => c.ahead)
      .map((c) =>
        c.kind === 'cup'
          ? cupWords(c)
          : `GW${c.gw} ${c.fx.map((o) => fixText(o.opp, o.home)).join(' and ') || 'no match'} ${fmt.pts(c.xp)}${c.rank ? `, ${rankWords(c, m.pos)}` : ''}`,
      )
      .join('; ')}`;
  return svgEl(W, top - GAP, b.join(''), label, 'ps-chart.ps-match');

  /** One line of columns from y `top` → its bottom: captions, the plot, then each column's GW and opponents; `more`: a
   *  row's line after its first, without its caption. */
  function drawLine({ cols: lc }, top, more) {
    const y0 = top + CAP;
    const sy = (v) => y0 + H - ((v - ymin) / (ymax - ymin)) * H;
    // opponent lines: as many as the columns use (strip.js `row`); a double's second under its first
    const lineOf = (c, q = 0) => c.row + q;
    const oppRows = Math.max(
      1,
      ...lc.filter((c) => c.kind !== 'cup').map((c) => lineOf(c, Math.max(0, (c.fx?.length ?? 1) - 1)) + 1),
    );
    const yGw = y0 + H + 16;
    const yOpp = (c, q = 0) => yGw + RH * (1 + lineOf(c, q));
    // the line's own end: the shorter line ends short of W (one column width for both)
    const end = lc.length ? lc.at(-1).x + lc.at(-1).w : W;
    // no venue line: an opponent's code says it, "COV" at home, "cov" away, a cup "H" or "A" on its line (owner,
    // 2026-10-16)
    const yEnd = yGw + RH * oppRows;
    // a cup's column: a grey band behind the plot and down through its labels (quiet: FPL scores no points)
    for (const c of lc) if (c.kind === 'cup') b.push(R(c.x + 1, y0 - 4, c.w - 2, yEnd + 10 - y0, 'var(--track)'));
    // a line every 5 points, unnumbered: every bar carries its value
    for (let v = ymin; v <= ymax; v += 5) b.push(L(0, sy(v), end, sy(v), 'var(--hair)'));
    // a cup's venue where a match has its opponent
    const venue = (c, home) => (home == null ? '' : T(c.cx, yGw + RH, home ? 'H' : 'A'));
    // opponent on its FPL difficulty colour (the pitch's chips), a match's as a forecast GW's; an end column's chip
    // slides in to stay on the chart
    const chip = (c, opp, home, fdr, y) => oppChip(c, opp, home, fdr, y, W);
    for (const c of lc) {
      if (c.kind === 'epl') {
        const p = c.points ?? 0,
          mn = c.minutes ?? 0;
        // a match he didn't play: "0′"; one not kicked off yet (api/card.py _match: no minutes) nothing (owner,
        // 2026-10-31)
        if (!mn) {
          if (c.minutes != null) b.push(T(c.cx, sy(0) - 4, '0′'));
        } else {
          const bw = Math.max(2, (c.w * 0.66 * Math.min(mn, 90)) / 90);
          b.push(
            `<g class="past" data-gw="${c.gw}" data-pts="${p}" data-min="${mn}">` +
              R(c.cx - bw / 2, Math.min(sy(p), sy(0)), bw, Math.abs(sy(0) - sy(p)), 'var(--ink-2)') +
              T(c.cx, Math.min(sy(p), sy(0)) - 4, p, { fill: 'var(--ink)', cls: 'v' }) +
              '</g>',
          );
        }
        b.push(
          T(c.cx, yGw, c.gw),
          c.opp ? chip(c, c.opp, c.home, c.fdr, yOpp(c)) : T(c.cx, yOpp(c), '–', { fill: 'var(--ink)', cls: 'v' }),
        );
      } else if (c.kind === 'cup') {
        // his minutes where a match has its bar ("59′", "0′" unused, "—" not in the squad; a coming one none), the
        // competition where a match has its GW ("CS" if the full one doesn't fit: strip.js `code`, within its codeAt),
        // the venue as a match's; all grey; no opponent
        b.push(
          `<g class="cup${c.next ? ' next' : ''}" data-league="${esc(c.league)}" data-min="${c.minutes ?? ''}" data-kickoff="${c.kickoff ?? ''}"${c.next ? ` data-before="${c.before}"` : ''}><title>${esc(cupWords(c))}</title>` +
            (c.next ? '' : T(c.cx, sy(0) - 4, S.cupMinutes(c))) +
            T(S.within(c.cx, measure(c.code), ...c.codeAt), yGw, c.code) +
            venue(c, c.home) +
            '</g>',
        );
      } else if (c.kind === 'gw') {
        // (the replaced player's ○ counted too: his number over both, never under the ○; owner, 2026-11-12, "what are
        // these circles", "fix bug")
        const vs = m.comp?.xp[m.fut.findIndex((x) => x.gw === c.gw)];
        const top2 = Math.max(c.xp ?? 0, ...c.runs, vs ?? 0);
        const opp = c.fx.map((o) => fixText(o.opp, o.home)).join(' + ') || '–';
        const lo = c.runs.length ? Math.min(...c.runs) : null,
          hi = c.runs.length ? Math.max(...c.runs) : null;
        const aria = `GW${c.gw}, ${opp}, ${fmt.pts(c.xp)} expected points${rankWords(c, m.pos) ? `, ${rankWords(c, m.pos)}` : ''}${c.runs.length ? `, forecasts range ${fmt.pts(lo)} to ${fmt.pts(hi)}` : ''}${c.inPlan ? '' : ', forecast only'}`;
        const bw = c.w * 0.5;
        let g = `<g class="fc${c.inPlan ? '' : ' edge'}" data-gw="${c.gw}" data-xp="${fmt.pts(c.xp)}" data-rank="${c.rank?.rank ?? ''}" data-n="${c.rank?.n ?? ''}"><title>${esc(aria)}</title>`;
        if (c.xp != null) {
          g += R(
            c.cx - bw / 2,
            sy(Math.max(c.xp, 0)),
            bw,
            Math.abs(sy(0) - sy(Math.max(c.xp, 0))),
            'var(--xp)',
            `fill-opacity=".12" stroke="var(--xp)" stroke-width="1"${c.inPlan ? '' : ' stroke-dasharray="3 2"'}`,
          );
        }
        // the runs as ticks: their agreement, not an outcome range
        for (const r of c.runs)
          g += L(c.cx - bw / 2 - 3, sy(r), c.cx + bw / 2 + 3, sy(r), 'var(--xp)', 0.6, 'opacity=".55" class="run"');
        // its value in the past bars' style (one for every code and value; owner, 2026-10-08), in the forecast's blue
        // (ui.js xpNum's, no chip)
        g += xpSvg(c.cx, sy(top2) - 6, fmt.pts(c.xp));
        if (vs != null)
          g += `<circle class="vs" data-xp="${fmt.pts(vs)}" cx="${(c.cx + bw / 2 + 1).toFixed(1)}" cy="${sy(vs).toFixed(1)}" r="3" fill="var(--surface)" stroke="var(--ink-2)" stroke-width="1.2"/>`;
        b.push(`${g}</g>`, T(c.cx, yGw, c.gw));
        // a double's two opponents stacked
        const k = c.fx.length;
        if (!k) b.push(T(c.cx, yOpp(c), '–', { fill: 'var(--ink)', cls: 'v' }));
        c.fx.forEach((o, q) => {
          b.push(chip(c, o.opp, o.home, o.fdr, yOpp(c, q)));
        });
      }
    }
    // its captions over the plot. Past line: the seasons ("2025 | 2026", a dotted divider where one ends) and his
    // position's average at its right end; forecast line: "forecast"
    if (lc[0]?.ahead) {
      if (!more) b.push(T(0, y0 - 8, 'forecast', { anchor: 'start', mark: true }));
      return yEnd + 6;
    }
    const avgFits = !more && !!avgText && end - measure(avgText) >= 0;
    const avgX0 = avgFits ? end - measure(avgText) : end;
    const segs = [];
    lc.forEach((c, i) => {
      if (c.season == null) return;
      if (!segs.length || segs.at(-1).season !== c.season) segs.push({ season: c.season, i0: i });
    });
    segs.forEach((sg, k) => {
      const x = lc[sg.i0].x;
      if (k > 0) b.push(L(x - 1, y0 - 14, x - 1, y0 + H, 'var(--border-2)', 1, 'stroke-dasharray="2 3"'));
      const word = `${sg.season}`;
      const [tx, anchor] = k === 0 && segs.length > 1 ? [lc[segs[1].i0].x - 5, 'end'] : [x + 2, 'start'];
      const [l, r] = anchor === 'end' ? [tx - measure(word), tx] : [tx, tx + measure(word)];
      if (l >= 0 && r < avgX0 - 6) b.push(T(tx, y0 - 8, word, { anchor }));
    });
    if (avgText) {
      // across match columns only (a cup has no points to measure against it)
      const runs = [];
      for (const c of lc) {
        if (c.kind !== 'epl') continue;
        const r = runs.at(-1);
        if (r && Math.abs(r[1] - c.x) < 0.5) r[1] = c.x + c.w;
        else runs.push([c.x, c.x + c.w]);
      }
      b.push(
        `<g class="avg" data-v="${f1(avg)}">${runs.map(([a, z]) => L(a, sy(avg), z, sy(avg), 'var(--ink)', 1, 'stroke-dasharray="1.5 2.5"')).join('')}` +
          (avgFits
            ? `<text x="${(end - 3).toFixed(1)}" y="${(y0 - 8).toFixed(1)}" text-anchor="end" fill="var(--muted)">${esc(avgText)}</text>`
            : '') +
          '</g>',
      );
    }
    return yEnd + 6;
  }
}

/** "12th of 79 midfielders in GW6" (a forecast column's spoken words) */
const rankWords = (f, pos) =>
  f.rank ? `${fmt.ordinal(f.rank.rank)} of ${f.rank.n} ${WORD[pos] ?? 'players'} in GW${f.gw}` : '';

/** LAST 6 · NEXT 5 (NEXT 5 alone with no past matches): a cap label (`title`: the player's name where two are
 *  compared), the drawn columns' sums, the key behind ⓘ (key: {open, toggle}); on `scale` (scaleOf) when shared. */
/** A strip's sums: his past matches' points and minutes, the forecast's xP over its weeks. Each sum unbroken (no-break
 *  spaces, none after a span's dash: "GW9–" over "15" at 320 px); the forecast's names its weeks, in blue with "xP". */
function stripSums(m) {
  const { pts, mins } = pastSums(m.past);
  const next = sum(m.fut.map((f) => f.xp));
  const nb = (x) => x.replace(/ /g, '\u00a0').replace(/–/g, '\u2060–\u2060');
  return h(
    'span.ps-sums',
    null,
    m.past.length ? `${nb(`${pts} pts in ${mins}′`)} · ` : null,
    h('span.ps-sum', null, `${nb(COPY.span(m.fut.map((f) => f.gw)))}\u00a0`, xpNum(fmt.pts(next))),
  );
}

export function stripSection(m, G, key) {
  // (two compared: the summary and the paired strip, no single player's heading, sums or key)
  if (m.two) return pairView(m, m.rows, G.W);
  const head = stripSums(m);
  const info = infoBtn(key, 'What the chart shows');
  return h(
    'div.m-sec.ps-strip',
    null,
    h(
      'h3',
      null,
      h('span', null, m.slots ? `Last ${m.past.length || LAST_N} · next ${m.fut.length}` : `Next ${m.fut.length}`),
      h('span.ps-tot.m-num', null, head, info),
    ),
    matchStrip(m, G),
    m.unavailable ? h('p.ps-nopast', null, 'Past matches unavailable') : null,
    key.open ? h('p.ps-note', null, stripKey(m, G.cols)) : null,
  );
}

/** The chart's key behind its ⓘ (stripSection): a sentence for each kind of mark the columns `cols` draw, none for a
 *  mark not drawn. Pure. → text */
export function stripKey(m, cols) {
  const cups = cols.filter((c) => c.kind === 'cup');
  const ticks = m.fut.some((f) => f.runs.length); // ticks sentence only where drawn
  // cups played since his last league match lead the forecast's line (strip.js `after`)
  const among = [
    cups.some((c) => !c.next && c.ahead) ? 'his cup games since his last league match' : null,
    cups.some((c) => c.next) ? "his club's coming cup games" : null,
  ]
    .filter(Boolean)
    .join(', then ');
  // forecast GWs past your plan (the switcher locks them): bars dashed (matchStrip's .fc.edge)
  const past = m.fut.filter((f) => !f.inPlan).map((f) => f.gw);
  // competitions drawn, code with name ("CL Champions League"): a grey code is said nowhere else; a cup's venue its
  // letter
  const codes = [...new Set(cups.map((c) => c.league))].map((l) => `${S.cupCode(l)} ${S.cupName(l)}`).join(', ');
  const venue = cups.some((c) => c.home != null) ? '; H home, A away' : '';
  return (
    `${COPY.runSpread(ticks)}${m.comp ? ` ○ ${m.comp.name}${m.comp.chance != null && m.comp.chance < 100 ? ` (${m.comp.chance}% to play)` : ''}, the player he replaces.` : ''}` +
    ` Opponent: FPL's difficulty, green easy to red hard; ${COPY.oppCase}.` +
    `${past.length ? ` Dashed: ${COPY.span(past)}, past your plan.` : ''}` +
    `${cups.some((c) => !c.next) ? ' Grey: his other competitions, his minutes in each (0′ an unused sub, — not in the squad).' : ''}` +
    `${among ? ` Among the forecast, grey: ${among}.` : ''}${codes ? ` ${codes}${venue}.` : ''}`
  );
}
