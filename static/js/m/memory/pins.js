// Memory pin construction, road rules, and the shared pin exports.

import * as E from '../../plan/engine.js';
import { COPY } from '../calls.js';
import { capsOf, cashOf, ids, isRoll, num, parseSpans, refusalKey } from './pin-windows.js';

export { barredAt, composePins, movedAt, pinConflicts, pinsDir } from './pin-composition.js';
export {
  SQUAD,
  capsOf,
  exactAt,
  ids,
  isExact,
  isRoll,
  kindOf,
  num,
  parseSpans,
  range,
  refusedMoves,
  rollKeeps,
  spanString,
} from './pin-windows.js';

export const EPS = 1e-6;
/** §7.8: a heal waits 600 ms after the gesture ends; a dirty plan is flushed 250 ms after the last change. One object
 *  so tests can shorten both. */
export const TIMING = { heal: 600, flush: 250 };
export const OFFERED_MAX = 24; // offered roads kept per roads version: a window's chips × GWs and some
// solves asked ahead (Memory.offer `values`, ahead.js presolve), kept per roads version: takes, Removes, open-sheet
// taps (PRESOLVE_MAX each), Undo views
export const SOLVED_MAX = 48;
export const LOCAL = (entry) => `fc:mem:${entry}`;
export const SEEN = (entry) => `fc:mem:seen:${entry}`;
export const EDIT = (entry) => `fc:mem:edit:${entry}`;
/** A team whose forgetting (forget) hasn't reached the server: its next load here starts as Reset plan leaves it. */
export const FORGET = (entry) => `fc:mem:forget:${entry}`;

export const nowS = () => Math.round(Date.now() / 1000);
export const clone = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));
export const weekAt = (road, gw) => (road?.weeks || []).find((w) => Number(w.gw) === Number(gw)) || null;
export const squadOf = (w) => [...ids(w?.xi), ...ids(w?.bench)];
/** A sorted id set as one string: equal keys, same squad. */
export const idsKey = (xs) =>
  ids(xs)
    .sort((a, b) => a - b)
    .join(',');
export const squadKey = (w) => idsKey(squadOf(w));
export const span = (gws) => COPY.span(gws);

/**
 * @typedef {{
 *   id?: string, kind?: string, label?: string, gw?: number|string,
 *   must?: string|(number|string)[][], excl?: string|(number|string)[][], max_hits?: number|string,
 *   hits?: Record<number, number>, chips?: Record<number, string>, cash?: number|string, at?: number|string,
 *   caps?: Record<number, number>, rolls?: number[], debts?: number[], frozen?: number[]
 * }} PinOptions
 */

/**
 * Check a pin and normalize its gameweek windows and numbers.
 * @template {object} Metadata
 * @param {PinOptions & Metadata} [options]
 */
export function makePin(options = /** @type {PinOptions & Metadata} */ ({})) {
  const {
    id,
    kind,
    label = '',
    gw = null,
    must = [],
    excl = [],
    max_hits = 0,
    hits,
    chips,
    cash,
    at,
    ...meta
  } = options;
  if (!id || !kind) throw new Error('a pin needs an id and a kind');
  /** @type {typeof meta & {id: string, kind: string, label: string, gw: number, must: number[][],
   * excl: number[][], max_hits: number, at: number, hits?: Record<number, number>,
   * chips?: Record<number, string>, cash?: number}} */
  const pin = {
    ...meta,
    id: String(id),
    kind,
    label,
    gw: num(gw),
    must: parseSpans(must),
    excl: parseSpans(excl),
    max_hits: num(max_hits) ?? 0,
    at: num(at) ?? nowS(),
  };
  if (hits && Object.keys(hits).length)
    pin.hits = Object.fromEntries(Object.entries(hits).map(([g, n]) => [String(Number(g)), num(n) ?? 0]));
  if (chips && Object.keys(chips).length) pin.chips = { ...chips };
  if (num(cash) !== null) pin.cash = num(cash);
  return pin;
}

/** The players a pin holds in (`must`) or keeps out (`excl`) at GW g: [id]. */
export const heldAt = (spans, g) =>
  parseSpans(spans || [])
    .filter(([, a, b]) => a <= g && g <= b)
    .map(([id]) => id);

/** Whether `pin` makes GW A something other than the road pin's GW-A squad: brings in someone it hasn't, keeps out
 *  someone it has, or rolls GW A (`owned`: the entry's squad) where that squad has moves. */
