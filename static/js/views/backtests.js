// Backtests: replay a season round by round as a 'backtest' job (tap/solve_tap.py): totals, cumulative pred vs actual,
// rank by GW, committed table. Past backtests overlay on one chart; canonical benchmark tables come from
// ml/solver/sweeps/canonical_results.md (api/jobs.py).

import * as api from '../api.js';
import { h, toast, fmt, icon, toMs, fill } from '../ui.js';
import { card, segmented, empty, loading, errorCallout } from '../studio/kit.js';
import { createBacktestForm } from '../studio/backtest-form.js';
import { playedChips, progressView, resultView } from '../studio/backtest-result.js';
import { table, lineChart } from '../studio/tables.js';
import { jobRunner, jobStatusPill } from '../studio/flags.js';
import { cumulative, parseRank, rankChart, spanText } from '../studio/result-view.js';

const METRICS = [
  { key: 'act', label: 'Actual' },
  { key: 'pred', label: 'Predicted' },
  { key: 'rank', label: 'Rank' },
];
const MAX_OVERLAY = 8; // chart palette --s1…--s8

export default {
  route: 'backtests',
  title: 'Backtests',
  icon: 'backtests',
  mount(el, ctx) {
    let alive = true;
    let shownId = null;
    let resSeq = 0;
    let past = null; // GET /api/backtests
    let pastTimer = 0,
      ovSeq = 0;
    let metric = 'act';
    const ticked = new Set(
      (ctx.params.cmp || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    );
    const resultCache = new Map();

    const { formCard, initForm, loadIntoForm, dispose: disposeForm } = createBacktestForm(ctx, { showJob, loadPast });
    const resCard = card({
      title: 'Result',
      body: empty('Run a backtest, or pick one under Past backtests.'),
      className: 'bt-result',
    });
    const overlayBox = h('div.bt-overlay');
    const pastBox = h('div', null, loading('Loading backtests…'));
    const metricSeg = segmented({
      items: METRICS,
      value: metric,
      label: 'Overlay metric',
      onChange: (k) => {
        metric = String(k);
        paintOverlay();
      },
    });
    const pastCard = card({
      title: 'Past backtests',
      sub: `Click a run to open it; tick up to ${MAX_OVERLAY} to overlay their cumulative points`,
      actions: h(
        'button.btn.sm.ghost',
        { type: 'button', onClick: () => loadPast() },
        icon('reset', { size: 14 }),
        'Refresh',
      ),
      body: [
        pastBox,
        h('div.row.bt-overlay-head', null, h('h3.rs-h', null, 'Overlay'), h('span.spacer'), metricSeg),
        overlayBox,
      ],
    });
    const canonCard = card({
      title: 'Canonical results',
      sub: "Benchmark tables recorded in the solver's sweeps notes",
      body: loading(),
    });
    el.append(h('div.split.bt-top', null, formCard, resCard), pastCard, canonCard);

    // ------------------------------------------------------------ one backtest

    async function showJob(jobOrId, { scroll = true } = {}) {
      const id = typeof jobOrId === 'object' ? jobOrId.id : jobOrId;
      const my = ++resSeq;
      shownId = id;
      ctx.setParams({ ...ctx.params, job: id });
      paintPast();
      resCard.setBody(loading('Loading backtest…'));
      if (scroll && matchMedia('(max-width: 1100px)').matches)
        resCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
      let info;
      try {
        info =
          typeof jobOrId === 'object' && api.isActive(jobOrId) ? { job: jobOrId, result: null } : await api.getJob(id);
      } catch (e) {
        if (my === resSeq && alive)
          resCard.setBody(errorCallout(e, { retry: e.status === 404 ? null : () => showJob(id) }));
        return;
      }
      if (my !== resSeq || !alive) return;
      const job = info?.job ?? info;
      const result = info?.result ?? null;
      if (api.isActive(job)) {
        const prog = progressView();
        resCard.setBody(
          prog,
          jobRunner({
            job,
            title: job.label,
            onUpdate: (t) => prog.update(t.log),
            onDone: () => {
              resultCache.delete(id);
              loadPast();
              if (my === resSeq && alive) showJob(id, { scroll: false });
            },
          }),
        );
        return;
      }
      if (result) resultCache.set(id, Promise.resolve(result));
      resCard.setBody(resultView(job, result, loadIntoForm));
    }

    // ------------------------------------------------------------ past backtests & overlay

    const loadResult = (id) => {
      if (!resultCache.has(id)) {
        resultCache.set(
          id,
          api
            .getJob(id)
            .then((d) => d?.result ?? null)
            .catch((e) => {
              resultCache.delete(id);
              throw e;
            }),
        );
      }
      return resultCache.get(id);
    };

    function tickBox(r) {
      if (r.status !== 'done') return null;
      const box = h('input', {
        type: 'checkbox',
        checked: ticked.has(r.id),
        'aria-label': `Overlay ${r.label || r.id}`,
        onChange: () => {
          if (box.checked) {
            ticked.add(r.id);
            if (ticked.size > MAX_OVERLAY) {
              ticked.delete(ticked.values().next().value);
              toast(`Up to ${MAX_OVERLAY} runs overlay at once: the first ticked was dropped.`, 'info');
              paintPast();
            }
          } else ticked.delete(r.id);
          paintOverlay();
        },
      });
      return box;
    }

    const S = (r) => r.summary || {};
    const pastTbl = table({
      columns: [
        { key: '_tick', label: '', sort: false, csv: false, width: 34, render: tickBox },
        {
          key: 'created',
          label: 'Created',
          fmt: (v) => h('span.nowrap', { title: fmt.ago(v) }, fmt.date(v)),
          csv: (r) => new Date(toMs(r.created)).toISOString(),
        },
        { key: 'label', label: 'Label', render: (r) => h('span.rs-label', { title: r.label }, r.label || r.id) },
        {
          key: 'season',
          label: 'Season',
          sort: (r) => S(r).season,
          render: (r) => S(r).season ?? fmt.dash,
          csv: (r) => S(r).season,
        },
        {
          key: 'gws',
          label: 'GWs',
          sort: (r) => S(r).from,
          render: (r) => spanText(S(r)) || fmt.dash,
          csv: (r) => spanText(S(r)),
        },
        { key: 'status', label: 'Status', render: (r) => jobStatusPill(r.status) },
        {
          key: 'pred',
          label: 'Pred',
          num: true,
          sort: (r) => S(r).total_pred,
          render: (r) => fmt.pts(S(r).total_pred),
          csv: (r) => S(r).total_pred,
        },
        {
          key: 'act',
          label: 'Actual',
          num: true,
          sort: (r) => S(r).total_act,
          render: (r) => fmt.int(S(r).total_act),
          csv: (r) => S(r).total_act,
        },
        {
          key: 'rank',
          label: 'Rank',
          num: true,
          sort: (r) => parseRank(S(r).rank),
          render: (r) => S(r).rank || fmt.dash,
          csv: (r) => S(r).rank,
        },
        {
          key: 'hits',
          label: 'Hits',
          num: true,
          sort: (r) => S(r).hits,
          render: (r) => fmt.int(S(r).hits),
          csv: (r) => S(r).hits,
        },
        {
          key: 'chips',
          label: 'Chips',
          sort: false,
          render: (r) => h('span.small', null, playedChips(S(r).chips) || fmt.dash),
          csv: (r) => playedChips(S(r).chips),
        },
        { key: 'elapsed', label: 'Took', num: true, fmt: (v) => fmt.dur(v) },
      ],
      rows: [],
      sortKey: 'created',
      sortDir: 'desc',
      maxHeight: 380,
      csv: 'backtests.csv',
      caption: 'Past backtests',
      empty: 'No backtests yet.',
      onRow: (r) => showJob(r.id),
      rowClass: (r) => r.id === shownId && 'is-selected',
    });

    /** → true when ticked runs were dropped (deleted or not done). */
    function paintPast() {
      if (!past) return false;
      const runs = past.runs || [];
      const n = ticked.size;
      for (const id of [...ticked]) if (!runs.some((r) => r.id === id && r.status === 'done')) ticked.delete(id);
      pastTbl.update(runs);
      if (!pastTbl.isConnected) pastBox.replaceChildren(pastTbl);
      return ticked.size !== n;
    }

    async function paintOverlay() {
      const ids = [...ticked];
      ctx.setParams({ ...ctx.params, cmp: ids.join(',') || undefined });
      if (!ids.length)
        return overlayBox.replaceChildren(empty('Tick backtests in the table above to overlay them here.'));
      const my = ++ovSeq;
      overlayBox.replaceChildren(loading('Loading results…'));
      const got = await Promise.allSettled(ids.map(loadResult));
      if (my !== ovSeq || !alive) return;
      const byId = new Map((past?.runs || []).map((r) => [r.id, r]));
      const seen = new Set();
      const series = [],
        missing = [];
      ids.forEach((id, i) => {
        const res = got[i].status === 'fulfilled' ? got[i].value : null;
        if (!res) {
          missing.push(byId.get(id)?.label || id);
          return;
        }
        let name = byId.get(id)?.label || id;
        if (name.length > 44) name = `${name.slice(0, 43)}…`;
        if (seen.has(name)) name = `${name} (${id.slice(-4)})`;
        seen.add(name);
        series.push({ name, points: cumulative(res)[metric] });
      });
      const chart =
        metric === 'rank'
          ? rankChart(series, { height: 280, labels: false })
          : lineChart({
              series,
              xFmt: (x) => `GW${x}`,
              yLabel: metric === 'act' ? 'Cumulative actual points' : 'Cumulative predicted points',
              height: 300,
              labels: false,
            });
      fill(
        overlayBox,
        series.length ? chart : empty('None of the ticked runs has a result.'),
        missing.length ? h('p.small.warn', null, `No result for: ${missing.join(', ')}`) : null,
      );
    }

    function canonTable(t) {
      const slug = String(t.heading || t.section || 'canonical')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 60);
      return table({
        columns: (t.columns || []).map((c) => ({ key: c, label: c })),
        rows: t.rows || [],
        csv: `${slug}.csv`,
        dense: true,
        stickyFirst: true,
        caption: t.heading || t.section,
      });
    }

    let canonKey = null;
    function paintCanon() {
      const tables = past?.canonical || [];
      const src = past?.canonical_source;
      const key = `${src?.mtime_epoch}:${tables.length}`;
      if (key === canonKey) return;
      canonKey = key;
      if (!tables.length)
        return canonCard.setBody(empty('No canonical results file (ml/solver/sweeps/canonical_results.md).'));
      const sections = new Map();
      for (const t of tables) {
        if (!sections.has(t.section)) sections.set(t.section, []);
        sections.get(t.section).push(t);
      }
      let first = true;
      canonCard.setBody(
        src
          ? h(
              'div.callout.info',
              null,
              icon('info'),
              h(
                'div',
                null,
                src.note ? h('p', null, src.note) : null,
                h(
                  'p.small.muted',
                  null,
                  [src.path, src.mtime_epoch && `updated ${fmt.date(src.mtime_epoch)}`].filter(Boolean).join(' · '),
                ),
              ),
            )
          : null,
        [...sections].map(([section, ts]) =>
          h(
            'section.bt-canon',
            null,
            h('h3.rs-h', null, section || 'Results'),
            ts.map((t) => {
              const d = h(
                'details.bt-canon-t',
                { open: first },
                h(
                  'summary',
                  null,
                  t.heading || (t.columns || []).join(' · ') || 'Table',
                  ' ',
                  h('span.badge', null, (t.rows || []).length),
                ),
              );
              const fill = () => {
                if (d.open && d.childElementCount < 2) d.append(canonTable(t));
              };
              d.addEventListener('toggle', fill);
              fill();
              first = false;
              return d;
            }),
          ),
        ),
      );
    }

    async function loadPast() {
      clearTimeout(pastTimer);
      try {
        past = await api.getBacktests();
      } catch (e) {
        if (!alive) return;
        if (!past) {
          pastBox.replaceChildren(errorCallout(e, { retry: loadPast }));
          canonCard.setBody(errorCallout(e, { retry: loadPast }));
          canonKey = null;
        } else toast(`Backtests not refreshed: ${e.message}`, 'warn');
        return;
      }
      if (!alive) return;
      const first = !overlayBox.hasChildNodes();
      if (paintPast() || first) paintOverlay();
      paintCanon();
      if ((past.runs || []).some(api.isActive)) pastTimer = window.setTimeout(loadPast, 5000);
    }

    const onJobs = () => {
      clearTimeout(pastTimer);
      pastTimer = window.setTimeout(loadPast, 300);
    };
    addEventListener('fss:jobs', onJobs);
    initForm();
    loadPast();
    if (ctx.params.job) showJob(ctx.params.job, { scroll: false });

    return () => {
      alive = false;
      clearTimeout(pastTimer);
      disposeForm();
      removeEventListener('fss:jobs', onJobs);
    };
  },
};
