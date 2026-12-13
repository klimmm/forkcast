// Studio grouped solver flag forms and job rendering.

import * as api from '../api.js';
import { fill, fmt, h, icon, norm, toNum, toast, uid, whileConnected } from '../ui.js';
import { copyText, empty, modal, pick, pill } from './kit.js';
import { flagControl } from './flag-control.js';
import { flagHaystack, groupFlags, humanise, isDefaultValue } from './flag-values.js';

export { flagControl, infoTip } from './flag-control.js';
export {
  blankish,
  showValue,
  seasonDefaults,
  isDefaultValue,
  humanise,
  flagLabel,
  groupFlags,
  flagHaystack,
  unitView,
} from './flag-values.js';

/**
 * flagForm({flags, groups, values, onChange(values, dest, value), filter, players, meta, showAdvanced, open}): grouped
 * accordion of flagControls with search, "Show advanced" and "Changed only" toggles, per-group changed counts. filter:
 * fn(flag)→bool or a string pre-filling the search; open: group keys expanded initially. Element: .setValues(values),
 * .getValues().
 */
export function flagForm(
  {
    flags = [],
    groups = [],
    values = {},
    onChange,
    filter,
    players,
    meta,
    showAdvanced = false,
    open = [],
  } = /** @type {{flags?: object[], groups?: object[], values?: Record<string, unknown>, onChange?: (values: Record<string, unknown>, dest: string, value: unknown) => unknown, filter?: (flag) => boolean, players?: object[]|Promise<object[]>, meta?: object, showAdvanced?: boolean, open?: string[]}} */ ({}),
) {
  let vals = { ...values };
  const pool = typeof filter === 'function' ? flags.filter(filter) : flags;
  const gs = groupFlags(pool, groups);

  const opened = new Set(open);
  let query = typeof filter === 'string' ? filter : '';
  let adv = showAdvanced;
  let changedOnly = false;
  const controls = new Map();
  const search = h('input.input', {
    type: 'search',
    placeholder: `Search ${pool.length} settings`,
    value: query,
    'aria-label': 'Search settings',
  });
  const advBox = h('input', { type: 'checkbox', checked: adv });
  const chgBox = h('input', { type: 'checkbox' });
  const total = h('span.muted.small');
  const resetAll = h('button.btn.sm.ghost', { type: 'button' }, icon('reset', { size: 14 }), 'Reset all');
  const list = h('div.acc-list');
  const el = h(
    'div.flag-form',
    null,
    h(
      'div.flag-tools',
      null,
      h('div.search-box', null, icon('search', { size: 16 }), search),
      h('label.check', null, advBox, 'Show advanced'),
      h('label.check', null, chgBox, 'Changed only'),
      h('span.spacer'),
      total,
      resetAll,
    ),
    list,
  );

  const changed = (f) => !isDefaultValue(f, vals[f.dest]);
  const index = new Map(pool.map((f) => [f.dest, flagHaystack(f)]));

  function control(f) {
    if (!controls.has(f.dest)) {
      controls.set(
        f.dest,
        flagControl(
          f,
          vals[f.dest],
          (v) => {
            if (v === undefined) delete vals[f.dest];
            else vals[f.dest] = v;
            counts();
            onChange?.({ ...vals }, f.dest, v);
          },
          { players, meta },
        ),
      );
    }
    return controls.get(f.dest);
  }

  function counts() {
    for (const sec of list.children) {
      const g = gs.find((x) => x.key === sec.dataset.key);
      const c = g ? g.fs.filter(changed).length : 0;
      const b = sec.querySelector('.acc-changed');
      if (b) {
        b.textContent = c ? `${c} changed` : '';
        b.hidden = !c;
      }
    }
    const n = pool.filter(changed).length;
    total.textContent = n ? `${n} changed from default` : 'All defaults';
    resetAll.disabled = !n;
  }

  function render() {
    const q = norm(query.trim());
    const terms = q.split(/\s+/).filter(Boolean);
    list.replaceChildren();
    let shownAny = false;
    for (const g of gs) {
      const visible = g.fs.filter(
        (f) =>
          (!terms.length || terms.every((t) => index.get(f.dest).includes(t))) &&
          (adv || !f.advanced || changed(f) || terms.length) &&
          (!changedOnly || changed(f)),
      );
      if (!visible.length) continue;
      shownAny = true;
      const isOpen = opened.has(g.key) || terms.length > 0 || changedOnly;
      const panelId = uid('acc');
      const headBtn = h(
        'button.acc-head',
        {
          type: 'button',
          'aria-expanded': String(isOpen),
          'aria-controls': panelId,
          onClick: () => {
            opened.has(g.key) ? opened.delete(g.key) : opened.add(g.key);
            render();
            list.querySelector(`[data-key="${CSS.escape(g.key)}"] .acc-head`)?.focus();
          },
        },
        icon('chevron', { size: 16 }),
        h('span.acc-title', null, g.title || humanise(g.key)),
        h(
          'span.acc-count',
          null,
          visible.length === g.fs.length ? `${g.fs.length}` : `${visible.length}/${g.fs.length}`,
        ),
        h('span.acc-changed', { hidden: true }),
      );
      const panel = h(
        'div.acc-panel',
        { id: panelId, hidden: !isOpen },
        g.blurb ? h('p.acc-blurb', null, g.blurb) : null,
        h('div.flag-grid', null, isOpen ? visible.map(control) : null),
      );
      list.append(
        h('section.acc', { dataset: { key: g.key }, class: { open: isOpen } }, h('h3.acc-h', null, headBtn), panel),
      );
    }
    if (!shownAny) list.append(empty(query ? `No setting matches “${query}”.` : 'No settings to show.'));
    counts();
  }

  list.addEventListener('keydown', (e) => {
    if (!e.target.classList?.contains('acc-head')) return;
    const heads = [...list.querySelectorAll('.acc-head')];
    const i = heads.indexOf(e.target);
    const j = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: heads.length - 1 }[e.key];
    if (j == null) return;
    e.preventDefault();
    heads[(j + heads.length) % heads.length].focus();
  });
  let t = 0;
  search.addEventListener('input', () => {
    clearTimeout(t);
    t = window.setTimeout(() => {
      query = search.value;
      render();
    }, 120);
  });
  advBox.addEventListener('change', () => {
    adv = advBox.checked;
    render();
  });
  chgBox.addEventListener('change', () => {
    changedOnly = chgBox.checked;
    render();
  });
  resetAll.addEventListener('click', () => {
    vals = {};
    for (const c of controls.values()) c.setValue(undefined);
    render();
    onChange?.({}, null, undefined);
  });

  render();
  el.setValues = (next) => {
    vals = { ...(next || {}) };
    for (const [dest, c] of controls) c.setValue(vals[dest]);
    render();
  };
  el.getValues = () => ({ ...vals });
  return el;
}

