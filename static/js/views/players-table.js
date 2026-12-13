// Players table data, column definitions, sorting, and shared player actions.
import { fin, fmt, h, icon, norm, POS, statusInfo, toast } from '../ui.js';
import { applyMark, DEST, idsOf } from '../marks.js';
import { compareValues, heatCell } from '../studio/tables.js';
import { fixtureLabel, fixtureText, fixtureTitle } from './fixtures.js';

export const COMPARE_MAX = 4;
/** Compare ids: whole numbers > 0, each once (the store keeps the newest COMPARE_MAX). */
export const compareIds = (list) => [...new Set((list || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
export const FILTERS = {
  q: '',
  pos: 'all',
  club: '',
  status: 'any',
  maxPrice: null,
  ownMin: null,
  ownMax: null,
  buyable: false,
};
const DEFAULTS = {
  ...FILTERS,
  mode: 'proj',
  all: false,
  season: undefined,
  gw: undefined,
  pool: undefined,
  sortKey: 'xp_sum',
  sortDir: 'desc',
};
export const DEFAULT_SORT = { proj: 'xp_sum', season: 'season_pts' };
const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;
export const filtersOf = (state) => ({ ...DEFAULTS, ...(state.get('playersFilters') || {}) });
/** {season, gw, pool} the table shows; Compare reads it too. */
export function sourceOf(state) {
  const { season, gw, pool } = filtersOf(state);
  return { season, gw, pool };
}

/** Adds the derived fields both views show (mutates the fetched rows). */
export function prepRows(d) {
  const clubs = new Map((d.teams || []).map((t) => [t.id, t.name]));
  for (const r of d.players || []) {
    r.xp_per_m = fin(r.xp_sum) && r.price > 0 ? round(r.xp_sum / r.price, 3) : null;
    r.net_tx = fin(r.transfers_in_event) ? r.transfers_in_event - (r.transfers_out_event || 0) : null;
    r.pts90 = r.minutes >= 90 ? round((r.season_pts * 90) / r.minutes, 2) : null;
    r._q = norm(`${r.name} ${r.club} ${clubs.get(r.club_id) || ''}`);
  }
  return d;
}

export const span = (hz, gw) => (hz?.length > 1 ? `GW${hz[0]}–${hz[hz.length - 1]}` : fmt.gw(hz?.[0] ?? gw));
export function describeSource(d) {
  const pool = d.pool_dir && d.pool_dir !== d.pool ? `${d.pool} (${d.pool_dir.split(',').join(', ')})` : d.pool;
  const n = d.n_seeds;
  return `Season ${d.season} · ${span(d.horizon, d.gw)} · pool ${pool}${fin(n) ? ` · ${n} seed file${n === 1 ? '' : 's'}` : ''}`;
}

export const signedCompact = (v) => (fin(v) ? `${v > 0 ? '+' : ''}${fmt.compact(v)}` : fmt.dash);

/** FDR-coloured tags per fixture: two in a double, "blank" in a blank. */
export function fixtureTags(list) {
  if (!list?.length) return h('span.pv-fx.blank', { title: 'No fixture (blank gameweek)' }, 'blank');
  return h(
    'span.pv-fx',
    null,
    list.map((f) => heatCell(f.fdr, 'fdr', { text: fixtureLabel(f), title: fixtureTitle(f) })),
  );
}

/** Hover text: fixture, xP, spread across the pool's seeds. */
export function xpTitle(r, i, g, nSeeds) {
  const sd = r.xp_sd?.[i];
  return [
    `GW${g} ${fixtureText(r.fixtures?.[i])}`,
    `xP ${fmt.num(r.xp?.[i], 2)}`,
    fin(sd)
      ? `seed sd ${fmt.num(sd, 2)}, range ${fmt.num(r.xp_lo?.[i], 2)}–${fmt.num(r.xp_hi?.[i], 2)} over ${nSeeds} seed files`
      : 'no seed spread (fewer than 2 seed values)',
  ].join(' · ');
}

// WhoScored's predicted line-up, first fixture (ws_preview): code → [label, tone].
export const XI = {
  S: ['start', ''],
  DS: ['doubt · XI', 'warn'],
  D: ['doubtful', 'warn'],
  B: ['bench', 'warn'],
  O: ['out', 'loss'],
};
const XI_ORDER = { S: 0, DS: 1, D: 2, B: 3, O: 4 };
export const XI_TITLE = 'WhoScored predicted line-up for the first fixture of the GW';
export const xiText = (code) => XI[code]?.[0] ?? null;
const xiTag = (code) =>
  XI[code] ? h('span.pv-xi', { class: XI[code][1] }, XI[code][0]) : h('span.muted', null, fmt.dash);

/** Add to Compare (state.compare); refuses a fifth, says so if he is already in. */
export function addToCompare(state, p, navigate) {
  const ids = state.get('compare', []);
  const id = Number(p.id);
  const open = { label: 'Open Compare', onClick: () => navigate('compare') };
  if (ids.includes(id)) return toast(`${p.name} is already in Compare`, 'info', { action: open });
  if (ids.length >= COMPARE_MAX)
    return toast(`Compare holds ${COMPARE_MAX} players: remove one first`, 'warn', { action: open });
  state.set('compare', [...ids, id]);
  toast(`${p.name} added to Compare (${ids.length + 1}/${COMPARE_MAX})`, 'ok', { timeout: 2500, action: open });
}

/** Remove from Compare, or add (addToCompare). */
export function toggleCompare(state, p, navigate) {
  const ids = state.get('compare', []);
  if (ids.includes(Number(p.id)))
    return state.set(
      'compare',
      ids.filter((x) => x !== Number(p.id)),
    );
  addToCompare(state, p, navigate);
}

// ---------------------------------------------------------------- planner locks / bans
// planner.values is the single source of truth (planner.js); lock / ban edit its --must-have / --exclude (marks.js).

export function plannerMarks(state) {
  const values = state.get('planner')?.values || {};
  return { lock: new Set(idsOf(values[DEST.lock])), ban: new Set(idsOf(values[DEST.ban])) };
}

function setMark(state, id, kind, on) {
  state.set('planner', (prev) => ({ ...prev, values: applyMark(prev?.values || {}, kind, id, on) }));
}

// ---------------------------------------------------------------- table

/** ui.table's order over the whole list, so each page is its top slice. */
export function sortRows(rows, col, dir) {
  if (!col) return rows;
  const val = typeof col.sort === 'function' ? col.sort : (r) => r[col.key];
  const sign = dir === 'asc' ? 1 : -1;
  return rows
    .map((r) => [r, val(r)])
    .sort(([, a], [, b]) => compareValues(a, b, sign))
    .map(([r]) => r);
}

export function columns(mode, d, view) {
  const S = d.sources || {};
  const hz = d.horizon || [];
  const lead = [
    { key: 'name', label: 'Player', render: view.playerCell, csv: (r) => r.name },
    { key: 'pos', label: 'Pos', sort: (r) => POS.indexOf(r.pos), fmt: (v) => v ?? fmt.dash },
    { key: 'price', label: '£m', num: true, fmt: (v) => fmt.num(v, 1), title: S.market },
    {
      key: 'sel_pct',
      label: 'Own%',
      num: true,
      fmt: (v) => fmt.num(v, 1),
      title: 'Selected by (overall FPL ownership, %)',
    },
  ];
  const plan = {
    key: 'plan',
    label: 'Plan',
    sort: view.markRank,
    render: view.planCell,
    csv: false,
    title: 'Lock in (--must-have) or ban (--exclude) for the Planner',
  };
  if (mode === 'season') {
    return [
      ...lead,
      d.cohort_known && {
        key: 'top_own_pct',
        label: 'Top own%',
        num: true,
        fmt: (v) => fmt.num(v, 1),
        title: S.top_own_pct,
      },
      { key: 'season_pts', label: 'Pts', num: true, title: `FPL points before GW${d.gw}` },
      { key: 'minutes', label: 'Mins', num: true, fmt: (v) => fmt.int(v) },
      {
        key: 'pts90',
        label: 'Pts/90',
        num: true,
        fmt: (v) => fmt.num(v, 1),
        title: 'Points per 90 minutes (90+ minutes played)',
      },
      { key: 'form', label: 'Form', num: true, fmt: (v) => fmt.num(v, 1), title: S.form },
      {
        key: 'starts60',
        label: 'Starts',
        num: true,
        fmt: (v, r) => (fin(v) ? `${v}/${r.games4 ?? '?'}` : fmt.dash),
        title: S.form,
      },
      { key: 'net_tx', label: 'Net xfers', num: true, fmt: signedCompact, title: 'FPL transfers in minus out this GW' },
      {
        key: 'price_change_pct',
        label: 'Price Δ',
        num: true,
        title: S.market,
        render: (r) =>
          fin(r.price_change_pct)
            ? h(
                'span',
                { class: r.price_change_pct > 0 ? 'gain' : r.price_change_pct < 0 ? 'loss' : '' },
                `${fmt.signed(r.price_change_pct)}%`,
              )
            : fmt.dash,
      },
      d.poll_known && { key: 'cap_share', label: 'Cap%', num: true, fmt: (v) => fmt.num(v, 1), title: S.cap_share },
      plan,
    ].filter(Boolean);
  }
  return [
    ...lead,
    {
      key: 'ws_preview',
      label: 'XI',
      sort: (r) => XI_ORDER[r.ws_preview],
      render: (r) => xiTag(r.ws_preview),
      csv: (r) => xiText(r.ws_preview),
      title: XI_TITLE,
    },
    ...hz.map((g, i) => ({
      key: `gw${g}`,
      label: `GW${g}`,
      num: true,
      className: 'pv-gw',
      sort: (r) => r.xp?.[i],
      render: (r) =>
        h(
          'div.pv-xp',
          { title: xpTitle(r, i, g, d.n_seeds) },
          h('span.pv-xp-v', null, fmt.pts(r.xp?.[i])),
          fixtureTags(r.fixtures?.[i]),
        ),
      csv: (r) => r.xp?.[i],
      csvLabel: `GW${g} xP`,
      title: `Expected points in GW${g}; hover a value for its seed spread`,
    })),
    {
      key: 'xp_sum',
      label: 'Sum',
      num: true,
      className: 'pv-sum',
      fmt: (v) => fmt.pts(v),
      title: `xP summed over ${span(hz, d.gw)}`,
    },
    {
      key: 'xp_per_m',
      label: 'xP/£m',
      num: true,
      fmt: (v) => fmt.num(v, 2),
      title: `xP over ${span(hz, d.gw)} per £m of price`,
    },
    d.players?.some((r) => r.act != null) && {
      key: 'act',
      label: `Pts GW${d.gw}`,
      num: true,
      title: `Actual FPL points in GW${d.gw}`,
    },
    plan,
  ].filter(Boolean);
}

export function matches(r, f, q) {
  const tone = f.status === 'any' ? null : statusInfo(r.status, r.chance).tone;
  return (
    (f.pos === 'all' || r.pos === f.pos) &&
    (!f.club || String(r.club_id) === String(f.club)) &&
    (!tone || (f.status === 'flagged' ? tone !== 'ok' : tone === f.status)) &&
    (!fin(f.maxPrice) || (r.price ?? 0) <= f.maxPrice + 1e-9) &&
    (!fin(f.ownMin) || (r.sel_pct ?? 0) >= f.ownMin) &&
    (!fin(f.ownMax) || (r.sel_pct ?? 0) <= f.ownMax) &&
    (!f.buyable || r.buyable) &&
    (!q || r._q.includes(q))
  );
}

export function planCell(r, marks, state, navigate) {
  const btn = (kind, ic, on, label) =>
    h(
      `button.icon-btn.pv-${kind}`,
      {
        type: 'button',
        class: { on },
        'aria-pressed': String(on),
        title: `${label}${on ? ' (on: click to clear)' : ''}`,
        'aria-label': `${label}: ${r.name}`,
        onClick: () => {
          setMark(state, r.id, kind, !on);
          if (!on)
            toast(`${r.name} ${kind === 'lock' ? 'locked in' : 'banned'} for the Planner`, 'ok', {
              timeout: 2500,
              action: { label: 'Open Planner', onClick: () => navigate('planner') },
            });
        },
      },
      icon(ic, { size: 15 }),
    );
  return h(
    'div.pv-plan',
    null,
    btn('lock', 'lock', marks.lock.has(r.id), 'Lock in for the Planner (--must-have)'),
    btn('ban', 'ban', marks.ban.has(r.id), 'Ban for the Planner (--exclude)'),
  );
}
