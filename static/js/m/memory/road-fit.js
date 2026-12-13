// Validate and reuse solved roads against the planner's current constraints.

import * as E from '../../plan/engine.js';
import { hitBook } from '../calls.js';
import { composePins, ids, isRoll, movesIn, num, parseCaps, refusedRoad, squadOf, weekAt } from './pins.js';

/** A road's hit cap per GW of `gws` as solved: {gw: cap} (values.max_hits, or the round's values.max_hits_gw); null
 *  where it sent none (the solver's default cap). */
export function roadCaps(v, gws) {
  const own = parseCaps(v?.max_hits_gw);
  return Object.fromEntries(gws.map((g) => [g, num(own[g]) ?? num(v?.max_hits)]));
}

/**
 * The weeks of a solved road whose hits are not the planner's own call under the caps it was solved under (roadCaps; a
 * GW with none takes the solver's default cap): more hits than the caps allow, or a hit they allow that the planner
 * never priced (its objective has no hit term there) → [{gw, hits, cap (null: the default), allowed (the caps cover
 * the hits: only the pricing is off), ft (free transfers its result counts there), buys, cause, from}], said plainly
 * wherever its GW is. cause 'relief': the planner priced the hit itself (rolling._solve_relief); 'moved': the planner
 * took the hit in another GW (from: [{gw, hits}], calls.hitBook) and kept this week's free transfer, while FPL's order
 * books it here; else null. gws: the GWs to read (default: the road's). [] for a road without its solve values.
 */
export function forcedHits(road, gws = (road?.weeks || []).map((w) => Number(w.gw))) {
  if (!road?.values || !road.weeks?.length) return [];
  const caps = roadCaps(road.values, gws);
  const book = new Map((hitBook(road) || []).map((b) => [b.gw, b]));
  const relief = road.planner ? !!road.planner.relief : true; // a road stored before planner: any priced week over its cap
  return road.weeks
    .filter((w) => {
      const g = Number(w.gw),
        n = num(w.hits) ?? 0;
      return gws.includes(g) && n > 0 && (n > (caps[g] ?? Infinity) || (book.get(g)?.unpriced ?? 0) > 0);
    })
    .map((w) => {
      const g = Number(w.gw),
        cap = caps[g] ?? null,
        b = book.get(g);
      const cause = b?.from.length && !b.unpriced ? 'moved' : relief && b?.lp > 0 ? 'relief' : null;
      return {
        gw: g,
        hits: num(w.hits),
        cap,
        allowed: cap === null || num(w.hits) <= cap,
        ft: num(w.ft_avail),
        buys: ids(w.in).length,
        cause,
        from: b?.from ?? [],
      };
    });
}

export const sigOf = (c) =>
  `${c.must_have}|${c.exclude}|${JSON.stringify(c.hits)}|${JSON.stringify(c.chips)}|${c.cash}${c.lookahead != null ? `|lookahead:${c.lookahead}` : ''}${c.hitCost != null ? `|hitCost:${c.hitCost}` : ''}${c.not_for ? `|notfor:${c.not_for}` : ''}${c.rolls.length ? `|roll:${c.rolls.join(',')}` : ''}${Object.keys(c.caps ?? {}).length ? `|cap:${JSON.stringify(c.caps)}` : ''}`;

const chipRounds = (v, chip) =>
  []
    .concat(v?.[chip] ?? [])
    .map(String)
    .filter((g) => g !== '0')
    .sort()
    .join(',');

/** "7,8" (a road's values.no_buys_gw) → [7, 8]. */
const parseRolls = (spec) =>
  String(spec ?? '')
    .split(',')
    .map((t) => Number(t.trim()))
    .filter((g) => Number.isInteger(g) && g > 0);

/**
 * Whether `road` is your plan without a solve: solved for the same GWs, hits, chips and cash, under windows and Rolls
 * all among yours, and its squads keep all of yours (and make no transfer in a GW you roll: movesIn); then it is
 * optimal for yours too.
 */
