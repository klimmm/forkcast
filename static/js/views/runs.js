// Runs: every job the Studio started, with filters, a detail panel (commands, live log, result, report page) and a
// per-GW diff of two solves (#/runs?diff=a,b). Result helpers exported below are shared with Backtests.

import * as api from '../api.js';
import { h, fmt, icon, toMs, norm, fill } from '../ui.js';
import { card, pill, empty, loading, errorCard } from '../studio/kit.js';
import { RESULT_KINDS, summaryText } from '../studio/result-view.js';
import { deleteJobFlow, detailCard } from '../studio/run-detail.js';
import { table } from '../studio/tables.js';
import { diffCard } from '../studio/run-comparison.js';
import { jobStatusPill } from '../studio/flags.js';

export const KINDS = ['solve', 'backtest', 'preview', 'rate', 'fetch', 'build', 'infer']; // api/jobs.py KINDS
export const KIND_TONE = { solve: 'gain', backtest: 'info', fetch: 'warn', build: 'warn', infer: 'warn' };
const STATUSES = [
  ['active', 'Queued or running'],
  ['done', 'Done'],
  ['error', 'Error'],
  ['cancelled', 'Cancelled'],
];
export {
  spanText,
  summaryText,
  committedCells,
  committedRows,
  cellsTable,
  parseRank,
  cumulative,
  rankChart,
  resultTiles,
  noteTone,
  warningsBlock,
  errorBlock,
} from '../studio/result-view.js';

export { cmdBlock, deleteJobFlow, logBlock, rerunLabel } from '../studio/run-detail.js';

// ---------------------------------------------------------------- view

const isComparable = (j) => RESULT_KINDS.has(j.kind) && j.status === 'done';

