// Shared chip eligibility and plan comparison for preparations and rendered views.

import * as E from '../../plan/engine.js';
import { lineupFor } from '../../plan/engine/squad.js';
import { compare, solverWeeks } from './core.js';
import { chipPins } from './rule-views.js';

/** The GWs Chips… was opened on for the team on screen (app.js askChips): only their chip options are solved (chipPreps;
 *  owner, 2026-10-28). → [gw] */
export const chipsAsked = (ctx) => {
  const v = ctx.store?.get('chipsAt');
  return v && String(v.entry) === String(ctx.bundle?.entry?.id ?? ctx.store.get('entry')) ? v.gws : [];
};

/** A chip week's check is in: solved or failed, not still solving, and asked (a week nobody opened Chips… on reads
 *  `unasked`: chipsAsked; owner, 2026-10-28: no best week while the others are unsolved). */
export const chipSettled = (x) => x.state !== 'solving' && !x.unasked;

/**
 * Each chip's best GW of `gws` by at(chip, gw) when it gains: {chip: {chip, gw, delta, label, final, clear, runner,
 * next}}.
 * final: none of that chip's GWs is still solving (until then the best may move). clear: the best beats the runner-up
 * week (`next`, its gain `runner`; 0 and null when no other is solved) under the alternatives' verdict
 * (engine.verdictLabel(best − runner-up, noise) is not 'coin'): a "best week" inside the noise is no best week. The
 * gaps are the shown ones. Exported for the node tests.
 */
export function chipBests(at, gws, noise = 0) {
  const best = {};
  const gap = (x) => x.cmp.delta;
  for (const c of E.CHIPS) {
    const ready = gws.map((g) => ({ g, x: at(c, g) })).filter(({ x }) => x.state === 'ready');
    const top = ready.filter(({ x }) => x.cmp.delta > 0.05).sort((a, b) => b.x.cmp.delta - a.x.cmp.delta)[0];
    if (!top) continue;
    const next = ready.filter(({ g }) => g !== top.g).sort((a, b) => gap(b.x) - gap(a.x))[0] ?? null;
    const runner = next ? gap(next.x) : 0;
    const clear = E.verdictLabel(gap(top.x) - runner, noise) !== 'coin';
    best[c] = {
      chip: c,
      gw: top.g,
      delta: top.x.cmp.delta,
      label: top.x.cmp.label,
      runner,
      next: next?.g ?? null,
      clear,
      final: gws.every((g) => chipSettled(at(c, g))),
    };
  }
  return best;
}
/** The chips, in their order. */
export const CHIP_ROW = ['bb', 'tc', 'fh', 'wc'];
/** The first half's last GW (the bundle's meta.chip_half, else engine.HALF): chips refill after it. */
export const halfEnd = (P) => Number(P.b.meta?.chip_half ?? E.HALF);
/** A Free Hit or Wildcard week ('fh' | 'wc'), whose moves are the squad the chip makes, or null. */
export const squadWeek = (w) => (w?.chip === 'fh' || w?.chip === 'wc' ? w.chip : null);
/** The same lineup and transfers without GW g's scoring chip. A squad chip needs a solved reference instead. */
export function withoutScoringChip(P, g) {
  return {
    weeks: P.weeks.map((w) => {
      if (w.gw !== g || !['bb', 'tc'].includes(w.chip)) return w;
      const without = { ...w, chip: null };
      return { ...without, points: E.weekPoints(without, P.L.xp) };
    }),
  };
}
/** Preserve planned lineups and hits. Beyond the editable weeks each side rolls its permanent squad. */
export function chipCompare(ctx, P, g, candidate, reference) {
  const gws = solverWeeks(P, g);
  const window = (road) => {
    if (!road?.weeks?.length) return null;
    const squad = road.weeks.findLast((w) => w.gw <= P.end && w.chip !== 'fh')?.squad ?? P.owned;
    const weeks = [];
    for (const gw of gws) {
      const planned = road.weeks.find((w) => w.gw === gw);
      if (planned) weeks.push(planned);
      else if (gw > P.end) weeks.push({ gw, ...lineupFor(P.L, gw, squad, null, null, []) });
      else return null;
    }
    return { weeks };
  };
  const a = window(candidate),
    b = window(reference);
  return gws.length && a && b ? compare(ctx, a, b) : null;
}
/** The GW your plan plays chip c in (its road's, else a chip pin of yours), or null; with `g`, the one in g's half
 *  other than g (a chip is one per half). */
export const plannedAt = (P, c, g = null) => {
  const half = halfEnd(P);
  const ok = (x) => g == null || (x !== g && x <= half === g <= half);
  const k = [...P.weeks.filter((x) => x.chip === c), ...chipPins(P).filter((x) => x.chip === c)]
    .map((x) => Number(x.gw))
    .find(ok);
  return k ?? null;
};
/** Whether a tap may plan chip c for GW g beside your other chips (engine.canUseChip: one left in g's half, not planned
 *  in another GW of it; the same chip elsewhere moves, chipEdit) → {ok, reason}. */
export const chipCheck = (ctx, P, c, g) =>
  E.canUseChip({
    base: ctx.data.base,
    gw: g,
    chip: c,
    draft: {
      chips: Object.fromEntries(
        chipPins(P)
          .filter((x) => x.gw !== g && x.chip !== c)
          .map((x) => [x.gw, x.chip]),
      ),
    },
  });