/**
 * "Extra flags" button with a count badge for a run form that shows a few flags itself: opens every other flag (not in
 * `own`, not a run-mode switch: flag.branch) in a flagForm modal; edits go into `values`, then onChange().
 */
export function extraFlagsButton({ flags = [], groups = [], meta, values, own, onChange }) {
  const extra = () => Object.keys(values).filter((k) => !own.has(k));
  const btn = h('button.btn.sm', { type: 'button', disabled: !flags.length });
  const paint = () =>
    fill(btn, icon('menu', { size: 15 }), 'Extra flags', extra().length ? h('span.badge', null, extra().length) : null);
  btn.addEventListener('click', () =>
    modal({
      title: 'Extra solver flags',
      wide: true,
      body: flagForm({
        flags,
        groups,
        meta,
        values: pick(values, extra()),
        filter: (f) => !own.has(f.dest) && !f.branch,
        onChange: (vals) => {
          for (const k of extra()) delete values[k];
          Object.assign(values, vals);
          paint();
          onChange?.();
        },
      }),
      actions: [{ label: 'Done', kind: 'primary' }],
    }),
  );
  paint();
  return btn;
}

// ---------------------------------------------------------------- job runner

const STATUS_TONE = { queued: 'info', running: 'run', done: 'gain', error: 'loss', cancelled: 'warn' };
export const jobStatusPill = (status) => pill(status || 'unknown', STATUS_TONE[status] || '', { role: 'status' });

