// Scenario variant editing, solve submission, and result comparison.
import * as api from '../../api.js';
import { fill, fmt, h, icon, plural, toast } from '../../ui.js';
import { flagControl, flagLabel, jobStatusPill } from '../../studio/flags.js';
import { callout, card, empty } from '../../studio/kit.js';
import { scenarioTable } from './cards.js';
import { KEEP, MAX_VARIANTS, mergeValues, omit, timelineOf } from './model.js';

export const scenarioMethods = {
  openScenarios() {
    const patch = { scenarioOpen: true };
    if (!this.variants.length)
      patch.scenarios = [
        { id: 'v1', name: 'Current settings', overrides: {} },
        { id: 'v2', name: 'Variant B', overrides: {} },
      ];
    this.save(patch);
    this.renderScenarios();
    this.scenSlot.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },

  setVariants(list) {
    this.save({ scenarios: list });
  },

  updateVariant(id, patch) {
    this.setVariants(this.variants.map((v) => (v.id === id ? { ...v, ...patch } : v)));
  },

  renderScenarios() {
    if (!this.st.scenarioOpen) {
      this.scenSlot.replaceChildren();
      return;
    }
    const vs = this.variants;
    const add = () => {
      const cur = this.variants; // not `vs`: edits since this render are saved, not re-rendered
      const used = new Set(cur.map((v) => v.id));
      let n = 1;
      while (used.has(`v${n}`)) n++;
      this.setVariants([
        ...cur,
        { id: `v${n}`, name: `Variant ${String.fromCharCode(65 + cur.length)}`, overrides: {} },
      ]);
      this.renderScenarios();
    };
    this.scenTable = h('div.pl-slot');
    this.scenRunBtn = h(
      'button.btn.sm.primary',
      { type: 'button', onClick: () => this.runScenarios() },
      icon('play', { size: 14 }),
      `Run ${vs.length > 1 ? `all ${vs.length}` : ''}`,
    );
    fill(
      this.scenSlot,
      card({
        title: 'Scenarios',
        className: 'pl-scen',
        sub: 'Each variant is your current settings plus its own changes. Run them together and compare the plans side by side.',
        actions: [
          h(
            'button.btn.sm',
            { type: 'button', disabled: vs.length >= MAX_VARIANTS, onClick: add },
            icon('plus', { size: 14 }),
            'Add variant',
          ),
          this.scenRunBtn,
          h(
            'button.icon-btn',
            {
              type: 'button',
              title: 'Close scenarios',
              'aria-label': 'Close scenarios',
              onClick: () => {
                this.save({ scenarioOpen: false });
                this.renderScenarios();
              },
            },
            icon('close', { size: 16 }),
          ),
        ],
        body: [
          h(
            'div.pl-scen-grid',
            null,
            vs.length ? vs.map((v, i) => this.variantEditor(v, i)) : empty('No variants yet.'),
          ),
          this.scenTable,
        ],
      }),
    );
    this.paintScenRun();
    this.paintScenStatus();
    this.renderScenTable();
  },

  /** "Run all" is off with no variants and while the last click's jobs are still being created. */
  paintScenRun() {
    if (this.scenRunBtn) this.scenRunBtn.disabled = !this.variants.length || this.inflight.has('scen');
  },

  variantEditor(v, i) {
    const ov = v.overrides || {};
    const live = () => this.variants.find((x) => x.id === v.id) || v;
    const setOv = (o) => this.updateVariant(v.id, { overrides: o });
    const name = h('input.input.pl-vname', {
      type: 'text',
      value: v.name,
      'aria-label': 'Variant name',
      maxlength: 40,
      onChange: () => {
        this.updateVariant(v.id, { name: name.value.trim() || v.name });
        this.renderScenTable();
      },
    });
    const rows = Object.keys(ov)
      .filter((d) => this.byDest.has(d))
      .map((dest) =>
        h(
          'div.pl-ovr',
          null,
          flagControl(
            this.flag(dest),
            ov[dest] ?? undefined,
            (val) => setOv({ ...live().overrides, [dest]: val ?? null }),
            { players: this.players(), meta: this.meta },
          ),
          h(
            'button.icon-btn',
            {
              type: 'button',
              title: 'Drop this change (use the current setting)',
              'aria-label': `Drop the change to ${flagLabel(this.flag(dest))}`,
              onClick: () => {
                setOv(omit(live().overrides, [dest]));
                this.renderScenarios();
              },
            },
            icon('close', { size: 14 }),
          ),
        ),
      );
    const addSel = h(
      'select.select',
      {
        'aria-label': 'Change a setting in this variant',
        onChange: () => {
          const d = addSel.value;
          if (d) {
            setOv({ ...live().overrides, [d]: this.values[d] ?? null });
            this.renderScenarios();
          }
        },
      },
      h('option', { value: '' }, '+ Change a setting…'),
      this.groups.map((g) =>
        h(
          'optgroup',
          { label: g.title },
          (g.flags || [])
            .filter((d) => this.byDest.has(d) && !(d in ov))
            .map((d) => h('option', { value: d }, flagLabel(this.flag(d)))),
        ),
      ),
    );
    const presetSel = h(
      'select.select',
      {
        'aria-label': 'Start this variant from a preset',
        onChange: () => {
          const p = this.presets.find((x) => x.name === presetSel.value);
          if (!p) return;
          this.updateVariant(v.id, { name: p.name.slice(0, 40), overrides: omit(p.values, KEEP) });
          this.renderScenarios();
        },
      },
      h('option', { value: '' }, 'Start from a preset…'),
      this.presets.map((p) => h('option', { value: p.name }, p.name)),
    );
    return h(
      'div.pl-variant',
      null,
      h(
        'div.row.tight',
        null,
        h('span.pl-vkey', null, String.fromCharCode(65 + i)),
        name,
        h(
          'button.icon-btn',
          {
            type: 'button',
            title: 'Remove variant',
            'aria-label': `Remove ${v.name}`,
            onClick: () => {
              this.setVariants(this.variants.filter((x) => x.id !== v.id));
              this.scen.delete(v.id);
              this.renderScenarios();
            },
          },
          icon('trash', { size: 15 }),
        ),
      ),
      h('div.pl-vstatus', { dataset: { vid: v.id } }),
      rows.length ? rows : h('p.small.muted', null, 'Same as the current settings.'),
      h('div.stack.tight', null, addSel, presetSel),
    );
  },

  async runScenarios() {
    const run = this.once('scen', () => this.queueScenarios());
    this.paintScenRun();
    await run;
    this.paintScenRun();
  },

  async queueScenarios() {
    const vs = this.variants;
    const jobs = {};
    this.scenAbort?.abort();
    this.scen.clear();
    for (const v of vs) {
      // clean(): an override of a flag main.py no longer has (hidden in the editor) would fail every run
      const values = this.clean(mergeValues(this.values, v.overrides));
      try {
        const d = await api.buildArgv(values);
        if (d.errors?.length) {
          toast(`${v.name}: ${d.errors[0]}`, 'error');
          continue;
        }
        jobs[v.id] = (await api.createJob({ kind: 'solve', values, label: `Scenario · ${v.name}` })).job.id;
      } catch (e) {
        toast(`${v.name}: ${e.message}`, 'error');
      }
    }
    this.save({ scenarioJobs: jobs });
    if (Object.keys(jobs).length)
      toast(`${plural(Object.keys(jobs).length, 'scenario')} queued (two solve at a time)`, 'info');
    this.trackScenarios();
  },

  resumeScenarios() {
    if (Object.keys(this.st.scenarioJobs || {}).length) this.trackScenarios();
  },

  trackScenarios() {
    const ctrl = new AbortController();
    this.scenAbort = ctrl;
    this.abort.signal.addEventListener('abort', () => ctrl.abort(), { once: true });
    for (const [vid, id] of Object.entries(this.st.scenarioJobs || {})) {
      this.scen.set(vid, { id, job: { id, status: 'queued' } });
      api
        .pollJob(
          id,
          ({ job }) => {
            this.scen.set(vid, { id, job });
            this.paintScenStatus();
          },
          { interval: 2000, signal: ctrl.signal, withLog: false },
        )
        .then((r) => {
          if (!r) return;
          this.scen.set(vid, { id, job: r.job, res: r.result });
          this.paintScenStatus();
          this.renderScenTable();
        })
        .catch((e) => {
          if (e.status === 404) {
            // deleted in Runs: back to "not run yet"
            this.save({ scenarioJobs: omit(this.st.scenarioJobs, [vid]) });
            this.scen.delete(vid);
          } else this.scen.set(vid, { id, job: { id, status: 'lost' }, error: e });
          this.paintScenStatus();
          this.renderScenTable();
        });
    }
    this.paintScenStatus();
  },

  paintScenStatus() {
    for (const el of this.scenSlot.querySelectorAll('.pl-vstatus[data-vid]')) {
      const s = this.scen.get(el.dataset.vid);
      fill(
        el,
        ...(s
          ? [
              jobStatusPill(s.job.status),
              s.job.elapsed != null ? h('span.small.muted', null, fmt.dur(s.job.elapsed)) : null,
              h('a.small', { href: `#/runs?job=${encodeURIComponent(s.id)}` }, 'log'),
            ]
          : [h('span.small.muted', null, 'Not run yet')]
        ).filter(Boolean),
      );
    }
  },

  renderScenTable() {
    if (!this.scenTable?.isConnected) return;
    const items = this.variants
      .map((v) => ({ name: v.name, ...this.scen.get(v.id) }))
      .filter((x) => x.res && timelineOf(x.res).length);
    const failed = this.variants.filter((v) => {
      const s = this.scen.get(v.id);
      return s && !api.isActive(s.job) && !(s.res && timelineOf(s.res).length);
    });
    fill(
      this.scenTable,
      failed.map((v) =>
        callout(
          'loss',
          `${v.name}: ${this.scen.get(v.id)?.res?.error || this.scen.get(v.id)?.job?.error || `no plan (${this.scen.get(v.id)?.job?.status})`}`,
        ),
      ),
      items.length
        ? [
            h('h3.pl-h3', null, 'Comparison'),
            h(
              'p.small.muted',
              null,
              'Best xP per gameweek and the best window total are highlighted. Totals cover the gameweeks every variant planned; net subtracts the hit cost. Results reflect the settings at run time.',
            ),
            scenarioTable(items),
          ]
        : this.scen.size
          ? h('p.small.muted', null, 'The comparison appears as the variants finish.')
          : null,
    );
  },
};