export function changesGwA(roadPin, pin, A, owned = null) {
  if (!roadPin || !pin) return false;
  const squad = new Set(heldAt(roadPin.must, A));
  if (isRoll(pin) && num(pin.gw) === A) return owned != null && idsKey([...squad]) !== idsKey(owned);
  return heldAt(pin.must, A).some((id) => !squad.has(id)) || heldAt(pin.excl, A).some((id) => squad.has(id));
}

/** The road pin once an ask remade GW A: its GW-A squad hold goes (a GW-A buy would make 16 must-haves), its other
 *  windows stay; its call is then not in force (Plan.taken.transfer null). */
export const yieldRoad = (rp, A) => ({
  ...rp,
  must: parseSpans(rp.must).filter(([, a, b]) => !(a === A && b === A)),
  yielded: true,
});

/**
 * The pins (oldest first) after an edit drops `drop` (ids, or a predicate) and then adds `add`, as Memory.removePin /
 * addPin makes it: a dropped road pin takes its `via` rules along, a locked one never goes; an added pin
 * replaces the one with its id and goes last; one that remakes GW A makes an unlocked road pin yield its GW-A hold
 * (yieldRoad; A: GW A, owned: the entry's squad). Also the values a solve sends before the edit is made
 * (Memory.values).
 */
export function pinsAfter(list = [], { add = [], drop = [] } = {}, A = null, owned = null) {
  const off = typeof drop === 'function' ? drop : (p) => drop.includes(p.id);
  const ink = (p) => p.id === 'road' && !!p.locked;
  const road = list.some((p) => p.id === 'road' && !ink(p) && off(p));
  let out = list.filter((p) => ink(p) || !(off(p) || (road && p.via)));
  for (const pin of add) {
    const rp = out.find((x) => x.id === 'road');
    const yields = A != null && !!rp && !rp.yielded && !rp.locked && changesGwA(rp, pin, A, owned);
    out = [...out.filter((x) => x.id !== pin.id).map((x) => (yields && x.id === 'road' ? yieldRoad(x, A) : x)), pin];
  }
  return out;
}

/** "g:n,…" (a road's values.max_hits_gw) → {g: n}. */
export const parseCaps = (spec) =>
  Object.fromEntries(
    String(spec ?? '')
      .split(',')
      .map((t) => t.trim().split(':').map(Number))
      .filter(([g, n]) => Number.isFinite(g) && Number.isFinite(n))
      .map(([g, n]) => [String(g), n]),
  );

/** The road you took for GW A (§7.7 "pins come from taken roads"): its own windows plus its GW-A squad for GW A. */
export function pinRoad(road, A, { key, label = '' } = /** @type {{key?: string, label?: string}} */ ({})) {
  const v = road?.values || {};
  /** @type {Record<number, string>} */
  const chips = {};
  for (const c of E.CHIPS) for (const g of [].concat(v[c] ?? []).map(String)) if (g !== '0' && Number(g)) chips[g] = c;
  return makePin({
    id: 'road',
    kind: 'road',
    key: key ?? road?.item ?? road?.key ?? null,
    label,
    gw: A,
    must: [...parseSpans(v.must_have || ''), ...squadOf(weekAt(road, A)).map((p) => [p, A, A])],
    excl: parseSpans(v.exclude || ''),
    max_hits: num(v.max_hits) ?? 0,
    hits: parseCaps(v.max_hits_gw),
    chips,
    cash: v.cash,
  });
}
/**
 * A road pin holds only its GW-A squad; every other window it carries (vetoes, the −4 road's hits, a chip, cash, a
 * later must-have) becomes a rule of its own marked `via` (the road's key): a chip, removable, back with the call when
 * another road is taken. end: the plan's last GW (an older road's window-wide hits become a −4 rule in each GW
 * A..end). → [road pin, ...rules]
 */
