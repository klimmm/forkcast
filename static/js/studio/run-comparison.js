// Studio rendering for the per-gameweek comparison of two solver jobs.

import { enc } from '../api.js';
import { chipName, fin, fmt, h, icon } from '../ui.js';
import { card, statTile } from './kit.js';
import { movesText, summaryText } from './result-view.js';
import { table } from './tables.js';

/** --flag=value / --flag value / --switch → Map(flag → value). */
function argvMap(argv = []) {
  const m = new Map();
  for (let i = 0; i < argv.length; i++) {
    const a = String(argv[i]);
    if (!a.startsWith('--')) continue;
    const eq = a.indexOf('=');
    if (eq > 0) m.set(a.slice(0, eq), a.slice(eq + 1));
    else if (argv[i + 1] != null && !String(argv[i + 1]).startsWith('--')) m.set(a, String(argv[++i]));
    else m.set(a, 'on');
  }
  return m;
}

function settingsDiff(a, b) {
  const A = argvMap(a),
    B = argvMap(b);
  const rows = [...new Set([...A.keys(), ...B.keys()])].filter((k) => A.get(k) !== B.get(k));
  if (!rows.length) return h('p.small.muted', null, 'Same solver flags.');
  return h(
    'div.df-flags',
    null,
    h('span.small.muted', null, 'Flags that differ:'),
    rows.map((k) =>
      h(
        'code.df-flag',
        null,
        k,
        ' ',
        h('span.df-a', null, A.get(k) ?? 'default'),
        ' → ',
        h('span.df-b', null, B.get(k) ?? 'default'),
      ),
    ),
  );
}

function movesCell(x, other) {
  if (!x) return h('span.muted', null, '—');
  const same =
    other &&
    JSON.stringify([...x.in_ids].sort()) === JSON.stringify([...other.in_ids].sort()) &&
    JSON.stringify([...x.out_ids].sort()) === JSON.stringify([...other.out_ids].sort());
  if (!x.in.length && !x.out.length) return h('span', { class: same ? 'muted' : 'df-diff' }, 'hold');
  const list = (xs) => (xs.length > 4 ? `${xs.length} players` : xs.join(', '));
  return h(
    'div.df-moves',
    { class: { 'df-diff': !same }, title: `In: ${x.in.join(', ')}\nOut: ${x.out.join(', ')}` },
    x.in.length ? h('span.gain', null, `+ ${list(x.in)}`) : null,
    x.out.length ? h('span.loss', null, `− ${list(x.out)}`) : null,
  );
}

function pairCell(a, b, f = (v) => v) {
  const va = a == null ? null : f(a),
    vb = b == null ? null : f(b);
  return [va ?? '—', vb ?? '—'].map((v, i) => h('span', { class: va !== vb && (i ? 'df-b df-diff' : 'df-a') }, v));
}