export function roadFits(road, c, gws) {
  const v = road?.values;
  if (!v || !road.weeks?.length || !sameOptions(v, c, gws, road)) return false;
  const own = ownPins(v, gws);
  for (const [id, byGw] of own.cells)
    for (const [g, { want }] of byGw) if (c.cells.get(id)?.get(g)?.want !== want) return false;
  if (parseRolls(v.no_buys_gw).some((g) => !c.rolls.includes(g)) || c.rolls.some((g) => movesIn(road, g))) return false;
  // a week capped at your moves (holdOf): the road makes no more there and was solved under no cap we lack
  const buysAt = (g) => {
    const w = weekAt(road, g);
    return w ? ids(w.in).length : 0;
  };
  if (Object.entries(c.caps ?? {}).some(([g, n]) => buysAt(Number(g)) > n)) return false;
  if (
    String(v.max_buys_gw ?? '')
      .split(',')
      .filter(Boolean)
      .some((t) => {
        const [g, n] = t.split(':').map(Number);
        return !(c.caps?.[g] <= n);
      })
  )
    return false;
  // a road solved letting a week's bank go below 0 (debt_gw, holdOf) is short there only where your plan lets it be
  if (parseRolls(v.debt_gw).some((g) => !c.debts?.includes(g) && (num(weekAt(road, g)?.bank) ?? 0) < -1e-9))
    return false;
  // a road solved refusing a transfer you don't refuse, or making one you do
  const refused = c.notFor ?? [];
  if (
    String(v.not_for ?? '')
      .split(',')
      .filter(Boolean)
      .some((t) => !refused.includes(t))
  )
    return false;
  if (refused.some((t) => refusedRoad(t, weekAt(road, Number(t.split(':')[0]))))) return false;
  return brokenCells(road, c).length === 0;
}

/** A road's own rules, its solve values' --must-have / --exclude, composed over GWs `gws` (once per values). */
export const ownPins = (v, gws) => {
  const solved = solvedFor(v, gws);
  solved.own ??= composePins([{ id: 'road', must: v.must_have || '', excl: v.exclude || '' }], {
    from: gws[0],
    to: gws.at(-1),
  });
  return solved.own;
};

/** The cells of composed pins `c` (composePins) a road's squads break: [{id, gw, want, pin}] (a player kept out
 *  that it has, or held in that it hasn't, or a GW it doesn't plan). */
export function brokenCells(road, c) {
  const out = [];
  for (const [id, byGw] of c.cells) {
    for (const [g, { want, pin }] of byGw) {
      const w = weekAt(road, g);
      if (!w || squadOf(w).includes(id) !== (want === 'in')) out.push({ id, gw: g, want, pin });
    }
  }
  return out;
}

/** The pins (of `list`) a road ignores over GW from..to: a cell it breaks (brokenCells) or a chip it doesn't play where
 *  the pin plans one. Hits and cash allow, never require: never broken. A Roll is broken by a road that makes a
 *  transfer there (movesIn), or more than the moves of yours it keeps. */
export function rulesBroken(road, list = [], { from, to } = /** @type {{from?: number, to?: number}} */ ({})) {
  const c = composePins(list, { from, to });
  const ids0 = new Set(brokenCells(road, c).map((x) => x.pin));
  for (const p of list) {
    const rg = num(p.gw);
    if (isRoll(p) && rg !== null && rg >= from && rg <= to && movesIn(road, rg, c.caps[rg] ?? 0)) ids0.add(p.id);
    // the hold's own rolled and capped weeks (holdOf; the drift counts the hold among your rules)
    const inside = (g) => Number(g) >= from && Number(g) <= to;
    if (!isRoll(p)) for (const g of p.rolls || []) if (inside(g) && movesIn(road, Number(g))) ids0.add(p.id);
    if (!isRoll(p))
      for (const [g, n] of Object.entries(p.caps || {}))
        if (inside(g) && movesIn(road, Number(g), Number(n))) ids0.add(p.id);
    for (const [g, chip] of Object.entries(p.chips || {})) {
      if (Number(g) < from || Number(g) > to) continue;
      const has = weekAt(road, g)?.chip ?? null;
      if (chip === 'none' ? has !== null : has !== chip) ids0.add(p.id);
    }
  }
  return list.filter((p) => ids0.has(p.id));
}