export function splitRoad(rp, A, end = A) {
  if (!rp) return [];
  // a frozen pin holds each frozen GW's squad and chip (pinFrozen); the rest it carries is split as any road pin's
  const F = rp.locked ? pinFrozen(rp, A) : [A];
  const last = F.at(-1);
  const holds = F.flatMap((g) => [...new Set(heldAt(rp.must, g))].map((p) => [p, g, g]));
  const hold = [...new Set(heldAt(rp.must, A))];
  const later = parseSpans(rp.must || [])
    .filter(([, a, b]) => !(a === b && F.includes(a)))
    .map(([id, a, b]) => [id, Math.max(a, last + 1), b])
    .filter(([, a, b]) => a <= b);
  const excl = parseSpans(rp.excl || []);
  const chips = Object.entries(rp.chips || {}).filter(([g, c]) => c && !(rp.locked && F.includes(Number(g))));
  // every cap it was solved under is a restriction of yours, Free only (0) too
  const caps = capsOf(rp, A, end);
  if (!later.length && !excl.length && !caps.length && !chips.length && rp.cash == null) return [rp];
  const via = String(rp.key ?? 'road');
  const kept = rp.locked
    ? Object.fromEntries(Object.entries(rp.chips || {}).filter(([g]) => F.includes(Number(g))))
    : {};
  const pin = { ...rp, must: holds, excl: [], max_hits: 0 };
  delete pin.hits;
  delete pin.chips;
  delete pin.cash;
  if (Object.keys(kept).length) pin.chips = kept;
  const byPlayer = (spans) => {
    const m = new Map();
    for (const sp of spans) (m.get(sp[0]) || m.set(sp[0], []).get(sp[0])).push(sp);
    return [...m];
  };
  const from = (spans) => Math.min(...spans.map(([, a]) => a));
  const rules = [
    ...byPlayer(excl).map(([id, sp]) =>
      makePin({ id: `out:${id}`, kind: 'veto', player: id, gw: from(sp), excl: sp, via }),
    ),
    ...byPlayer(later).map(([id, sp]) =>
      hold.includes(id)
        ? makePin({ id: `keep:${id}`, kind: 'keep', player: id, gw: from(sp), must: sp, via })
        : makePin({ id: `wish:${id}`, kind: 'wish', player: id, gw: from(sp), must: sp, via }),
    ),
    ...caps.map(([g, n]) => pinHits(n, g, { via })),
    ...chips.map(([g, c]) => pinChip(Number(g), c, { via })),
    ...(rp.cash != null ? [pinCash(rp.cash, { via })] : []),
  ];
  return [pin, ...rules];
}

/** A pin list whose road pin carries windows of its own: split (splitRoad), its rules after it, never replacing a pin
 *  of yours with the same id. */
export function splitItems(items, A, end) {
  const i = items.findIndex((p) => p.id === 'road');
  if (i < 0) return items;
  const [pin, ...rules] = splitRoad(items[i], A, end);
  if (!rules.length) return items;
  const have = new Set(items.map((p) => p.id));
  return [...items.slice(0, i), pin, ...rules.filter((r) => !have.has(r.id)), ...items.slice(i + 1)];
}

/** The GWs a frozen road pin holds (its `frozen`; an older document's lock: GW A alone), ascending. */
export const pinFrozen = (rp, A) =>
  !rp?.locked ? [] : Array.isArray(rp.frozen) && rp.frozen.length ? rp.frozen.map(Number).sort((a, b) => a - b) : [A];

export const pinWish = (id, gw, end, { label } = /** @type {{label?: string}} */ ({})) =>
  makePin({ id: `wish:${id}`, kind: 'wish', player: Number(id), label, gw, must: [[id, gw, end]] });
/** `funds` (a player id) marks a sale made so that buy fits (Ahead's "Do both"): its × takes that buy with it
 *  (ahead.removeMove). */
// (`week`: a take of a suggested move, its transfer binding its week alone, GW gw: the weeks after it are the solver's
// to plan, a re-buy of the sale or a sale of the buy among them; owner, 2026-11-02, "That week only": Murillo → Hill's
// take kept Murillo out to GW13, the solver's +2.0 plan buying him back in GW12, the plan after the take +1.0. Else
// from gw to `end`: a sale you set, "Sell Saka from GW9")
export const pinSell = (
  out,
  gw,
  end,
  {
    in: inn = null,
    label,
    funds = null,
    week = false,
  } = /** @type {{in?: number|string, label?: string, funds?: number|string, week?: boolean}} */ ({}),
) =>
  makePin({
    ...(num(funds) !== null ? { funds: num(funds) } : {}),
    id: `sell:${out}`,
    kind: 'sell',
    player: Number(out),
    in: num(inn),
    label,
    gw,
    excl: [[out, gw, week && inn != null ? gw : end]],
    must: inn == null ? [] : [[inn, gw, week ? gw : end]],
  });
export const pinSlide = (inn, out, g, A, end, { label } = /** @type {{label?: string}} */ ({})) =>
  makePin({
    id: `slide:${inn}`,
    kind: 'slide',
    player: Number(inn),
    out: Number(out),
    label,
    gw: g,
    must: [[inn, g, end], ...(g > A ? [[out, A, g - 1]] : [])],
    excl: [...(g > A ? [[inn, A, g - 1]] : []), [out, g, end]],
  });
