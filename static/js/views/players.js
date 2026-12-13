// Players: projected points per GW (fixtures under each value, seed spread on hover) or season stats. Filters persist
// in state.playersFilters; sorting runs over the whole filtered list, paged. "+" adds to Compare; lock / ban write the
// planner's --must-have / --exclude. Exports helpers Compare shares.

import * as api from '../api.js';
import { h, append, statusDot, statusInfo, icon, norm, fin, POS, uid } from '../ui.js';
import { card, segmented, field, loading, errorCard, download, gwInput, readNum } from '../studio/kit.js';
import { table } from '../studio/tables.js';
import { flagControl } from '../studio/flags.js';
import { fixtureText } from './fixtures.js';
import {
  columns,
  COMPARE_MAX,
  DEFAULT_SORT,
  describeSource,
  FILTERS,
  filtersOf,
  matches,
  planCell,
  plannerMarks,
  prepRows,
  sortRows,
  span,
  toggleCompare,
} from './players-table.js';

export {
  COMPARE_MAX,
  XI,
  XI_TITLE,
  addToCompare,
  compareIds,
  describeSource,
  filtersOf,
  fixtureTags,
  plannerMarks,
  prepRows,
  signedCompact,
  sourceOf,
  toggleCompare,
  xiText,
  xpTitle,
} from './players-table.js';

const PAGE = 100;
const STATUS = [
  ['any', 'Any status'],
  ['ok', 'Available'],
  ['flagged', 'Flagged'],
  ['warn', 'Doubtful'],
  ['bad', 'Out'],
];
+'replaced by their expectations from the match xG / xA / xGC (solver player_data.expected_points)';

const debounce = (fn, ms = 150) => {
  let t = 0;
  return (...a) => {
    clearTimeout(t);
    t = window.setTimeout(() => fn(...a), ms);
  };
};

// ---------------------------------------------------------------- view