export function diffCard(d, { swap, close }) {
  const T = d.totals || {};
  let onlyDiff = false;
  const sideHead = (tag, x) =>
    h(
      'div.df-side',
      null,
      h('span.df-tag', { class: tag }, tag.toUpperCase()),
      h(
        'div.stack.tight',
        null,
        h('a.strong', { href: `#/runs?job=${enc(x?.id)}` }, x?.label || x?.id || '—'),
        h('span.small.muted', null, [x?.kind, summaryText({ ...x, status: 'done' })].filter(Boolean).join(' · ')),
      ),
    );
  const delta = (b, a) => (fin(a) && fin(b) ? b - a : null);
  const dPred = delta(T.b_pred, T.a_pred),
    dAct = delta(T.b_act, T.a_act);
  const tone = (v) => (v == null || Math.abs(v) < 0.05 ? null : v > 0 ? 'gain' : 'loss');
  const rows = (d.gws || []).map((r) => ({ ...r, d_pred: r.d_pred ?? null, d_act: r.d_act ?? null }));
  const tbl = table({
    columns: [
      { key: 'gw', label: 'GW', num: true },
      {
        key: 'source',
        label: 'Row',
        sort: (r) => r.a?.source || r.b?.source,
        render: (r) => h('span.small.muted', null, r.a?.source || r.b?.source || ''),
        csv: (r) => r.a?.source || r.b?.source,
      },
      {
        key: 'moves_a',
        label: 'Moves A',
        sort: false,
        render: (r) => movesCell(r.a, r.b),
        csv: (r) => r.a && movesText(r.a),
      },
      {
        key: 'moves_b',
        label: 'Moves B',
        sort: false,
        render: (r) => movesCell(r.b, r.a),
        csv: (r) => r.b && movesText(r.b),
      },
      {
        key: 'captain',
        label: 'Captain A / B',
        sort: false,
        render: (r) => h('div.df-pair', null, pairCell(r.a?.captain, r.b?.captain)),
        csv: (r) => `${r.a?.captain ?? ''} / ${r.b?.captain ?? ''}`,
      },
      {
        key: 'chip',
        label: 'Chip A / B',
        sort: false,
        render: (r) =>
          h(
            'div.df-pair',
            null,
            pairCell(r.a && (r.a.chip || ''), r.b && (r.b.chip || ''), (c) => chipName(c) || 'none'),
          ),
        csv: (r) => `${r.a?.chip ?? ''} / ${r.b?.chip ?? ''}`,
      },
      {
        key: 'pred_a',
        label: 'Pred A',
        num: true,
        sort: (r) => r.a?.pred,
        render: (r) => fmt.pts(r.a?.pred),
        csv: (r) => r.a?.pred,
      },
      {
        key: 'pred_b',
        label: 'Pred B',
        num: true,
        sort: (r) => r.b?.pred,
        render: (r) => fmt.pts(r.b?.pred),
        csv: (r) => r.b?.pred,
      },
      {
        key: 'd_pred',
        label: 'Δ pred',
        num: true,
        title: 'B − A',
        render: (r) => h('span', { class: tone(r.d_pred) }, fmt.signed(r.d_pred, 2)),
      },
      {
        key: 'd_act',
        label: 'Δ act',
        num: true,
        title: 'B − A, played rounds only',
        render: (r) => h('span', { class: tone(r.d_act) }, fmt.signed(r.d_act, 0)),
      },
    ],
    rows,
    sortKey: 'gw',
    sortDir: 'asc',
    dense: true,
    stickyFirst: true,
    maxHeight: 520,
    csv: 'diff.csv',
    rowClass: (r) => (!r.a || !r.b ? 'df-one' : r.same === false ? 'df-row' : null),
    caption: 'Per-GW differences',
  });
  const only = h('input', {
    type: 'checkbox',
    onChange: () => {
      onlyDiff = only.checked;
      tbl.update(onlyDiff ? rows.filter((r) => r.same !== true) : rows);
    },
  });
  return card({
    title: 'Compare two solves',
    sub: "B minus A, per gameweek of each run's committed rounds and plan",
    className: 'rs-detail',
    id: 'run-detail',
    actions: [
      h('label.check', null, only, 'Differences only'),
      h('button.btn.sm', { type: 'button', onClick: swap }, icon('swap', { size: 14 }), 'Swap'),
      h(
        'button.icon-btn',
        { type: 'button', title: 'Close', 'aria-label': 'Close comparison', onClick: close },
        icon('close'),
      ),
    ],
    body: [
      h('div.grid-2.df-heads', null, sideHead('a', d.a), sideHead('b', d.b)),
      settingsDiff(d.a?.argv, d.b?.argv),
      h(
        'div.grid-4',
        null,
        statTile({ label: 'Pred A', value: fmt.pts(T.a_pred), sub: `${T.n_common ?? 0} common GWs` }),
        statTile({
          label: 'Pred B',
          value: fmt.pts(T.b_pred),
          sub: dPred == null ? null : `${fmt.signed(dPred, 2)} vs A`,
          tone: tone(dPred),
        }),
        statTile({
          label: 'Actual B − A',
          value: dAct == null ? fmt.dash : fmt.signed(dAct, 0),
          tone: tone(dAct),
          sub: dAct == null ? 'no played rounds in common' : `${fmt.int(T.a_act)} vs ${fmt.int(T.b_act)}`,
        }),
        statTile({
          label: 'GWs that differ',
          value: `${T.n_different ?? 0} / ${T.n_common ?? 0}`,
          sub: 'moves, captain or chip',
          tone: T.n_different ? 'warn' : null,
        }),
      ),
      tbl,
    ],
  });
}