/** A Keep or veto for GW g only (scope 'gw': window g..g, id '<kind>:<player>@<g>'), or from g to the end (scope 'all',
 *  the default: one per player). */
const scoped = (prefix, id, g, end, scope) =>
  scope === 'gw'
    ? { id: `${prefix}:${id}@${g}`, span: [[id, g, g]], scope }
    : { id: `${prefix}:${id}`, span: [[id, g, end]], scope: 'all' };
export function pinVeto(
  id,
  A,
  end,
  {
    label,
    kind = 'veto',
    scope = 'all',
    ...o
  } = /** @type {{label?: string, kind?: string, scope?: string, [metadata: string]: unknown}} */ ({}),
) {
  const s = scoped('out', id, A, end, scope);
  return makePin({ ...o, id: s.id, kind, scope: s.scope, player: Number(id), label, gw: A, excl: s.span });
}
export const pinNever = (id, A, end, o = {}) => pinVeto(id, A, end, { ...o, kind: 'never' });
export function pinRefusal(moves, gw, options = {}) {
  if (moves.length === 1) return pinNotFor(moves[0].out, moves[0].in, gw, options);
  return makePin({
    id: `notfor:${refusalKey(moves)}@${gw}`,
    kind: 'notfor',
    gw,
    moves: moves.map((m) => ({ out: Number(m.out), in: Number(m.in) })),
    ...options,
  });
}
export const pinNotFor = (
  out,
  inn,
  g,
  { label, ...o } = /** @type {{label?: string, [metadata: string]: unknown}} */ ({}),
) =>
  makePin({
    ...o,
    id: `notfor:${out}>${inn}@${g}`,
    kind: 'notfor',
    player: Number(inn),
    out: Number(out),
    label,
    gw: g,
  });
export function pinKeep(
  id,
  from,
  end,
  { label, scope = 'all', ...o } = /** @type {{label?: string, scope?: string, [metadata: string]: unknown}} */ ({}),
) {
  const s = scoped('keep', id, from, end, scope);
  return makePin({ ...o, id: s.id, kind: 'keep', scope: s.scope, player: Number(id), label, gw: from, must: s.span });
}
/** A rule's window in words: "GW6" (one GW), "all weeks" (start..end), "from GW8" (to the end), else "GW6–8". start /
 *  end: the plan's first and last GW. */
export function scopeOf(p, { start, end } = /** @type {{start?: number, end?: number}} */ ({})) {
  const w = [...parseSpans(p?.must || []), ...parseSpans(p?.excl || [])].filter(([id]) => id === Number(p?.player));
  if (!w.length) return '';
  const a = Math.min(...w.map(([, x]) => x)),
    b = Math.max(...w.map(([, , y]) => y));
  if (a !== b && end != null && b >= end) return start != null && a <= start ? 'all weeks' : `from GW${a}`;
  return COPY.range(a, b);
}
/** A chip in GW gw (null takes it out: composePins drops the GW). */
export const pinChip = (gw, chip, o = {}) =>
  makePin({ ...o, id: `chip:${gw}`, kind: 'chip', gw, chips: { [gw]: chip ?? 'none' } });
/** --cash in tenths (calls.cashTenths: £0.0m goes as £0.1m, rolling.py:592-593). */
export const pinCash = (tenths, o = {}) => makePin({ ...o, id: 'cash', kind: 'cash', cash: tenths });

const BANKED = new WeakMap();
/**
 * The engine base your plan starts GW A from: the entry's, with the bank your "Bank as FPL shows" rule plans from
 * (pinCash) when you set one. The one source of every bank the phone shows (ahead.baseOf) and of the drift's budget
 * check. Memoised per base and cash. → base
 */
export function withBank(base, pins) {
  const cash = cashOf(pins || []);
  if (!base || cash === null) return base;
  let by = BANKED.get(base);
  if (!by) {
    by = new Map();
    BANKED.set(base, by);
  }
  if (!by.has(cash)) by.set(cash, { ...base, bank: cash / 10 });
  return by.get(cash);
}
/** At most n hits in GW gw: sent as --max-hits-gw "gw:n". A restriction below the solver's default cap (meta.hit_cap; a
 *  GW with no rule takes it); 0 is no hit. Made by splitRoad and Ahead's forkValues. */
export const pinHits = (n, gw, o = {}) => makePin({ ...o, id: `hits:${gw}`, kind: 'hits', gw, hits: { [gw]: n } });

