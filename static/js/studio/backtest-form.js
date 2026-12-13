// Studio Backtests setup, command preview, and submission.

import * as api from '../api.js';
import { fill, fin, h, icon, toast } from '../ui.js';
import { extraFlagsButton, flagControl } from './flags.js';
import { card, copyText, errorCallout, errText, field, loading, pick, segmented } from './kit.js';

const FORM_KEY = 'backtests:form'; // store key, kept while the tab is open
const CHIP_KEYS = ['wc', 'fh', 'bb', 'tc'];
const MODE_KEYS = ['plan', 'no_chips', ...CHIP_KEYS];
const OWN = new Set(['season', 'from_r', 'to', 'dir', ...MODE_KEYS]); // the form's own fields; the rest in "Extra flags"
const MODES = [
  { key: 'default', label: 'Season default' },
  { key: 'plan', label: 'Named plan' },
  { key: 'none', label: 'No chips' },
  { key: 'manual', label: 'Manual' },
];

const gwSpan = (from, to) => `GW${from ?? 1}–${to ?? 'end'}`;

function modeOf(v) {
  if (v.plan) return 'plan';
  if (v.no_chips) return 'none';
  return CHIP_KEYS.some((k) => v[k] != null) ? 'manual' : 'default';
}

/** {wc: ['4','32'] | '4,32' | [4, 32], …} (CHIP_DEFAULTS, plans, form values) → "WC 4, 32 · BB 5, 33". */
function chipsText(chips) {
  const parts = CHIP_KEYS.map((k) => {
    const v = chips?.[k];
    const rounds = (Array.isArray(v) ? v : String(v ?? '').split(/[\s,]+/)).map(String).filter((r) => +r > 0); // round 0 = unused
    return rounds.length ? `${k.toUpperCase()} ${rounds.join(', ')}` : null;
  }).filter(Boolean);
  return parts.length ? parts.join(' · ') : 'no chips';
}

