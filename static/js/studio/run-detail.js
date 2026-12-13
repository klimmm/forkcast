// Studio run details, actions, and the shared command and log panels.

import * as api from '../api.js';
import { enc } from '../api.js';
import { chipName, fin, fmt, h, icon, toast } from '../ui.js';
import { jobRunner, jobStatusPill } from './flags.js';
import { card, confirm, copyText, empty, pill } from './kit.js';
import { cumulativePointsChart } from './result-charts.js';
import {
  RESULT_KINDS,
  cellsTable,
  committedCells,
  cumulative,
  errorBlock,
  resultTiles,
  summaryText,
  warningsBlock,
} from './result-view.js';
import { table } from './tables.js';

const SOLVER_KINDS = new Set(['solve', 'backtest', 'preview', 'rate']);
const LOG_CALLS = 16; // jobs.py serves 256 KB per log call: show up to 4 MB

const ansiEscape = '\x1b';
const ansiSequence = new RegExp(`${ansiEscape}\\[[0-9;]*[A-Za-z]`, 'g');
const stripAnsi = (s) => String(s || '').replace(ansiSequence, '');

function cmdLine(label, cmd) {
  return cmd
    ? h(
        'div.rs-cmd',
        null,
        h('span.rs-cmd-label', null, label),
        h('code.mono', null, cmd),
        h(
          'button.icon-btn',
          {
            type: 'button',
            title: `Copy ${label.toLowerCase()} command`,
            'aria-label': `Copy ${label.toLowerCase()} command`,
            onClick: () => copyText(cmd),
          },
          icon('copy', { size: 14 }),
        ),
      )
    : null;
}

/** Solver command (to paste in a terminal) and, unless `ran` is false, the one the Studio ran. */
export const cmdBlock = (job, { ran = true } = {}) =>
  h(
    'div.rs-cmds',
    null,
    cmdLine('Solver', job.solver_cmd),
    ran && job.cmd !== job.solver_cmd ? cmdLine('Ran', job.cmd) : null,
  );

async function fetchLog(id) {
  let offset = 0,
    text = '',
    calls = 0,
    done = false;
  while (calls++ < LOG_CALLS) {
    const c = await api.getJobLog(id, offset);
    text += c?.text || '';
    done = !c || c.done || !(c.offset > offset);
    if (done) break;
    offset = c.offset;
  }
  return done ? text : `${text}\n[Studio] log truncated after ${LOG_CALLS} reads`;
}

/** A finished job's whole log, fetched on first open. */
export function logBlock(job, { open = false, summary = 'Log' } = {}) {
  const pre = h('pre.log.rs-pre', { tabindex: 0, 'aria-label': 'Job output' });
  let loaded = false;
  const load = async () => {
    if (loaded) return;
    loaded = true;
    pre.textContent = 'Loading…';
    try {
      pre.textContent = stripAnsi(await fetchLog(job.id)) || '(empty log)';
      pre.scrollTop = pre.scrollHeight;
    } catch (e) {
      loaded = false;
      pre.textContent = e.message;
    }
  };
  const d = h('details.rs-log', { open }, h('summary', null, summary), pre);
  d.addEventListener('toggle', () => {
    if (d.open) load();
  });
  if (open) load();
  return d;
}