/** A road's week as squadInto reads it: gw → {squad, chip} | null. */
export const roadWeek = (road) => (x) => {
  const w = weekAt(road, x);
  return w ? { squad: squadOf(w), chip: w.chip ?? null } : null;
};

/** Whether `road` makes a transfer in GW g (more than n: a Roll keeping n moves of yours): its week buys or sells
 *  someone (a Road week's in / out are the solver's net moves against the squad going into g: team.py apply_solution),
 *  or a wildcard / free hit remakes it; a GW it doesn't plan counts. */
export function movesIn(road, g, n = 0) {
  const w = weekAt(road, g);
  return !w || w.chip === 'wc' || w.chip === 'fh' || ids(w.in).length > n || ids(w.out).length > n;
}

/** The squad going into GW g's moves on a plan: the week before's (a free hit's is thrown away after it: team.py:161,
 *  175), else GW A's own (`owned`: before GW A, or past the plan's weeks). weekOf(gw) → {squad, chip} | null; Ahead's
 *  plan view and plan memory read it by this one rule. */
export function squadInto(weekOf, g, A, owned = []) {
  for (let x = Number(g) - 1; x >= A; x--) {
    const w = weekOf(x);
    if (!w) return owned;
    if (w.chip !== 'fh') return w.squad;
  }
  return owned;
}

/**
 * "Roll GW g": no transfers in GW g, whatever earlier weeks do. Sent as values.no_buys_gw (planValues: --no-buys-gw),
 * so it holds no player and is never stale: an edit of an earlier week only changes who goes into g. composePins lists
 * g in `rolls` (and caps its hits at 0); a road keeps it when it moves nobody in g (movesIn). With k exact moves of
 * yours in GW g it caps the week at them (composePins' `caps`, values.max_buys_gw), k the most it keeps. Made by a
 * suggested plan's + (ahead.addPlan) and in a fork's solve (ahead.forkValues): owner, 2026-10-13, "Lock it, both
 * modes".
 */
export const pinRoll = (g, k = 0) =>
  makePin({ id: `roll:${g}`, kind: 'roll', gw: g, label: COPY.rollRule(g, k), ...(k > 0 ? { caps: { [g]: k } } : {}) });

/**
 * The pins a GW's plan hands to the next one once its deadline passes: your asks for later GWs, clipped to start at
 * the new GW. A Keep or veto of every week (scope 'all') runs to the new window's end; any other keeps its own end.
 * The road you took, its rules, cash and past chips stay behind.
 */
export function carryPins(prevDoc, A, end) {
  const out = [];
  for (const p of prevDoc?.accepted?.pins?.items || []) {
    if (p.kind === 'road' || p.kind === 'cash' || p.via) continue; // the call and the rules it came with stay
    const clip = (xs) =>
      parseSpans(xs || [])
        .map(([id, a, b]) => [id, Math.max(a, A), p.scope === 'all' ? end : Math.min(b, end)])
        .filter(([, a, b]) => a <= b);
    const chips = Object.fromEntries(Object.entries(p.chips || {}).filter(([g]) => Number(g) >= A && Number(g) <= end));
    const hits = Object.fromEntries(capsOf(p, A, end));
    const must = clip(p.must),
      excl = clip(p.excl);
    const roll = isRoll(p) && num(p.gw) >= A && num(p.gw) <= end;
    if (!roll && !must.length && !excl.length && !Object.keys(chips).length && !Object.keys(hits).length) continue;
    const { chips: _c, hits: _h, ...rest } = p;
    out.push({
      ...rest,
      must,
      excl,
      max_hits: 0,
      ...(Object.keys(chips).length ? { chips } : {}),
      ...(Object.keys(hits).length ? { hits } : {}),
      gw: p.gw === null ? null : Math.max(p.gw, A),
    });
  }
  return out;
}

export function matchesRefusedMoves(pairs, outs, ins) {
  return pairs.length === ins.length && pairs.every((m) => outs.includes(Number(m.out)) && ins.includes(Number(m.in)));
}

export function refusedRoad(token, week) {
  if (!week) return false;
  const body = token.slice(token.indexOf(':') + 1);
  const pairs = body
    .replace(/^=/, '')
    .split('+')
    .map((pair) => {
      const [out, inn] = pair.split(':').map(Number);
      return { out, in: inn };
    });
  const outs = ids(week.out),
    ins = ids(week.in);
  return body.startsWith('=')
    ? matchesRefusedMoves(pairs, outs, ins)
    : pairs.every((m) => outs.includes(m.out) && ins.includes(m.in));
}
