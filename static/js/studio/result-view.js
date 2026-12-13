// Shared Studio presentation of solver results.

import * as api from '../api.js';
import { chipName, fin, fmt, h, icon } from '../ui.js';
import { callout, empty, statTile } from './kit.js';
import { lineChart, table } from './tables.js';

export const RESULT_KINDS = new Set(['solve', 'backtest']); // solve_tap.py writes their result.json

/** "GW6" / "GW1–38" from from/to. */
export const spanText = (s) =>
  s?.from == null ? '' : s.to == null || +s.to === +s.from ? `GW${s.from}` : `GW${s.from}–${s.to}`;

export function movesText(m) {
  const i = m?.in || [],
    o = m?.out || [];
  if (!i.length && !o.length) return 'hold';
  if (i.length > 3 || o.length > 3) return `${i.length} in / ${o.length} out`;
  return `${i.join(', ') || '—'} in / ${o.join(', ') || '—'} out`;
}

/** A job's outcome in one line, from job.summary (api/jobs.py summarize / _finalize). */
export function summaryText(job) {
  const s = job?.summary;
  if (api.isActive(job)) return job.status === 'queued' ? 'Waiting for a free slot' : 'Running…';
  if (job?.status === 'error' || job?.status === 'cancelled') return job.error || s?.error || job.status;
  if (!s) return '';
  if (RESULT_KINDS.has(job.kind)) {
    if (s.error) return s.error;
    // --entry runs carry the manager's earlier rounds as history rows in total_pred
    const hist = Object.keys(s.captains || {}).some((g) => +g < +s.from);
    const played = fin(s.total_act) && +s.total_act > 0;
    if (job.kind === 'backtest' || (s.to != null && +s.to !== +s.from)) {
      return [
        spanText(s),
        !hist && fin(s.total_pred) && `pred ${fmt.pts(s.total_pred)}`,
        played && `${fmt.int(s.total_act)} pts`,
        s.rank && `rank ${s.rank}`,
      ]
        .filter(Boolean)
        .join(' · ');
    }
    const gw = s.from;
    return [
      `${spanText(s)}: ${movesText(s.gw_moves?.[gw])}`,
      chipName(s.chips?.[gw]),
      s.captains?.[gw] && `C ${s.captains[gw]}`,
      !hist && fin(s.total_pred) && `pred ${fmt.pts(s.total_pred)}`,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  if (s.gw != null)
    return [job.kind === 'rate' ? 'Rating' : 'Preview', s.season, `GW${s.gw}`, s.full && '(full)']
      .filter(Boolean)
      .join(' ');
  return s.last_line || '';
}

/** table_cells[meta.committed_table] and its totals (api/jobs.py _committed_table). */
export function committedCells(res) {
  const all = res?.table_cells || [];
  let i = res?.meta?.committed_table;
  if (!Number.isInteger(i) || i < 0 || i >= all.length) i = all.length - 1;
  return { cells: all[i] || [], totals: res?.table_totals?.[i] || {} };
}

// Realised columns of unplayed rounds hold 0 placeholders: blank them (shown as —).
const REALISED = ['act', 'pred.s', 'avg', 'diff', 'asub', 'ia', 'da', 'fa', 'ca', 'bna', 'dact', 'cap.rk'];

/** Committed rows with `_played`; unplayed rounds' realised fields null. */
export function committedRows(res) {
  const committed = res?.committed || {};
  const last = res?.meta?.last_played;
  return committedCells(res).cells.map((c) => {
    const gw = Number(c.GW);
    const t = committed[gw]?.team;
    const played = typeof t?.played === 'boolean' ? t.played : last == null || gw <= last;
    const r = { ...c, _played: played };
    if (!played) {
      for (const k of REALISED) if (k in r) r[k] = null;
      if (typeof r['my.cap'] === 'string') r['my.cap'] = r['my.cap'].replace(/\s+-?\d+$/, '');
    }
    return r;
  });
}

// Committed-table columns in print order (results.py _table_spec): [key, label, decimals (null = text), title]; columns
// a run did not print are skipped.
const CELL_COLS = [
  ['GW', 'GW', 0],
  ['CH', 'Chip', null, 'Chip played'],
  ['A', 'FT', 0, 'Free transfers available'],
  ['F', 'Used', 0, 'Free transfers used'],
  ['H', 'Hits', 0, 'Paid transfers'],
  ['pred', 'Pred', 1, 'Predicted points: the eleven and the captain'],
  ['pred.s', 'Pred AS', 1, 'Predicted points after auto-subs'],
  ['asub', 'Auto-sub', 0, 'Points the auto-subs added'],
  ['act', 'Actual', 0, 'Points scored'],
  ['avg', 'Avg', 0, 'FPL average score'],
  ['diff', '± avg', 0, 'Actual minus the FPL average'],
  ['rank', 'Rank', null, 'Overall rank after the round, from rank brackets (~ = estimated)'],
  ['ip', 'Ideal p', 1],
  ['ia', 'Ideal a', 0],
  ['dp', 'Δ ideal p', 1],
  ['da', 'Δ ideal a', 0],
  ['fp', 'Fresh p', 1],
  ['fa', 'Fresh a', 0],
  ['cp', 'Cap p', 1, "Captain's prediction"],
  ['ca', 'Cap a', 0, "Captain's points"],
  ['bnp', 'Bench p', 1, "Bench's prediction"],
  ['bna', 'Bench a', 0, "Bench's points"],
  ['my.cap', 'Captain', null, 'Captain after auto-subs, with his points'],
  [
    'cap.rk',
    'Cap rank',
    null,
    "#n: the crowd's captaincy rank of your captain; pk: his points place among the crowd's ten most captained",
  ],
  ['in', 'In', null],
  ['out', 'Out', null],
  ['dh0', 'Δ h0', 1],
  ['dws', 'Δ ws', 1],
  ['dact', 'Δ act', 0],
  ['burn', 'Burn £', 1, 'Sale value lost on the players sold (£m)'],
  ['TV', 'TV £', 1, 'Team value (£m)'],
  ['ITB', 'Bank £', 1, 'Money in the bank (£m)'],
  ['Tot', 'Value £', 1, 'Team value + bank (£m)'],
  ['LV', 'Liquid £', 1, 'Liquid value (£m)'],
  ['t.cap', 'Most capt.', null],
  ['t.vc', 'Most vice', null],
  ['t.in', 'Most in', null],
  ['t.sel', 'Most owned', null],
  ['miss', 'Missed', null, 'Best scorer among the 20 most-owned players not in the squad (#n = his prediction rank)'],
  ['top5', 'Top 5 owned', null],
];
const SIGNED = new Set(['diff', 'dp', 'da', 'dh0', 'dws', 'dact', 'burn']);

/** Sortable per-GW committed table, CSV export. */
export function cellsTable(res, { maxHeight = 460, csv = 'committed.csv' } = {}) {
  const rows = committedRows(res);
  if (!rows.length) return empty('This run printed no committed table.');
  const keys = new Set(rows.flatMap(Object.keys));
  const known = new Set(CELL_COLS.map((c) => c[0]));
  const extra = [...keys].filter((k) => !known.has(k) && !k.startsWith('_')).map((k) => [k, k, null]);
  const columns = [...CELL_COLS.filter(([k]) => keys.has(k)), ...extra].map(([key, label, d, title]) => ({
    key,
    label,
    title,
    num: d != null,
    fmt:
      d == null
        ? undefined
        : (v) => (typeof v === 'number' ? (SIGNED.has(key) ? fmt.signed(v, d) : fmt.num(v, d)) : v || fmt.dash),
  }));
  const el = table({
    columns,
    rows,
    sortKey: 'GW',
    sortDir: 'asc',
    stickyFirst: true,
    dense: true,
    maxHeight,
    csv,
    rowClass: (r) => [!r._played && 'rs-unplayed', r.CH && 'rs-chip'],
    caption: 'Committed rounds',
  });
  el.classList.add('rs-cells');
  return el;
}

/** "455k" / "~1.2m" / ">5.0m" / "40" (results.py rank_at) → number, else null. */
export function parseRank(s) {
  const m = /^[~>]?\s*([\d.]+)\s*([km])?$/i.exec(
    String(s ?? '')
      .trim()
      .replace(/,/g, ''),
  );
  return m ? Math.round(parseFloat(m[1]) * ({ k: 1e3, m: 1e6 }[m[2]?.toLowerCase()] || 1)) : null;
}

/** Cumulative pred and act per GW (act stops at the last played round), rank per GW. */
export function cumulative(res) {
  let p = 0,
    a = 0;
  const pred = [],
    act = [],
    rank = [];
  for (const r of committedRows(res)) {
    const gw = Number(r.GW);
    if (!Number.isFinite(gw)) continue;
    if (fin(r.pred)) p += Number(r.pred);
    pred.push([gw, +p.toFixed(2)]);
    const played = r._played && fin(r.act);
    if (played) a += Number(r.act);
    act.push([gw, played ? a : null]);
    rank.push([gw, r._played ? parseRank(r.rank) : null]);
  }
  return { pred, act, rank };
}

/** Rank by GW; ranks span 10 to 10M, so y = −log10(rank). */
export function rankChart(series, opts = {}) {
  return lineChart({
    xFmt: (x) => `GW${x}`,
    yLabel: 'Overall rank',
    yZero: false,
    height: 200,
    ...opts,
    yFmt: (v) => fmt.compact(10 ** -v),
    series: series.map((s) => ({ ...s, points: s.points.map(([x, r]) => [x, r > 0 ? -Math.log10(r) : null]) })),
  });
}

/** Totals: predicted, actual, last rank, hits (+ pool, τ). */
export function resultTiles(job, res) {
  const s = job?.summary || {};
  const m = res?.meta || {};
  const { totals } = committedCells(res);
  const rows = committedRows(res);
  const played = rows.filter((r) => r._played);
  const ranked = [...played].reverse().find((r) => parseRank(r.rank) != null);
  const pred = totals.pred ?? s.total_pred,
    act = totals.act ?? s.total_act,
    hits = totals.hits ?? s.hits;
  const hist = rows.some((r) => +r.GW < +(m.from ?? s.from));
  return h(
    'div.grid-4',
    null,
    statTile({
      label: 'Predicted',
      value: fmt.pts(pred),
      sub: [spanText(m.from != null ? m : s), hist && 'incl. entry history'].filter(Boolean).join(' · '),
    }),
    statTile({
      label: 'Actual points',
      value: played.length ? fmt.int(act) : fmt.dash,
      tone: played.length ? 'gain' : null,
      sub: played.length ? `${played.length} of ${rows.length} rounds played` : 'not played yet',
    }),
    statTile({
      label: 'Rank',
      value: ranked?.rank || s.rank || fmt.dash,
      sub: ranked ? `after GW${ranked.GW}` : 'no rank available',
    }),
    statTile({
      label: 'Hits',
      value: fmt.int(hits),
      tone: +hits > 0 ? 'warn' : null,
      sub:
        [m.pool || s.pool, fin(m.tau ?? s.tau) && `τ ${fmt.num(m.tau ?? s.tau, 2)}`].filter(Boolean).join(' · ') ||
        null,
    }),
  );
}

/**
 * Tone of a result note (tap/solve_tap.py warnings): an overspending or short plan is a loss; row caveats and data
 * notices ([poll] / [rank]) are info.
 */
export const noteTone = (w) =>
  /NEGATIVE|INCOMPLETE|goes negative/i.test(w)
    ? 'loss'
    : /not played yet|reuse the anchor|^\s*\[(poll|rank)\] |no manager rows/i.test(w)
      ? 'info'
      : 'warn';

/** The result's notes, one callout per tone, worst first. */
export function warningsBlock(res) {
  const w = res?.warnings || [];
  const groups = ['loss', 'warn', 'info']
    .map((t) => [t, w.filter((x) => noteTone(x) === t)])
    .filter(([, xs]) => xs.length);
  return groups.length
    ? h(
        'div.stack.tight',
        null,
        groups.map(([t, xs]) =>
          callout(
            t,
            h(
              'ul.rs-notes',
              null,
              xs.map((x) => h('li', null, x)),
            ),
          ),
        ),
      )
    : null;
}

/** The run's error (job or result), traceback behind a disclosure. */
export function errorBlock(job, res) {
  const msg = res?.error || (job?.status === 'error' || job?.status === 'cancelled' ? job.error : null);
  if (!msg) return null;
  return h(
    'div.callout',
    { class: job?.status === 'cancelled' ? 'warn' : 'loss' },
    icon('warn'),
    h(
      'div.stack.tight',
      null,
      h('strong', null, msg),
      res?.traceback
        ? h('details', null, h('summary.muted', null, 'Traceback'), h('pre.log.rs-pre', null, res.traceback))
        : null,
    ),
  );
}