export default {
  route: 'runs',
  title: 'Runs',
  icon: 'runs',
  mount(el, ctx) {
    let jobs = [];
    let loaded = false;
    let listErr = null;
    let openId = null;
    let detailParams = {}; // the open detail in the URL: {job} or {diff}
    let alive = true;
    let seq = 0;
    // src: '' = the Studio's own runs (phone solves hidden), 'phone', or 'all'
    const filt = {
      kind: ctx.params.kind || '',
      status: ctx.params.status || '',
      q: ctx.params.q || '',
      src: ctx.params.src || '',
    };
    const picked = new Set();

    const syncParams = (detail = detailParams) => {
      detailParams = detail;
      const p = { kind: filt.kind, status: filt.status, q: filt.q, src: filt.src, ...detail };
      ctx.setParams(Object.fromEntries(Object.entries(p).filter(([, v]) => v)));
    };

    // -- filters
    const kindSel = h('select.select', {
      'aria-label': 'Kind',
      onChange: () => {
        filt.kind = kindSel.value;
        syncParams();
        paint();
      },
    });
    const statusSel = h(
      'select.select',
      {
        'aria-label': 'Status',
        onChange: () => {
          filt.status = statusSel.value;
          syncParams();
          paint();
        },
      },
      h('option', { value: '' }, 'Any status'),
      STATUSES.map(([v, l]) => h('option', { value: v }, l)),
    );
    statusSel.value = filt.status;
    const srcSel = h(
      'select.select',
      {
        'aria-label': 'Source',
        onChange: () => {
          filt.src = srcSel.value;
          syncParams();
          paint();
        },
      },
      [
        ['', 'Studio runs'],
        ['phone', 'Phone runs'],
        ['all', 'All sources'],
      ].map(([v, l]) => h('option', { value: v }, l)),
    );
    srcSel.value = filt.src;
    let qT = 0;
    const search = h('input.input', {
      type: 'search',
      placeholder: 'Search label, flags, id',
      value: filt.q,
      'aria-label': 'Search runs',
    });
    search.addEventListener('input', () => {
      clearTimeout(qT);
      qT = window.setTimeout(() => {
        filt.q = search.value.trim();
        syncParams();
        paint();
      }, 150);
    });
    const refreshBtn = h(
      'button.btn.sm.ghost',
      { type: 'button', onClick: api.jobsChanged },
      icon('reset', { size: 14 }),
      'Refresh',
    );

    // -- compare bar
    const cmpText = h('span.small');
    const cmpBtn = h(
      'button.btn.sm.primary',
      {
        type: 'button',
        disabled: true,
        onClick: () => {
          const [a, b] = orderPicked();
          openDiff(a, b);
        },
      },
      icon('compare', { size: 14 }),
      'Compare',
    );
    const cmpClear = h(
      'button.btn.sm.ghost',
      {
        type: 'button',
        onClick: () => {
          picked.clear();
          paint();
        },
      },
      'Clear',
    );
    const cmpBar = h('div.rs-cmpbar', null, icon('compare', { size: 16 }), cmpText, h('span.spacer'), cmpClear, cmpBtn);

    const pickBox = (j) => {
      if (!isComparable(j)) return null;
      const box = h('input', {
        type: 'checkbox',
        checked: picked.has(j.id),
        'aria-label': `Select ${j.label || j.id} to compare`,
        onChange: () => {
          if (box.checked) {
            picked.add(j.id);
            if (picked.size > 2) picked.delete(picked.values().next().value); // keep the latest two
          } else picked.delete(j.id);
          paint();
        },
      });
      return box;
    };

    const tbl = table({
      columns: [
        { key: '_pick', label: '', sort: false, csv: false, width: 34, render: pickBox },
        {
          key: 'created',
          label: 'Created',
          fmt: (v) => h('span.nowrap', { title: fmt.ago(v) }, fmt.date(v)),
          csv: (j) => new Date(toMs(j.created)).toISOString(),
        },
        { key: 'kind', label: 'Kind', render: (j) => pill(j.kind, KIND_TONE[j.kind] || '') },
        { key: 'label', label: 'Label', render: (j) => h('span.rs-label', { title: j.label }, j.label || j.id) },
        { key: 'status', label: 'Status', render: (j) => jobStatusPill(j.status) },
        { key: 'elapsed', label: 'Elapsed', num: true, fmt: (v) => fmt.dur(v) },
        {
          key: '_summary',
          label: 'Summary',
          sort: false,
          render: (j) =>
            h('span.rs-sum', { class: { loss: j.status === 'error' }, title: summaryText(j) }, summaryText(j)),
          csv: summaryText,
        },
        {
          key: '_del',
          label: '',
          sort: false,
          csv: false,
          width: 40,
          render: (j) =>
            h(
              'button.icon-btn',
              {
                type: 'button',
                title: 'Delete',
                'aria-label': `Delete ${j.label || j.id}`,
                onClick: () =>
                  deleteJobFlow(j).then((ok) => {
                    if (ok && j.id === openId) closeDetail();
                  }),
              },
              icon('trash', { size: 15 }),
            ),
        },
      ],
      rows: [],
      sortKey: 'created',
      sortDir: 'desc',
      maxHeight: 460,
      csv: 'runs.csv',
      caption: 'Runs',
      empty: 'No runs match these filters.',
      onRow: (j) => openJob(j.id),
      rowClass: (j) => j.id === openId && 'is-selected',
    });
    const listBox = h('div.stack.tight', null, loading('Loading runs…'));
    const listCard = card({
      title: 'All runs',
      sub: 'Newest first. Click a run for its command, log and result; tick two solve results to compare them.',
      actions: refreshBtn,
      body: [
        h(
          'div.rs-filters',
          null,
          kindSel,
          statusSel,
          srcSel,
          h('div.search-box', null, icon('search', { size: 16 }), search),
        ),
        cmpBar,
        listBox,
      ],
    });
    const detail = h('div.rs-detail-host');
    el.append(listCard, detail);

    function orderPicked() {
      const byId = new Map(jobs.map((j) => [j.id, j]));
      return [...picked].sort((a, b) => (toMs(byId.get(a)?.created) || 0) - (toMs(byId.get(b)?.created) || 0));
    }

    const matches = (j) => {
      if (filt.src !== 'all' && api.isPhone(j) !== (filt.src === 'phone')) return false;
      if (filt.kind && j.kind !== filt.kind) return false;
      if (filt.status && (filt.status === 'active' ? !api.isActive(j) : j.status !== filt.status)) return false;
      if (!filt.q) return true;
      const hay = norm([j.label, j.id, j.kind, ...(j.argv || []), summaryText(j)].join(' '));
      return norm(filt.q)
        .split(/\s+/)
        .every((t) => hay.includes(t));
    };

    function paint() {
      const counts = Object.fromEntries(KINDS.map((k) => [k, jobs.filter((j) => j.kind === k).length]));
      const kinds = [...new Set([...KINDS, ...jobs.map((j) => j.kind)])];
      fill(
        kindSel,
        h('option', { value: '' }, `All kinds (${jobs.length})`),
        kinds.map((k) => h('option', { value: k }, `${k} (${counts[k] ?? jobs.filter((j) => j.kind === k).length})`)),
      );
      kindSel.value = filt.kind;
      for (const id of [...picked]) if (loaded && !jobs.some((j) => j.id === id && isComparable(j))) picked.delete(id);
      cmpText.textContent =
        picked.size === 2
          ? 'Two runs selected'
          : picked.size === 1
            ? 'Pick one more solve or backtest result'
            : 'Tick two solve or backtest results to compare them per gameweek';
      cmpBtn.disabled = picked.size !== 2;
      cmpClear.hidden = !picked.size;
      if (listErr && !loaded)
        return listBox.replaceChildren(
          errorCard(listErr, { title: 'Runs could not be listed', retry: api.jobsChanged }),
        );
      if (!loaded) return;
      const rows = jobs.filter(matches);
      tbl.update(rows);
      fill(
        listBox,
        listErr ? h('div.callout.warn', null, icon('warn'), `Not refreshed: ${listErr.message}`) : null,
        jobs.length
          ? tbl
          : empty(
              'No runs yet. Solves, backtests, previews and data jobs appear here.',
              h('a.btn.primary', { href: '#/planner' }, 'Open the Planner'),
            ),
      );
      const active = jobs.filter(api.isActive).length;
      ctx.setTitle(`${jobs.length} run${jobs.length === 1 ? '' : 's'}${active ? ` · ${active} active` : ''}`);
    }

    function closeDetail() {
      seq++;
      openId = null;
      detail.replaceChildren();
      syncParams({});
      paint();
    }

    function show(node, scroll = true) {
      detail.replaceChildren(node);
      if (scroll) requestAnimationFrame(() => detail.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }

    async function openJob(id, { scroll = true } = {}) {
      const my = ++seq;
      openId = id;
      syncParams({ job: id });
      paint();
      detail.replaceChildren(card({ body: loading('Loading run…'), className: 'rs-detail' }));
      try {
        const info = await api.getJob(id);
        if (my !== seq || !alive) return;
        const job = info?.job ?? info;
        show(detailCard(job, info?.result ?? null, { reopen: openJob, close: closeDetail }), scroll);
      } catch (e) {
        if (my !== seq || !alive) return;
        show(
          errorCard(e, {
            title: e.status === 404 ? 'This run no longer exists' : 'This run could not be loaded',
            retry: e.status === 404 ? null : () => openJob(id),
          }),
        );
      }
    }

    async function openDiff(a, b) {
      const my = ++seq;
      openId = null;
      picked.clear();
      picked.add(a);
      if (b) picked.add(b);
      syncParams({ diff: [a, b].filter(Boolean).join(',') });
      paint();
      if (!b) {
        detail.replaceChildren(
          h(
            'div.callout.info',
            null,
            icon('info'),
            'Tick a second solve or backtest result above to compare it with the selected one.',
          ),
        );
        return;
      }
      detail.replaceChildren(card({ body: loading('Comparing…'), className: 'rs-detail' }));
      try {
        const d = await api.diffJobs(a, b);
        if (my !== seq || !alive) return;
        show(diffCard(d, { swap: () => openDiff(b, a), close: closeDetail }));
      } catch (e) {
        if (my !== seq || !alive) return;
        show(errorCard(e, { title: 'These runs could not be compared', retry: () => openDiff(a, b) }));
      }
    }

    // The header polls the job list while jobs run and on changes (api.watchJobs).
    const unwatch = api.watchJobs(
      (list) => {
        jobs = list;
        loaded = true;
        listErr = null;
        paint();
      },
      (e) => {
        listErr = e;
        paint();
      },
    );
    const [da, db] = (ctx.params.diff || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (da) openDiff(da, db);
    else if (ctx.params.job) openJob(ctx.params.job);

    return () => {
      alive = false;
      clearTimeout(qT);
      unwatch();
    };
  },
};
