// Backtests result cards and running-job progress.

import { enc } from '../api.js';
import { fmt, h, icon } from '../ui.js';
import { jobStatusPill } from './flags.js';
import { empty } from './kit.js';
import { cumulativePointsChart } from './result-charts.js';
import {
  cellsTable,
  committedCells,
  cumulative,
  errorBlock,
  rankChart,
  resultTiles,
  spanText,
  warningsBlock,
} from './result-view.js';
import { cmdBlock, logBlock } from './run-detail.js';

/** summary.chips {gw: 'wc'} → "WC 4 · BB 5", GW order. */
export const playedChips = (chips) =>
  Object.entries(chips || {})
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([gw, c]) => `${String(c).toUpperCase()} ${gw}`)
    .join(' · ');

/** Progress from the log: one committed-table row per solved round under "COMMITTED (rounds a-b)" (results.py
 * ResultsTable.row). */
function progressOf(log) {
  const i = log.lastIndexOf('COMMITTED (rounds ');
  if (i < 0) return null;
  const [head, ...lines] = log.slice(i).split('\n');
  const m = /\(rounds (\d+)-(\d+)\)/.exec(head);
  if (!m) return null;
  const a = +m[1],
    b = +m[2];
  let last = null;
  for (const line of lines) {
    if (line.startsWith('TOTAL:')) break;
    const r = /^\s+(\d+)\s/.exec(line);
    if (r && +r[1] >= a && +r[1] <= b && (last == null || +r[1] > last)) last = +r[1];
  }
  return { a, b, last };
}

export function progressView() {
  const bar = h('progress.bt-bar', { 'aria-label': 'Backtest progress' });
  const txt = h('span.small.muted', null, 'Loading predictions and τ before the first round…');
  const el = h('div.bt-progress', null, bar, txt);
  el.update = (log) => {
    const p = progressOf(log || '');
    if (!p) return;
    const n = p.b - p.a + 1,
      done = p.last == null ? 0 : p.last - p.a + 1;
    bar.max = n;
    bar.value = done;
    txt.textContent =
      p.last == null ? `Solving GW${p.a}…` : `GW${p.last} solved · ${done} of ${n} rounds (GW${p.a}–${p.b})`;
  };
  return el;
}

export function resultView(job, result, loadIntoForm) {
  const s = job.summary || {};
  const head = h(
    'div.bt-head',
    null,
    h(
      'div.stack.tight',
      null,
      h('strong.bt-title', null, job.label || job.id),
      h(
        'span.small.muted',
        null,
        [s.season ?? job.values?.season, spanText(s), playedChips(s.chips), `${fmt.ago(job.created)}`]
          .filter(Boolean)
          .join(' · '),
      ),
    ),
    h('span.spacer'),
    jobStatusPill(job.status),
    job.values
      ? h(
          'button.btn.sm',
          { type: 'button', title: 'Put these settings in the form', onClick: () => loadIntoForm(job.values) },
          icon('reset', { size: 14 }),
          'Load settings',
        )
      : null,
    h('a.btn.sm.ghost', { href: `#/runs?job=${enc(job.id)}` }, 'Open in Runs'),
  );
  if (!committedCells(result).cells.length) {
    // no result, or failed before round 1
    return [
      head,
      cmdBlock(job, { ran: false }),
      errorBlock(job, result) || empty('This backtest left no result.'),
      warningsBlock(result),
      logBlock(job, { open: job.status === 'error' && !result?.traceback }),
    ];
  }
  const c = cumulative(result);
  return [
    head,
    cmdBlock(job, { ran: false }),
    errorBlock(job, result),
    resultTiles(job, result),
    cumulativePointsChart(c, 'div.bt-chart', 260),
    c.rank.some(([, r]) => r)
      ? h('div.bt-chart', null, h('h3.rs-h', null, 'Overall rank by GW'), rankChart([{ name: 'Rank', points: c.rank }]))
      : null,
    h('h3.rs-h', null, 'Per gameweek'),
    cellsTable(result, { csv: `backtest_${job.id}.csv`, maxHeight: 520 }),
    warningsBlock(result),
    logBlock(job),
  ];
}