export default {
  route: 'players',
  title: 'Players',
  icon: 'players',
  mount(el, ctx) {
    const { state, navigate, setTitle } = ctx;
    let f = filtersOf(state);
    let d = null;
    let cols = [];
    let tbl = null;
    let rows = []; // filtered, in the global sort order
    let limit = PAGE;
    let seq = 0;
    let marks = plannerMarks(state);
    let cmp = state.get('compare', []);
    const save = (patch) => {
      f = { ...f, ...patch };
      state.set('playersFilters', f);
    };

    const view = {
      playerCell(r) {
        const on = cmp.includes(r.id);
        const st = statusInfo(r.status, r.chance);
        return h(
          'div.pv-player',
          null,
          h(
            'button.icon-btn.pv-add',
            {
              type: 'button',
              class: { on },
              'aria-pressed': String(on),
              title: on ? 'Remove from Compare' : 'Add to Compare',
              'aria-label': `${on ? 'Remove' : 'Add'} ${r.name} ${on ? 'from' : 'to'} Compare`,
              onClick: () => toggleCompare(state, r, navigate),
            },
            icon(on ? 'check' : 'plus', { size: 15 }),
          ),
          h(
            'div.pv-who',
            null,
            h(
              'div.pv-name',
              null,
              h('span.truncate', null, r.name),
              statusDot(r.status, { chance: r.chance, news: r.news }),
            ),
            h(
              'div.pv-meta',
              null,
              r.club,
              st.tone !== 'ok'
                ? h('span', { class: st.tone === 'bad' ? 'loss' : 'warn', title: r.news || null }, ` · ${st.label}`)
                : null,
            ),
          ),
        );
      },
      planCell: (r) => planCell(r, marks, state, navigate),
      markRank: (r) => (marks.lock.has(r.id) ? 2 : marks.ban.has(r.id) ? 1 : null),
    };
    const rowClass = (r) => [marks.lock.has(r.id) && 'pv-locked', marks.ban.has(r.id) && 'pv-banned'];

    // -------- filters
    const search = h('input.input', {
      type: 'search',
      placeholder: 'Search player or club',
      value: f.q,
      'aria-label': 'Search players',
    });
    search.addEventListener(
      'input',
      debounce(() => {
        save({ q: search.value });
        apply();
      }, 120),
    );
    const posSeg = segmented({
      label: 'Position',
      value: f.pos,
      onChange: (v) => {
        save({ pos: v });
        apply();
      },
      items: [{ key: 'all', label: 'All' }, ...POS.map((p) => ({ key: p, label: p }))],
    });
    const clubSel = h(
      'select.select',
      {
        onChange: () => {
          save({ club: clubSel.value });
          apply();
        },
      },
      h('option', { value: '' }, 'All clubs'),
    );
    const statusSel = h(
      'select.select',
      {
        onChange: () => {
          save({ status: statusSel.value });
          apply();
        },
      },
      STATUS.map(([k, label]) => h('option', { value: k }, label)),
    );
    statusSel.value = f.status;
    const numIn = (key, attrs) => {
      const inp = h('input.input.num.pv-num', {
        type: 'number',
        inputmode: 'decimal',
        step: 0.1,
        min: 0,
        placeholder: 'any',
        value: f[key] ?? '',
        ...attrs,
      });
      inp.addEventListener(
        'input',
        debounce(() => {
          const { bad, n } = readNum(inp);
          if (bad) return; // half-typed ('1e', '-'): keep the last filter
          save({ [key]: fin(n) ? n : null });
          apply();
        }),
      );
      return inp;
    };
    const check = (key, label, onChange) => {
      const box = h('input', {
        type: 'checkbox',
        checked: Boolean(f[key]),
        onChange: () => {
          save({ [key]: box.checked });
          onChange();
        },
      });
      return h('label.check', null, box, label);
    };
    const buyable = check('buyable', 'Buyable only', () => apply());
    const all = check('all', 'Include players with no forecast', () => load());
    all.title = 'By default only players the pool forecasts are listed';
    const resetBtn = h(
      'button.btn.sm.ghost',
      {
        type: 'button',
        title: 'Clear the filters (keeps the view, source and sort)',
        onClick: () => {
          save(FILTERS);
          navigate('players');
        },
      },
      icon('reset', { size: 14 }),
      'Reset filters',
    );

    // -------- source (season / anchor GW / pool): the planner's own flag widgets
    const srcSummary = h('span.truncate', null, 'Data source');
    const srcBody = h('div.pv-src-grid', null, loading('Loading settings…'));
    const srcBox = h('details.pv-src', null, h('summary', null, icon('data', { size: 15 }), srcSummary), srcBody);
    const gwId = uid('pv-gw');
    const gwIn = gwInput({
      id: gwId,
      get: () => f.gw,
      onChange: (gw) => {
        save({ gw });
        load();
      },
    });
    api
      .getFlags()
      .then((cat) => {
        const flag = (dest) => cat?.flags?.find((x) => x.dest === dest);
        const season = flag('season');
        const dir = flag('dir');
        srcBody.replaceChildren();
        append(
          srcBody,
          season
            ? flagControl(season, f.season, (v) => {
                save({ season: v, gw: undefined });
                gwIn.value = '';
                load();
              })
            : null,
          h(
            'div.flag',
            null,
            h('div.flag-head', null, h('label.flag-label', { htmlFor: gwId }, 'First gameweek shown')),
            gwIn,
            h('span.field-hint', null, 'The forecast anchor: xP columns start here. Blank = the next deadline.'),
          ),
          dir
            ? flagControl(dir, f.pool, (v) => {
                save({ pool: v });
                load();
              })
            : null,
        );
      })
      .catch((e) => srcBody.replaceChildren(h('p.muted.small', null, `Source settings unavailable: ${e.message}`)));

    // -------- layout
    const modeSeg = segmented({
      label: 'Columns',
      value: f.mode,
      onChange: (v) => {
        save({ mode: v });
        if (d) build();
      },
      items: [
        { key: 'proj', label: 'Projections' },
        { key: 'season', label: 'Season stats' },
      ],
    });
    const csvBtn = h(
      'button.btn.sm.ghost',
      { type: 'button', onClick: exportCsv, disabled: true },
      icon('download', { size: 15 }),
      'Download CSV',
    );
    const subEl = h('span', null, 'Loading…');
    const count = h('span.pv-count');
    const tray = h('div.pv-tray', { hidden: true });
    const host = h('div.pv-host');
    const pager = h('div.pv-pager');
    el.append(
      card({
        title: 'Players',
        sub: subEl,
        className: 'pv-card',
        actions: [modeSeg, csvBtn],
        body: [
          h(
            'div.pv-filters',
            null,
            h('div.pv-frow', null, h('div.search-box', null, icon('search', { size: 16 }), search), posSeg),
            h(
              'div.pv-frow',
              null,
              field('Club', clubSel),
              field('Status', statusSel),
              field('Max price £m', numIn('maxPrice', { min: 3.5, max: 20 })),
              field('Own % at least', numIn('ownMin', { max: 100 })),
              field('Own % at most', numIn('ownMax', { max: 100 })),
              h('div.pv-checks', null, buyable, all),
              resetBtn,
            ),
            srcBox,
          ),
          h('div.pv-tools', null, count, h('span.spacer'), tray),
          host,
          pager,
        ],
      }),
    );

    function fillClubs() {
      clubSel.replaceChildren(
        h('option', { value: '' }, 'All clubs'),
        ...(d.teams || []).map((t) => h('option', { value: String(t.id) }, `${t.short} · ${t.name}`)),
      );
      const known = d.teams?.some((t) => String(t.id) === String(f.club));
      clubSel.value = known ? String(f.club) : '';
    }

    function paintTray() {
      const name = (id) => d?.players?.find((p) => p.id === id)?.name ?? `#${id}`;
      tray.hidden = !cmp.length;
      tray.replaceChildren(
        h('span.muted.small', null, `Compare ${cmp.length}/${COMPARE_MAX}`),
        ...cmp.map((id) =>
          h(
            'span.chip',
            null,
            name(id),
            h(
              'button.chip-x',
              {
                type: 'button',
                'aria-label': `Remove ${name(id)} from Compare`,
                onClick: () => state.set('compare', (prev) => (prev || []).filter((x) => x !== id)),
              },
              icon('close', { size: 12 }),
            ),
          ),
        ),
        h('a.btn.sm.primary', { href: '#/compare' }, 'Compare', icon('arrow', { size: 14 })),
      );
    }

    async function load() {
      const my = ++seq;
      d = null;
      tbl = null;
      csvBtn.disabled = true;
      host.replaceChildren(loading('Loading players…'));
      pager.replaceChildren();
      count.textContent = '';
      try {
        const res = prepRows(await api.getPlayers({ season: f.season, gw: f.gw, pool: f.pool, all: f.all }));
        if (my !== seq) return;
        d = res;
        subEl.textContent = describeSource(d);
        srcSummary.textContent = `Source: ${describeSource(d)}`;
        gwIn.placeholder = String(d.gw);
        buyable.title = d.sources?.buyable || '';
        fillClubs();
        paintTray();
        build();
      } catch (e) {
        if (my !== seq) return;
        subEl.textContent = 'Not loaded';
        host.replaceChildren(errorCard(e, { title: 'Players could not be loaded', retry: load }));
        srcBox.open = true; // a bad season / GW / pool is the usual cause
      }
    }

    function build() {
      cols = columns(f.mode, d, view);
      if (!cols.some((c) => c.key === f.sortKey)) save({ sortKey: DEFAULT_SORT[f.mode], sortDir: 'desc' });
      tbl = table({
        columns: cols,
        rows: [],
        sortKey: f.sortKey,
        sortDir: f.sortDir,
        csv: false,
        stickyFirst: true,
        dense: true,
        maxHeight: 'min(74vh, 980px)',
        empty: 'No players match these filters.',
        rowClass,
        caption: 'Players',
      });
      tbl.classList.add('pv-table');
      // ui.table sorts only the page it holds: take its new sort, re-page the whole list.
      tbl.addEventListener('click', (e) => {
        if (!e.target.closest('.th-btn')) return;
        const th = tbl.querySelector('thead th[aria-sort]');
        const c = th && cols[th.cellIndex];
        if (!c) return;
        save({ sortKey: c.key, sortDir: th.getAttribute('aria-sort') === 'ascending' ? 'asc' : 'desc' });
        apply(false);
      });
      host.replaceChildren(tbl);
      csvBtn.disabled = false;
      apply();
    }

    function apply(newPage = true) {
      if (!tbl) return;
      const q = norm(f.q.trim());
      rows = sortRows(
        d.players.filter((r) => matches(r, f, q)),
        cols.find((c) => c.key === f.sortKey),
        f.sortDir,
      );
      if (newPage) limit = PAGE;
      paint();
    }

    function paint() {
      if (!tbl) return;
      const n = rows.length;
      const total = d.players.length;
      const shown = Math.min(limit, n);
      tbl.update(rows.slice(0, shown));
      count.textContent = `${n === total ? `${n}` : `${n} of ${total}`} players`;
      pager.replaceChildren(
        ...(shown < n
          ? [
              h('span.muted.small', null, `Showing ${shown} of ${n}`),
              h(
                'button.btn.sm',
                {
                  type: 'button',
                  onClick: () => {
                    limit += PAGE;
                    paint();
                  },
                },
                `Show ${Math.min(PAGE, n - shown)} more`,
              ),
              h(
                'button.btn.sm.ghost',
                {
                  type: 'button',
                  onClick: () => {
                    limit = n;
                    paint();
                  },
                },
                `Show all ${n}`,
              ),
            ]
          : []),
      );
      setTitle(`${span(d.horizon, d.gw)} · ${n} player${n === 1 ? '' : 's'}`);
    }

    function exportCsv() {
      if (!d || !tbl) return;
      const hz = f.mode === 'proj' ? d.horizon || [] : [];
      const csvCols = [
        { key: 'id', label: 'ws_id' },
        { key: 'fpl_id', label: 'fpl_id' },
        { key: 'club', label: 'Club' },
        ...cols,
        ...hz.map((g, i) => ({ key: `fx${g}`, label: `GW${g} fixture`, csv: (r) => fixtureText(r.fixtures?.[i]) })),
        // detached table only for CSV: drop cell renderers to stay cheap
      ].map(({ render, fmt: _fmt, ...c }) => c);
      const name = `players_${d.season}_gw${d.gw}${f.mode === 'season' ? '_season' : ''}.csv`;
      download(name, table({ columns: csvCols, rows, csv: false }).toCSV());
    }

    const unsubs = [
      state.subscribe('compare', (next) => {
        cmp = next || [];
        paintTray();
        paint();
      }),
      state.subscribe('planner', () => {
        marks = plannerMarks(state);
        paint();
      }),
    ];
    load();
    return () =>
      unsubs.forEach((u) => {
        u();
      });
  },
};
