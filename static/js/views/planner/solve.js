// Solver lab: solve, results and reattach.

import * as api from '../../api.js';
import { h, toast, fmt, icon, fill, plural } from '../../ui.js';
import {
  card,
  statTile,
  modal,
  confirm,
  loading,
  empty,
  errorCard,
  copyText,
  pick,
  errText,
  callout,
} from '../../studio/kit.js';
import { jobRunner } from '../../studio/flags.js';
import { spanText } from '../../studio/result-view.js';
import { DATA_KEYS, hitCostOf, num, rowTag, sum, timelineOf } from './model.js';
import { historyCard, pitchCard, recommendationCard, timelineCard, warningsCard } from './cards.js';

export const solveMethods = {
  // ---- solve, results, reattach

  jobLabel(v) {
    const who = v.team_state ? 'edited squad' : v.entry ? `team ${v.entry}` : 'fresh build';
    const rounds = v.from_r ? `GW${v.from_r}${v.to ? `–${v.to}` : ''}` : 'season replay';
    const p = this.presets.find((x) => x.name === this.st.preset);
    return ['Planner', who, rounds, p && !this.presetModified(p) ? p.name : null].filter(Boolean).join(' · ');
  },

  /** Run fn unless a launch with the same key is still being created (double clicks, Try again, Run all). */
  async once(key, fn) {
    if (this.inflight.has(key)) return undefined;
    this.inflight.add(key);
    try {
      return await fn();
    } finally {
      this.inflight.delete(key);
    }
  },

  solve() {
    if (this.argv?.errors?.length) {
      toast(this.argv.errors[0], 'error');
      return undefined;
    }
    return this.once('solve', async () => {
      this.solveBtn.disabled = true;
      try {
        const { job } = await api.createJob({
          kind: 'solve',
          values: { ...this.values },
          label: this.jobLabel(this.values),
        });
        this.save({ lastJob: job.id });
        this.ctx.setParams({ ...this.ctx.params, job: job.id });
        this.showRunner(job);
        this.resultSlot.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (e) {
        toast(errText(e), 'error');
      } finally {
        this.solveBtn.disabled = !!this.argv?.errors?.length;
      }
    });
  },

  showRunner(job) {
    const seq = ++this.jobSeq;
    const runner = jobRunner({
      job,
      title: job.label,
      onDone: ({ job: j, result }) => {
        if (seq === this.jobSeq) this.renderResult(j, result);
      },
    });
    fill(
      this.resultSlot,
      card({ title: 'Solving…', sub: 'The log streams below; results appear here when it finishes.', body: runner }),
    );
  },

  async showJob(id, { fromUrl = false } = {}) {
    const seq = ++this.jobSeq;
    fill(this.resultSlot, loading('Loading the run…'));
    try {
      const { job, result } = await api.getJob(id);
      if (seq !== this.jobSeq || this.abort.signal.aborted) return;
      if (api.isActive(job)) this.showRunner(job);
      else this.renderResult(job, result);
    } catch (e) {
      if (seq !== this.jobSeq) return;
      if (e.status === 404 && !fromUrl) {
        if (this.st.lastJob === id) this.save({ lastJob: undefined });
        this.resultSlot.replaceChildren();
        return;
      }
      fill(
        this.resultSlot,
        errorCard(e, { title: `Run ${id} could not be loaded`, retry: () => this.showJob(id, { fromUrl }) }),
      );
    }
  },

  renderResult(job, res) {
    const again = h(
      'button.btn',
      { type: 'button', onClick: () => this.solve() },
      icon('play', { size: 14 }),
      'Solve again',
    );
    if (!['solve', 'backtest'].includes(job.kind)) {
      fill(
        this.resultSlot,
        card({
          title: job.label || job.id,
          body: [
            h('p', null, `This is a ${job.kind} job; open it in Runs.`),
            h('a.btn', { href: `#/runs?job=${encodeURIComponent(job.id)}` }, 'Open in Runs'),
          ],
        }),
      );
      return;
    }
    const rows = res ? timelineOf(res) : [];
    if (job.status === 'cancelled' && !rows.length) {
      fill(this.resultSlot, card({ title: 'Solve cancelled', body: [h('p.muted', null, job.label), again] }));
      return;
    }
    if (!rows.length) {
      const err = {
        message: res?.error || job.error || 'The run left no plan.',
        detail: res?.traceback || res?.stdout_tail || '',
      };
      fill(this.resultSlot, errorCard(err, { title: 'The solve failed', retry: () => this.solve() }));
      return;
    }
    const meta = res.meta || {};
    const now =
      rows.find((r) => r.kind === 'committed' && r.gw === num(meta.to)) ||
      rows.filter((r) => r.kind === 'committed').at(-1) ||
      rows[0];
    this.result = { job, res, rows };
    this.selGw = now.gw;
    const planRows = rows.filter((r) => r.kind === 'plan' || r.gw >= now.gw);
    const span = planRows.length ? spanText({ from: planRows[0].gw, to: planRows.at(-1).gw }) : '';
    const playedRows = rows.filter((r) => r.t.played);
    const values = job.values || {};
    const entry = values.entry || meta.entry || (values.team_state ? null : this.st.entry);
    this.previewBtn = h('button.btn.sm', { type: 'button', onClick: () => this.sideJob('preview', this.selGw) });
    const rateBtn = h(
      'button.btn.sm',
      {
        type: 'button',
        disabled: !entry,
        onClick: () => this.sideJob('rate', now.gw, entry),
        title: entry
          ? `Rate team ${entry}'s squad for GW${now.gw}`
          : 'Rating needs an FPL team (--entry); an edited squad cannot be rated',
      },
      `Rate my squad (GW${now.gw})`,
    );
    const cmd = job.solver_cmd || job.cmd;
    const head = card({
      title: 'Plan',
      className: 'pl-res-head',
      sub: [
        job.label,
        job.finished ? fmt.ago(job.finished) : null,
        job.elapsed != null ? `took ${fmt.dur(job.elapsed)}` : null,
        meta.pool ? `pool ${meta.pool}` : null,
        meta.tau != null ? `τ ${fmt.num(meta.tau, 2)}` : null,
      ]
        .filter(Boolean)
        .join(' · '),
      actions: [
        this.previewBtn,
        rateBtn,
        h(
          'button.btn.sm',
          { type: 'button', onClick: () => this.compareDialog(job) },
          icon('compare', { size: 14 }),
          'Compare…',
        ),
        cmd
          ? h(
              'button.icon-btn',
              { type: 'button', title: 'Copy command', 'aria-label': 'Copy command', onClick: () => copyText(cmd) },
              icon('copy', { size: 16 }),
            )
          : null,
        job.values
          ? h(
              'button.btn.sm.ghost',
              {
                type: 'button',
                title: "Load this run's settings into the planner",
                onClick: () => this.adoptJobValues(job),
              },
              'Use these settings',
            )
          : null,
        h('a.btn.sm.ghost', { href: `#/runs?job=${encodeURIComponent(job.id)}` }, 'Runs'),
      ],
      body: [
        h(
          'div.pl-tiles',
          null,
          statTile({
            label: `${fmt.gw(now.gw)} xP`,
            value: fmt.pts(now.t.pred),
            sub: now.t.played ? `scored ${fmt.int(now.t.act)}` : rowTag(now, meta) === 'Next' ? 'next deadline' : null,
          }),
          statTile({
            label: `Plan xP ${span}`,
            value: fmt.pts(sum(planRows.map((r) => r.t.pred))),
            sub: `${plural(planRows.length, 'GW')}, before hits`,
          }),
          statTile({
            label: 'Hits',
            value: String(sum(planRows.map((r) => r.t.hits))),
            tone: sum(planRows.map((r) => r.t.hits)) ? 'loss' : null,
            sub: `−${hitCostOf(res)} pts each`,
          }),
          playedRows.length
            ? statTile({
                label: 'Points scored',
                value: fmt.int(sum(playedRows.map((r) => r.t.act))),
                sub: `${plural(playedRows.length, 'played GW')}${job.summary?.rank ? ` · rank ${job.summary.rank}` : ''}`,
              })
            : null,
        ),
        res.error ? callout('loss', h('strong', null, 'The run stopped early: '), res.error) : null,
        job.status === 'cancelled'
          ? callout('warn', 'This run was cancelled; the plan below is what it had reached.')
          : null,
      ],
    });
    this.timeline = timelineCard(res, rows, (gw) => this.selectGw(gw));
    this.pitchSlot = h('div.pl-slot');
    fill(
      this.resultSlot,
      head,
      h('div.pl-res-grid', null, recommendationCard(res, rows), this.pitchSlot),
      this.timeline,
      historyCard(res, job.id),
      warningsCard(res, (n) => this.exactResolve(n)),
    );
    this.selectGw(this.selGw, false);
  },

  selectGw(gw, scroll = true) {
    if (!this.result) return;
    this.selGw = gw;
    this.timeline.select(gw);
    fill(this.pitchSlot, pitchCard(this.result.res, this.result.rows, gw));
    fill(this.previewBtn, icon('preview', { size: 14 }), `Preview GW${gw}`);
    this.previewBtn.title = `The solver's HTML preview for GW${gw} (same pool and window)`;
    if (scroll) this.pitchSlot.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  },

  async adoptJobValues(job) {
    if (
      !(await confirm({
        title: "Use this run's settings?",
        body: 'Your current planner settings are replaced by the ones this run used.',
        confirmLabel: 'Replace settings',
      }))
    )
      return;
    this.loadJobValues(job);
    toast('Settings loaded from the run', 'ok');
  },

  loadJobValues(job) {
    this.save({ preset: undefined, fromTouched: job.values?.from_r != null });
    this.replaceValues(job.values || {});
  },

  /** Re-solve the run on screen with every window round integer, so the plan rows are exact. */
  async exactResolve(n) {
    this.loadJobValues(this.result.job);
    this.setValue('int_rounds', String(n));
    clearTimeout(this.argvTimer);
    await this.refreshArgv(); // solve() checks this.argv: the run's values, not the ones they replaced
    this.solve();
  },

  /** A preview or rating of `gw` with the solved run's data settings, shown in a dialog when done. */
  sideJob(kind, gw, entry) {
    return this.once(kind, () => this.sideJobNow(kind, gw, entry));
  },

  async sideJobNow(kind, gw, entry) {
    const base = this.result?.job?.values || this.values;
    // from_r = to = gw: τ is estimated up to --from-r (main.py:952-965), as a live run at gw would
    const values = {
      ...pick(base, DATA_KEYS),
      ...(kind === 'rate' ? { entry: String(entry) } : pick(base, ['must_have', 'exclude'])),
      from_r: gw,
      to: gw,
    };
    const label = kind === 'rate' ? `Rating · team ${entry} · GW${gw}` : `Preview · GW${gw}`;
    let job;
    try {
      ({ job } = await api.createJob({ kind, values, label }));
    } catch (e) {
      toast(errText(e), 'error');
      return;
    }
    const out = h('div.pl-side-out');
    const runner = jobRunner({
      job,
      title: label,
      onDone: ({ job: j }) => {
        if (j.status !== 'done') return;
        if (!j.html_url) {
          fill(out, callout('warn', 'The run finished but its page was not found; see the log.'));
          return;
        }
        const url = api.jobHtmlUrl(j.id);
        fill(
          out,
          h(
            'div.row',
            null,
            h(
              'a.btn.sm',
              { href: url, target: '_blank', rel: 'noopener' },
              icon('external', { size: 14 }),
              'Open in a new tab',
            ),
          ),
          h('iframe.report', { src: url, title: label }),
        );
      },
    });
    modal({
      title: label,
      wide: true,
      body: h('div.stack.tight', null, runner, out),
      actions: [{ label: 'Close', kind: 'ghost' }],
    });
  },

  async compareDialog(job) {
    const listEl = h('div.stack.tight', null, loading());
    modal({
      title: 'Compare with another run',
      body: [h('p.small.muted', null, 'Pick a finished solve; Runs shows the two plans GW by GW.'), listEl],
      actions: [{ label: 'Cancel', kind: 'ghost' }],
    });
    try {
      const jobs = (await api.listJobs()).filter(
        (j) => ['solve', 'backtest'].includes(j.kind) && j.status === 'done' && j.id !== job.id,
      );
      fill(
        listEl,
        ...(jobs.length
          ? jobs.slice(0, 40).map((j) =>
              h(
                'button.pl-pick',
                {
                  type: 'button',
                  onClick: () => this.ctx.navigate('runs', { diff: `${job.id},${j.id}` }), // the route change closes the dialog
                },
                h('span.strong.truncate', null, j.label || j.id),
                h(
                  'span.small.muted',
                  null,
                  [
                    fmt.ago(j.finished || j.created),
                    j.summary?.total_pred != null ? `${fmt.pts(j.summary.total_pred)} xP` : null,
                    j.id,
                  ]
                    .filter(Boolean)
                    .join(' · '),
                ),
              ),
            )
          : [empty('No other finished solves yet: run another solve or a scenario first.')]),
      );
    } catch (e) {
      fill(listEl, errorCard(e));
    }
  },
};