export function createBacktestForm(ctx, { showJob, loadPast }) {
  let alive = true;
  let pvTimer = 0,
    pvSeq = 0;
  let meta = null,
    F = {},
    flagsData = null;
  let form = null; // {values, mode, label}
  const formCard = card({
    title: 'New backtest',
    sub: 'Replay a season round by round with any solver settings',
    body: loading(),
    className: 'bt-form',
  });
  const save = () => ctx.state.set(FORM_KEY, { ...form, values: { ...form.values } });
  const values = () => Object.fromEntries(Object.entries(form.values).filter(([, v]) => v !== undefined));
  const plansFor = (season) => meta?.canonical_plans?.[season] || [];
  const extraKeys = () => Object.keys(form.values).filter((k) => !OWN.has(k));

  function autoLabel() {
    const v = form.values;
    const chips = {
      default: 'default chips',
      none: 'no chips',
      plan: `plan ${v.plan || '?'}`,
      manual: chipsText(pick(v, CHIP_KEYS)),
    }[form.mode];
    const n = extraKeys().length;
    return [`Backtest ${v.season} ${gwSpan(v.from_r, v.to)}`, chips, v.dir, n && `+${n} flag${n > 1 ? 's' : ''}`]
      .filter(Boolean)
      .join(' · ');
  }

  // Repainted on change; the rest is built once by renderForm.
  let modeBox, toHint, extraBtn, labelInput, cmdCode, cmdWarn, runBtn;

  function setVal(k, v) {
    if (v === undefined) delete form.values[k];
    else form.values[k] = v;
    save();
    onChanged();
  }

  function onChanged() {
    labelInput.placeholder = autoLabel();
    clearTimeout(pvTimer);
    pvTimer = window.setTimeout(preview, 250);
  }

  /** POST /api/flags/argv → {cmd, errors (solver would stop), warnings}, shown under the command. */
  async function preview() {
    const my = ++pvSeq;
    try {
      const r = await api.buildArgv(values());
      if (my !== pvSeq || !alive) return r;
      cmdCode.textContent = r?.cmd || '';
      cmdWarn.replaceChildren(
        ...(r?.errors || []).map((e) => h('li.loss', null, e)),
        ...(r?.warnings || []).map((w) => h('li', null, w)),
      );
      return r;
    } catch (e) {
      if (my !== pvSeq || !alive) return null;
      cmdCode.textContent = '';
      cmdWarn.replaceChildren(h('li.loss', null, errText(e)));
      return { errors: [e.message] };
    }
  }

  function setMode(m) {
    form.mode = m;
    for (const k of MODE_KEYS) delete form.values[k];
    if (m === 'none') form.values.no_chips = true;
    if (m === 'plan') form.values.plan = plansFor(form.values.season)[0]?.tag;
    save();
    paintMode();
    onChanged();
  }

  function paintMode() {
    const { season } = form.values;
    // main.py: before 2025 only the last FH/BB/TC round is played
    const early =
      season < 2025 && form.mode !== 'none'
        ? h(
            'p.small.muted',
            null,
            `In ${season} only the last Free Hit, Bench Boost and Triple Captain round given is played.`,
          )
        : null;
    const defaults = meta.chip_defaults?.[season];
    const defText = defaults
      ? `${season} defaults: ${chipsText(defaults)}`
      : `No default chip rounds for ${season}: no chips are played.`;
    let body;
    if (form.mode === 'default') body = h('p.small', null, defText);
    else if (form.mode === 'plan') {
      const plans = plansFor(season);
      if (!plans.length) {
        if (form.values.plan) setVal('plan', undefined);
        body = h('p.small.warn', null, `No named plans for ${season}. Pick another chip strategy.`);
      } else {
        const desc = h('p.small.muted');
        const sel = h(
          'select.select',
          {
            onChange: () => {
              setVal('plan', sel.value);
              desc.textContent = chipsText(plans.find((p) => p.tag === sel.value)?.chips);
            },
          },
          plans.map((p) => h('option', { value: p.tag }, p.tag)),
        );
        if (!plans.some((p) => p.tag === form.values.plan)) setVal('plan', plans[0].tag);
        sel.value = form.values.plan;
        desc.textContent = chipsText(plans.find((p) => p.tag === sel.value)?.chips);
        body = [field('Plan', sel, F.plan?.help), desc];
      }
    } else if (form.mode === 'none') body = h('p.small.muted', null, F.no_chips?.help || 'Play no chips.');
    else {
      body = [
        h(
          'div.grid-2.bt-chips',
          null,
          CHIP_KEYS.filter((k) => F[k]).map((k) => flagControl(F[k], form.values[k], (v) => setVal(k, v), { meta })),
        ),
        h('p.small.muted', null, `A chip left blank keeps its season default. ${defText}`),
      ];
    }
    fill(modeBox, body, early);
  }

  function paintTo() {
    const { season } = form.values;
    toHint.textContent =
      season === meta.season && meta.next_gw
        ? `Blank = up to GW${meta.next_gw}, the next deadline (not played yet: no actual points).`
        : 'Blank = the last round of the season.';
  }

  async function run() {
    const v = values();
    if (fin(v.to) && +v.to < +(v.from_r ?? 1)) return toast('The last gameweek is before the first.', 'warn');
    if (form.mode === 'plan' && !v.plan) return toast(`There is no named plan for ${v.season}.`, 'warn');
    runBtn.disabled = true;
    try {
      clearTimeout(pvTimer);
      const check = await preview();
      if (check?.errors?.length) return toast(`Fix this first: ${check.errors[0]}`, 'error');
      const out = await api.createJob({ kind: 'backtest', values: v, label: labelInput.value.trim() || autoLabel() });
      const job = out?.job ?? out;
      toast('Backtest started', 'ok', { timeout: 2500 });
      showJob(job);
      loadPast();
    } catch (e) {
      toast(errText(e), 'error');
    } finally {
      runBtn.disabled = false;
    }
  }

  function renderForm() {
    const v = form.values;
    const seasons = (meta.seasons || [])
      .map(Number)
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    const seasonSel = h(
      'select.select',
      {
        onChange: () => {
          setVal('season', Number(seasonSel.value));
          paintMode();
          paintTo();
        },
      },
      seasons.map((s) => h('option', { value: s }, s === meta.season ? `${s} (live)` : String(s))),
    );
    seasonSel.value = String(v.season);
    modeBox = h('div.bt-mode');
    toHint = h('span.field-hint');
    extraBtn = extraFlagsButton({
      flags: flagsData?.flags,
      groups: flagsData?.groups,
      meta,
      values: form.values,
      own: OWN,
      onChange: () => {
        save();
        onChanged();
      },
    });
    labelInput = h('input.input', { type: 'text', value: form.label || '', placeholder: '', 'aria-label': 'Label' });
    labelInput.addEventListener('input', () => {
      form.label = labelInput.value;
      save();
    });
    cmdCode = h('code.mono');
    cmdWarn = h('ul.rs-notes.small.warn');
    runBtn = h(
      'button.btn.primary.lg.bt-run',
      { type: 'button', onClick: run },
      icon('play', { size: 16 }),
      'Run backtest',
    );
    const ctl = (dest) => (F[dest] ? flagControl(F[dest], v[dest], (x) => setVal(dest, x), { meta }) : null);
    formCard.setBody(
      h(
        'div.stack.bt-fields',
        null,
        field('Season', seasonSel),
        h('div.grid-2.bt-range', null, ctl('from_r'), ctl('to')),
        toHint,
        h(
          'div.field',
          null,
          h('span.field-label', null, 'Chips'),
          segmented({ items: MODES, value: form.mode, label: 'Chip strategy', onChange: setMode }),
          modeBox,
        ),
        ctl('dir'),
        h('div.row', null, extraBtn, h('span.small.muted', null, 'Any other solver flag')),
        field('Label', labelInput),
        h(
          'div.bt-cmd',
          null,
          h(
            'div.row',
            null,
            h('span.field-label', null, 'Command'),
            h('span.spacer'),
            h(
              'button.icon-btn',
              {
                type: 'button',
                title: 'Copy command',
                'aria-label': 'Copy command',
                onClick: () => cmdCode.textContent && copyText(cmdCode.textContent),
              },
              icon('copy', { size: 14 }),
            ),
          ),
          cmdCode,
          cmdWarn,
        ),
        runBtn,
      ),
    );
    paintMode();
    paintTo();
    onChanged();
  }

  function loadIntoForm(vals) {
    form = { values: { ...vals }, mode: modeOf(vals), label: '' };
    if (!(meta.seasons || []).includes(form.values.season)) form.values.season = meta.season;
    save();
    renderForm();
    toast('Settings loaded into the form', 'ok', { timeout: 2000 });
    formCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function initForm() {
    formCard.setBody(loading());
    try {
      const [m, fl] = await Promise.all([api.getMeta(), api.getFlags().catch((e) => ({ error: e }))]);
      if (!alive) return;
      meta = m || {};
      flagsData = fl?.error ? null : fl;
      F = Object.fromEntries((flagsData?.flags || []).map((f) => [f.dest, f]));
      const seasons = (meta.seasons || []).map(Number);
      const finished = seasons.filter((s) => s < meta.season).sort((a, b) => a - b);
      const saved = ctx.state.get(FORM_KEY);
      form =
        saved && seasons.includes(saved.values?.season)
          ? { ...saved, values: { ...saved.values } }
          : { values: { season: finished.at(-1) ?? meta.season ?? seasons.at(-1) }, mode: 'default', label: '' };
      renderForm();
      if (fl?.error) formCard.bodyEl.prepend(errorCallout(fl.error, { retry: initForm }));
    } catch (e) {
      if (alive) formCard.setBody(errorCallout(e, { retry: initForm }));
    }
  }

  function dispose() {
    alive = false;
    clearTimeout(pvTimer);
  }

  return { formCard, initForm, loadIntoForm, dispose };
}