/**
 * jobRunner({job, onDone({job, result, log}), onUpdate(tick), title}); job object or id. Status pill, elapsed timer,
 * copyable command, live log (auto-scrolls while at the bottom), Cancel. Polling stops once the element leaves the
 * document; .stop() stops it.
 */
export function jobRunner(
  {
    job,
    onDone,
    onUpdate,
    title,
  } = /** @type {{job?: string|number, onDone?: (result) => unknown, onUpdate?: (update) => unknown, title?: string}} */ ({}),
) {
  let j = typeof job === 'object' && job ? job : { id: job, status: 'queued' };
  const ctrl = new AbortController();
  let base = { elapsed: toNum(j.elapsed) || 0, at: Date.now() };
  const pillBox = h('span');
  const timer = h('span.job-time.num');
  const cancel = h(
    'button.btn.sm.danger',
    {
      type: 'button',
      onClick: async () => {
        cancel.disabled = true;
        try {
          await api.cancelJob(j.id);
          toast('Cancel requested', 'info', { timeout: 2000 });
        } catch (e) {
          toast(e.message, 'error');
          cancel.disabled = false;
        }
      },
    },
    icon('stop', { size: 14 }),
    'Cancel',
  );
  const logEl = h('pre.log', { role: 'log', 'aria-label': 'Job output', tabindex: 0 });
  const cmd = h('div.job-cmd');
  const el = h(
    'div.job',
    { dataset: { jobId: j.id } },
    h(
      'div.job-head',
      null,
      pillBox,
      h('span.job-label', null, title || j.label || j.kind || 'Job'),
      timer,
      h('span.spacer'),
      cancel,
      h('a.btn.sm.ghost', { href: `#/runs?job=${encodeURIComponent(j.id)}` }, 'Open in Runs'),
    ),
    cmd,
    logEl,
  );

  function paint() {
    pillBox.replaceChildren(jobStatusPill(j.status));
    const active = api.isActive(j);
    cancel.hidden = !active;
    const secs = active && j.status === 'running' ? base.elapsed + (Date.now() - base.at) / 1000 : base.elapsed;
    timer.textContent = j.status === 'queued' ? 'waiting for a free slot' : fmt.dur(secs);
    if (j.cmd && !cmd.childElementCount)
      cmd.append(
        h('code.mono', null, j.cmd),
        h(
          'button.icon-btn',
          { type: 'button', 'aria-label': 'Copy command', title: 'Copy command', onClick: () => copyText(j.cmd) },
          icon('copy', { size: 14 }),
        ),
      );
    el.dataset.status = j.status;
  }
  paint();
  // A runner removed from the page, or never shown, stops polling.
  const stopTimer = whileConnected(el, paint, 1000, () => ctrl.abort());
  api
    .pollJob(
      j.id,
      (tick) => {
        j = tick.job || j;
        base = { elapsed: toNum(j.elapsed) || base.elapsed, at: Date.now() };
        if (tick.text) {
          const atBottom = logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 24;
          logEl.append(tick.text);
          if (atBottom) logEl.scrollTop = logEl.scrollHeight;
        }
        paint();
        onUpdate?.(tick);
      },
      { signal: ctrl.signal },
    )
    .then((res) => {
      stopTimer();
      if (!res) return;
      j = res.job || j;
      paint();
      onDone?.(res);
    })
    .catch((e) => {
      stopTimer();
      pillBox.replaceChildren(pill('lost', 'loss'));
      logEl.append(`\n[Studio] stopped following this job: ${e.message}\n`);
    });
  el.stop = () => {
    ctrl.abort();
    stopTimer();
  };
  return el;
}
