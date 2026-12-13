// Render the mobile plan settings and own their sheet subscriptions.

import { settingLabel } from '../../ui.js';
import { COPY, horizonFeature } from '../calls.js';
import { plan, hitsChoices, setHitsMaxWithUndo, presolveTaps, stopAhead } from '../ahead.js';

/** The plan's settings into `planSec` (the Settings sheet's): Most hits per GW, Plan ahead and Solver gap; its other Hits choices
 *  solved ahead while it shows (owner `offs`). → paintPlan */
function planSettings(ctx, planSec, offs) {
  const { h, fill } = ctx.ui;
  function paintPlan() {
    const P = plan(ctx);
    // no plan of the length picked (none solved yet: under a data job, or while it solves): Plan ahead stays, the way
    // back to one that has
    const reach = P?.reach ?? ctx.data?.reach;
    if (!P) {
      fill(
        planSec,
        ...(reach?.length
          ? [h('h3', null, 'Plan'), hitCostCtl(), weeksCtl(reach, true), lookaheadCtl(), ...gapCtl()]
          : []),
        ...switches(),
      );
      return;
    }
    const { at, choices } = hitsChoices(P);
    fill(
      planSec,
      h('h3', null, 'Plan'),
      choiceCtl('hits', COPY.hitsHead, COPY.hitsNote, at, choices, (n) => setHitsMaxWithUndo(ctx, n), !P.editable),
      hitCostCtl(),
      weeksCtl(reach, P.editable),
      lookaheadCtl(),
      ...gapCtl(),
      ...switches(),
    );
    // its taps solved ahead while it is open (presolveTaps; owner, 2026-10-26): each other Hits choice
    if (P.editable) {
      presolveTaps(
        ctx,
        choices.filter(([n]) => n !== at).map(([n]) => ({ kind: 'hits', run: () => setHitsMaxWithUndo(ctx, n) })),
        { sig: `${at}`, owner: offs },
      );
    }
  }
  /** Plan ahead: 1 week to the longest plan's (the bundle's reach), the one asked for checked (ctx.weeks: a locked pick
   *  falls back to the longest unlocked), a locked length (meta.locked) off with a line why. A pick re-plans at once
   *  (ctx.setWeeks). */
  function weeksCtl(reach, editable) {
    const locked = ctx.bundle?.meta?.locked || [];
    const ns = reach.map((_, k) => k + 1),
      at = ctx.weeks();
    const off = (n) => n > 1 && locked.includes(horizonFeature(n));
    return choiceCtl(
      'weeks',
      `${COPY.aheadHead} (weeks)`,
      [COPY.aheadNote, ns.some(off) ? h('span.y-weeks-lock', null, ' ', COPY.aheadLocked) : null],
      at,
      ns.map((n) => [n, String(n), off(n), COPY.aheadSeg(n)]),
      (n) => {
        ctx.setWeeks(n);
        paintPlan();
      },
      !editable,
    );
  }
  function lookaheadCtl() {
    const standard = ctx.bundle?.meta?.lookahead ?? 4;
    const build = ctx.bundle?.guest ? ctx.store.get('guestBuild') : null;
    return choiceCtl(
      'lookahead',
      'Solver lookahead (--w)',
      build?.pending
        ? 'Rebuilding your starting squad…'
        : build?.error ||
            (ctx.bundle?.guest
              ? 'Changing this rebuilds your starting squad. Plan ahead sets how many gameweeks you can browse.'
              : 'Weeks the solver considers for each decision. Plan ahead sets how many gameweeks you can browse.'),
      ctx.data?.lookahead ?? standard,
      [1, 2, 3, 4, 5, 6, 7].map((n) => [n, String(n)]),
      (n) => ctx.setSolverOption('lookahead', n === standard ? null : n),
      !!build?.pending,
    );
  }
  function hitCostCtl() {
    const standard = ctx.bundle?.meta?.hit_cost ?? ctx.engine.HIT_COST;
    const choices = [...new Set([0, 2, standard, 6, 8])].sort((a, b) => a - b);
    return choiceCtl(
      'hit-cost',
      'Hit cost',
      'Points the solver charges for each transfer hit (--hit-cost). FPL deducts 4 points per hit.',
      ctx.data?.hitCost ?? standard,
      choices.map((n) => [n, String(n)]),
      (n) => ctx.setSolverOption('hitCost', n === standard ? null : n),
    );
  }
  function gapCtl() {
    const at = ctx.gap();
    return ['now', 'later'].map((k) =>
      choiceCtl(
        `gap-${k}`,
        k === 'later' ? 'Later GW gap' : 'This GW gap',
        `${COPY.gapHead(k === 'later')}. ${COPY.gapNote}`,
        GAPS.includes(at[k]) ? at[k] : GAPS[0],
        GAPS.map((g) => [g, COPY.gapSeg(g)]),
        (g) => ctx.setGap({ [k]: g }),
      ),
    );
  }
  function choiceCtl(key, title, note, at, choices, set, disabled = false) {
    const id = `y-${key}-l`;
    const control = ctx.ui.roving(
      h(
        `div.m-seg.y-${key}`,
        {
          role: 'radiogroup',
          class: { 'y-numeric': typeof at === 'number' },
          'aria-labelledby': id,
          style: {
            '--n': choices.length,
            '--i': Math.max(
              0,
              choices.findIndex(([value]) => value === at),
            ),
          },
        },
        h('span.m-seg-thumb'),
        choices.map(([value, label, locked, name]) =>
          h(
            'button',
            {
              type: 'button',
              role: 'radio',
              'aria-label': name && (locked ? `${name}, locked` : name),
              'aria-checked': String(value === at),
              dataset: { [key.replace(/-.*/, '')]: value == null ? 'system' : String(Number(value)) },
              disabled: disabled || locked,
              onClick: () => {
                if (value !== at) set(value);
              },
            },
            locked ? ctx.ui.icon('lock', { size: 10 }) : null,
            label,
          ),
        ),
      ),
      { pick: (button) => button.click() },
    );
    return settingLabel('span.ah-optl', id, title, note, control);
  }
  function switches() {
    return [
      switchCtl('presolve', COPY.presolveHead, COPY.presolveNote, ctx.presolveOn(), (on) => {
        ctx.setPresolve(on);
        if (!on) stopAhead();
      }),
      switchCtl('scaling', 'Scale predicted points', 'Uses past FPL points when on.', ctx.api.scalingOn(), (on) => {
        if (ctx.api.setScaling(on)) location.reload();
      }),
      choiceCtl(
        'theme',
        'Theme',
        'System follows the light or dark appearance on this device.',
        ctx.store.get('darkMode') ?? null,
        [
          [null, 'System'],
          [false, 'Light'],
          [true, 'Dark'],
        ],
        (dark) => {
          ctx.store.set('darkMode', dark);
          paintPlan();
        },
      ),
      ctx.kits.kitSourceRow({ grouped: true }),
    ];
  }
  function switchCtl(key, title, note, at, set) {
    return choiceCtl(
      key,
      title,
      note,
      at,
      [false, true].map((on) => [on, COPY.presolveSeg(on)]),
      (on) => {
        set(on);
        paintPlan();
      },
    );
  }
  return paintPlan;
}
// (Settings → Solver gap's choices: api/mobile_rules.py GAP_MAX the largest)
const GAPS = [0, 0.001, 0.002, 0.005, 0.01];

/** Settings (Ahead's header gear; owner, 2026-10-29): the plan's settings (planSettings), painted again as the plan and
 *  its memory change. */
export function settingsSheet(ctx) {
  const offs = [];
  return ctx.sheets.open({
    title: COPY.settingsTitle,
    detent: 'large',
    label: COPY.settingsTitle,
    onClose: () => {
      offs.forEach((f) => {
        f();
      });
      presolveTaps(ctx, null, { owner: offs });
    },
    build(body) {
      const planSec = ctx.ui.h('div.m-sec');
      const paintPlan = planSettings(ctx, planSec, offs);
      body.append(
        planSec,
        ctx.ui.h(
          'button.m-secondary',
          {
            type: 'button',
            onClick: () => {
              ctx.resetSettings();
              stopAhead();
              paintPlan();
              ctx.ui.toast('Settings reset to defaults');
            },
          },
          'Reset to defaults',
        ),
      );
      paintPlan();
      offs.push(
        ctx.store.on('data', paintPlan),
        ctx.store.on('memory', paintPlan),
        ctx.store.on('guestBuild', paintPlan),
      );
    },
  });
}