/** Ask, delete, toast → true when deleted. */
export async function deleteJobFlow(job) {
  const ok = await confirm({
    title: 'Delete this run?',
    body: `${job.label || job.id}: its log${RESULT_KINDS.has(job.kind) ? ', result' : ''}${job.html_url ? ', page' : ''} and record are removed${api.isActive(job) ? ' after it is cancelled' : ''}. This cannot be undone.`,
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!ok) return false;
  try {
    await api.deleteJob(job.id);
    toast('Run deleted', 'ok', { timeout: 2500 });
    return true;
  } catch (e) {
    toast(e.message, 'error');
    return false;
  }
}

// ---------------------------------------------------------------- job detail

function movesTable(s) {
  const gws = [...new Set([...Object.keys(s.captains || {}), ...Object.keys(s.gw_moves || {})])]
    .map(Number)
    .sort((a, b) => a - b);
  if (!gws.length) return null;
  const src = (gw) => s.gw_moves?.[gw]?.source || (gw < s.from ? 'history' : gw <= s.to ? 'committed' : 'plan');
  const rows = gws.map((gw) => ({
    gw,
    source: src(gw),
    in: s.gw_moves?.[gw]?.in || [],
    out: s.gw_moves?.[gw]?.out || [],
    captain: s.captains?.[gw],
    chip: s.chips?.[gw],
  }));
  const names = (xs, cls) =>
    xs.length
      ? h('span', { class: cls, title: xs.join(', ') }, xs.length > 4 ? `${xs.length} players` : xs.join(', '))
      : h('span.muted', null, '—');
  return table({
    columns: [
      { key: 'gw', label: 'GW', num: true },
      {
        key: 'source',
        label: 'Row',
        render: (r) => pill(r.source, r.source === 'committed' ? 'gain' : r.source === 'plan' ? 'info' : ''),
      },
      { key: 'in', label: 'In', sort: false, render: (r) => names(r.in, 'gain'), csv: (r) => r.in.join('; ') },
      { key: 'out', label: 'Out', sort: false, render: (r) => names(r.out, 'loss'), csv: (r) => r.out.join('; ') },
      { key: 'captain', label: 'Captain' },
      { key: 'chip', label: 'Chip', fmt: (v) => chipName(v) || '' },
    ],
    rows,
    sortKey: 'gw',
    sortDir: 'asc',
    dense: true,
    maxHeight: 360,
    csv: 'moves.csv',
    caption: 'Moves by gameweek',
    rowClass: (r) => r.source === 'committed' && 'rs-now',
  });
}

function resultBody(job, result) {
  if (!committedCells(result).cells.length) return [warningsBlock(result)]; // failed before the first round
  const s = job.summary || {};
  const c = cumulative(result);
  const multi = c.act.filter(([, y]) => y != null).length > 1;
  return [
    resultTiles(job, result),
    multi ? cumulativePointsChart(c, 'div.rs-chart', 220) : null,
    h('h3.rs-h', null, 'Moves, captain and chips by GW'),
    movesTable(s) || empty('No moves recorded.'),
    warningsBlock(result),
    h('details.rs-log', null, h('summary', null, 'Committed table'), cellsTable(result, { csv: `run_${job.id}.csv` })),
  ];
}

/** Label for a phone run re-run here, never the phone's own "phone · …": "phone · bake roll GW6 · 383130" → "Studio
 *  re-run · bake roll GW6 · 383130". */
export function rerunLabel(job) {
  const what = String(job?.label ?? '')
    .replace(/^phone\s*·\s*/, '')
    .trim();
  return what ? `Studio re-run · ${what}` : 'Studio re-run';
}

export function detailCard(job, result, { reopen, close }) {
  const active = api.isActive(job);
  const actions = [
    jobStatusPill(job.status),
    job.kind === 'solve' && job.status === 'done'
      ? h(
          'a.btn.sm.primary',
          { href: `#/planner?job=${enc(job.id)}` },
          icon('planner', { size: 15 }),
          'Open in Planner',
        )
      : null,
    job.kind === 'backtest'
      ? h('a.btn.sm', { href: `#/backtests?job=${enc(job.id)}` }, icon('backtests', { size: 15 }), 'Open in Backtests')
      : null,
    SOLVER_KINDS.has(job.kind) && !active
      ? h(
          'button.btn.sm',
          {
            type: 'button',
            title: 'Start the same command again',
            onClick: async (e) => {
              const btn = e.currentTarget;
              btn.disabled = true;
              try {
                // a run with values reruns from them (the server rebuilds the argv); a phone run reruns as the exact command
                // it ran (its argv, incl. the tap's own --no-buys-gw of a Roll, which no main.py flag in its values is), on
                // the same tap, labelled by rerunLabel
                const out = await api.createJob(
                  job.source === 'phone'
                    ? { kind: job.kind, argv: job.argv || [], label: rerunLabel(job) }
                    : { kind: job.kind, values: job.values, argv: job.argv || [], label: job.label },
                );
                reopen((out?.job ?? out).id);
              } catch (err) {
                toast(err.message, 'error');
                btn.disabled = false;
              }
            },
          },
          icon('play', { size: 14 }),
          'Run again',
        )
      : null,
    h(
      'button.btn.sm.danger',
      {
        type: 'button',
        onClick: async () => {
          if (await deleteJobFlow(job)) close();
        },
      },
      icon('trash', { size: 14 }),
      'Delete',
    ),
    h(
      'button.icon-btn',
      { type: 'button', title: 'Close', 'aria-label': 'Close details', onClick: close },
      icon('close'),
    ),
  ];
  const meta = [
    job.kind,
    `created ${fmt.date(job.created)} (${fmt.ago(job.created)})`,
    !active && fin(job.elapsed) && `took ${fmt.dur(job.elapsed)}`,
    job.exit_code != null && job.exit_code !== 0 && `exit ${job.exit_code}`,
  ];
  const body = [cmdBlock(job, { ran: !active })]; // jobRunner shows the command it runs
  if (active) {
    body.push(jobRunner({ job, title: job.label, onDone: () => reopen(job.id, { scroll: false }) }));
  } else {
    body.push(errorBlock(job, result));
    if (RESULT_KINDS.has(job.kind) && result) body.push(...resultBody(job, result));
    else if (RESULT_KINDS.has(job.kind) && job.status === 'done') body.push(empty('This run left no result file.'));
    if (job.html_url) {
      const url = api.jobHtmlUrl(job.id);
      body.push(
        h(
          'div.row',
          null,
          h('span.muted.small', null, summaryText(job)),
          h('span.spacer'),
          h(
            'a.btn.sm.ghost',
            { href: url, target: '_blank', rel: 'noopener' },
            icon('external', { size: 14 }),
            'Open in a new tab',
          ),
        ),
        h('iframe.report', { src: url, title: `${job.kind} page`, loading: 'lazy' }),
      );
    } else if (!RESULT_KINDS.has(job.kind) && job.summary?.last_line) {
      body.push(h('p.small', null, h('span.muted', null, 'Last line: '), h('code.mono', null, job.summary.last_line)));
    }
    body.push(
      logBlock(job, { open: job.status === 'error' && !result?.traceback && !committedCells(result).cells.length }),
    );
  }
  return card({
    title: job.label || job.id,
    sub: meta.filter(Boolean).join(' · '),
    actions,
    body,
    className: 'rs-detail',
    id: 'run-detail',
  });
}