/** The solved road that is your plan (roadFits): the model's plan (memory model) first, then one of `also` (roads
 *  this page solved: Memory.offer); null when it needs a solve. */
export function findRoad(model, c, gws, also = []) {
  // the model's part, once per road and what the pins ask (sigOf: all roadFits reads): an edit's replan and the plan
  // view's options road ask the same
  let by = MODEL_FIT.get(model ?? MODEL_FIT);
  if (!by) {
    by = new Map();
    MODEL_FIT.set(model ?? MODEL_FIT, by);
  }
  const k = `${gws.join(',')}#${sigOf(c)}`;
  if (!by.has(k)) by.set(k, model?.weeks?.length && roadFits(model, c, gws) ? model : null);
  return by.get(k) ?? also.filter((r) => r?.weeks?.length).find((r) => roadFits(r, c, gws)) ?? null;
}
const MODEL_FIT = new WeakMap();

/** Whether a road was solved (values v) for the same GWs and the same options as composed pins c: hit caps per GW,
 *  chips, cash (what a plan may do, as against the windows that hold it in). */
function sameOptions(v, c, gws, road = null) {
  if ((v.lookahead ?? null) !== (c.lookahead ?? null)) return false;
  if ((v.hit_cost ?? null) !== (c.hitCost ?? null)) return false;
  if (num(v.from_r) !== gws[0] || num(v.w) !== gws.length) return false;
  const { caps, chips } = solvedFor(v, gws);
  // the same cap per GW: a rule's, or none (the solver's default) on both sides; or a tighter cap of yours the road's
  // week keeps anyway (no more hits there)
  const capFits = (g) => {
    const mine = c.hits[g] ?? null,
      its = caps[g];
    if (mine === its) return true;
    const hits = num(weekAt(road, g)?.hits);
    return mine !== null && (its === null || mine < its) && hits !== null && hits <= mine;
  };
  if (!gws.every(capFits) || (num(v.cash) ?? null) !== c.cash) return false;
  const want = chipsAsked(c);
  return E.CHIPS.every((chip) => chips[chip] === want[chip]);
}
/** What a road was solved for over `gws`, read once per its solve values (findRoad reads every bundle road per edit):
 *  hit caps (roadCaps), each chip's rounds (chipRounds) and, once asked, its own windows composed (roadFits). */
const SOLVED_FOR = new WeakMap();
function solvedFor(v, gws) {
  const k = gws.join(',');
  let by = SOLVED_FOR.get(v);
  if (!by) {
    by = new Map();
    SOLVED_FOR.set(v, by);
  }
  if (!by.has(k))
    by.set(k, {
      caps: roadCaps(v, gws),
      chips: Object.fromEntries(E.CHIPS.map((chip) => [chip, chipRounds(v, chip)])),
      own: null,
    });
  return by.get(k);
}
/** Composed pins' chips as chipRounds writes a road's: {chip: "7,9"}, once per composition. */
const CHIPS_ASKED = new WeakMap();
function chipsAsked(c) {
  if (!CHIPS_ASKED.has(c))
    CHIPS_ASKED.set(
      c,
      Object.fromEntries(
        E.CHIPS.map((chip) => [
          chip,
          Object.entries(c.chips)
            .filter(([, x]) => x === chip)
            .map(([g]) => g)
            .sort()
            .join(','),
        ]),
      ),
    );
  return CHIPS_ASKED.get(c);
}
