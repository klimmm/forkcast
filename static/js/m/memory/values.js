// memory.js: the default plan, values and roads

import * as E from '../../plan/engine.js';
import { COPY, hitCap } from '../calls.js';
import {
  capsOf,
  composePins,
  parseSpans,
  spanString,
  heldAt,
  ids,
  idsKey,
  isExact,
  isRoll,
  kindOf,
  makePin,
  movedAt,
  num,
  pinFrozen,
  range,
  squadKey,
  weekAt,
} from './pins.js';
import { brokenCells, ownPins } from './road-fit.js';

export { brokenCells, findRoad, forcedHits, roadCaps, roadFits, rulesBroken } from './road-fit.js';

export { ruleText } from './rule-text.js';

// ================================================================ the default plan: your team, no transfers

/**
 * "No transfers unless you add them" (owner, 2026-10-08): the pin 'hold' derived from your pins `list` (never stored;
 * Memory puts it first while the plan holds, accepted.hold). Over GW A..end, the squad going into each GW known from
 * yours:
 *   · no pin of yours moves anyone (movedAt): rolled (values.no_buys_gw);
 *   · all moves exact ones of yours: holds the squad they make (15 must-haves);
 * · your moves plus a sale whose buy the plan picks (Replace's "Let Forkcast choose"): holds the rest of the squad,
 * the planner choosing only that buy (buys capped at your moves); after it the squad is the solve's;
 * · another ask moves someone (a Wish, a veto of a player you have) or a hits rule lifts the hold: the planner's week;
 * after it the squad is unknown, so a later week of exact moves is the planner's too (under no hit: hits 0);
 * · a Wildcard or Free Hit week is the chip's (a Free Hit's squad is thrown away: the squad after it stays known); a
 * Roll keeps its own.
 * From the first week of your exact moves on, each week the hold makes may leave the bank below 0 (`debts`,
 * values.debt_gw: --debt-gw), as FPL lets a draft stand short of money until confirmed (owner, 2026-10-28); a week the
 * planner plans pays it back. Every plan under it is the solver's (replan). → {pin (or null: nothing to hold)}
 */
export function holdOf(
  list = [],
  { A, end, owned = [] } = /** @type {{A?: number, end?: number, owned?: (string|number)[]}} */ ({}),
) {
  const user = (list || []).filter((p) => p && p.id !== 'hold' && !p.awaitingBuyer);
  const c = composePins(user, { from: A, to: end });
  const rp = user.find((p) => p.id === 'road' && p.locked);
  const frozen = rp ? pinFrozen(rp, A) : [];
  let squad = ids(owned),
    known = true;
  const rolls = [],
    must = [],
    excl = [],
    hits = /** @type {Record<number, number>} */ ({}),
    caps = /** @type {Record<number, number>} */ ({}),
    debts = [];
  // owes: a week of your exact moves came before (debts)
  let owes = false;
  const owe = (g) => {
    if (owes) debts.push(g);
  };
  for (const g of range(A, end)) {
    const chip = c.chips[g];
    if (frozen.includes(g)) {
      // a frozen week (an older document's) holds its own squad; one that makes no transfer is a rolled week too
      const held = heldAt(rp.must, g);
      if (known && idsKey(held) === idsKey(squad)) rolls.push(g);
      squad = held;
      known = true;
      owe(g);
      continue;
    }
    if (chip === 'wc') {
      known = false;
      continue;
    }
    if (chip === 'fh') continue;
    if (c.rolls.includes(g)) {
      owe(g);
      continue;
    } // your Roll: no transfer there
    const free = user.some(
      (p) =>
        kindOf(p) === 'hits' &&
        Object.keys(p.hits || {})
          .map(Number)
          .includes(g),
    );
    // an exact move of yours moves someone in its own GW only (its "still yours in g − 1" is the week before's, not a
    // move there)
    const moving = known
      ? user.filter(
          (p) =>
            !['road', 'chip', 'cash', 'hits', 'roll'].includes(kindOf(p)) &&
            (!isExact(p) || num(p.gw) === g) &&
            movedAt(p, g, squad).length,
        )
      : user.filter((p) => ['sell', 'slide', 'wish'].includes(kindOf(p)) && num(p.gw) === g);
    if (!free && !moving.length) {
      rolls.push(g);
      owe(g);
      continue;
    }
    if (!free && known && moving.every(isExact)) {
      const outs = new Set(moving.map((p) => Number(kindOf(p) === 'slide' ? p.out : p.player)));
      const ins = moving.map((p) => Number(kindOf(p) === 'slide' ? p.player : p.in));
      squad = [...squad.filter((x) => !outs.has(x)), ...ins.filter((x) => !squad.includes(x))];
      must.push(...squad.map((x) => [x, g, g]));
      owes = true;
      owe(g);
      continue;
    }
    // a sale of yours whose buy Forkcast picks (Replace's "Let Forkcast choose", ahead.sellAny; owner, 2026-10-13),
    // with any exact moves that week: the rest of the squad stays (must-haves) and buys are capped at your moves
    // (--max-buys-gw), so the planner picks only that buy; the squad after it is the solve's
    const open = (p) => kindOf(p) === 'sell' && p.in == null;
    if (!free && known && moving.some(open) && moving.every((p) => isExact(p) || open(p))) {
      const outs = new Set(moving.map((p) => Number(kindOf(p) === 'slide' ? p.out : p.player)));
      const ins = moving.filter(isExact).map((p) => Number(kindOf(p) === 'slide' ? p.player : p.in));
      must.push(
        ...[...squad.filter((x) => !outs.has(x)), ...ins.filter((x) => !squad.includes(x))].map((x) => [x, g, g]),
      );
      caps[g] = moving.length;
      known = false;
      continue;
    }
    // a week of your exact moves after a week the planner chose (squad unknown): those moves, in that week only: each
    // sale kept until then, each buy not made before, buys capped at your moves (--max-buys-gw). Its squad stays
    // unknown.
    if (!free && !known && moving.length && moving.every(isExact)) {
      for (const p of moving) {
        const o = Number(kindOf(p) === 'slide' ? p.out : p.player),
          i = Number(kindOf(p) === 'slide' ? p.player : p.in);
        if (g > A) {
          must.push([o, ids(owned).includes(o) ? A : g - 1, g - 1]);
          excl.push([i, A, g - 1]);
        }
      }
      caps[g] = moving.length;
      owes = true;
      owe(g);
      continue;
    }
    // the planner's week: its squad is the solve's
    if (!free && !known) hits[g] = 0;
    known = false;
  }
  if (!rolls.length && !must.length && !excl.length && !Object.keys(hits).length && !Object.keys(caps).length)
    return { pin: null };
  const pin = makePin({
    id: 'hold',
    kind: 'hold',
    label: 'No transfers unless you add them',
    gw: A,
    must,
    excl,
    hits,
    rolls,
    ...(Object.keys(caps).length ? { caps } : {}),
    ...(debts.length ? { debts } : {}),
  });
  return { pin };
}

/** GW g's lineup as a solve has it for squad `sq` under `chip`: the first of solved `roads` whose week g holds the same
 *  15 and chip → {xi, bench, captain, vice} | null (ahead.js asTaken). */
export function solvedLineup(roads, g, sq, chip) {
  const k = idsKey(sq);
  const w = roads
    .filter((r) => r?.weeks?.length)
    .map((r) => weekAt(r, g))
    .find((x) => x && squadKey(x) === k && (x.chip ?? null) === chip);
  return w ? { xi: ids(w.xi), bench: ids(w.bench), captain: num(w.captain), vice: num(w.vice) } : null;
}

// ================================================================ values and roads

/**
 * engine.solveValues for your pins over the planned GWs (api/mobile.py clean_values whitelists them): the base values
 * (chip defaults '0'), your hit caps per GW where they restrict (--max-hits-gw; elsewhere the solver's
 * default cap, hitCap of the model's plan), your chips through a draft (setChip), your windows, your Rolls (no_buys_gw "7,8"), the
 * weeks whose bank may go below 0 (debt_gw "9,10": the hold's) and cash. A Wildcard or Free Hit week sends neither
 * hits cap nor Roll.
 */
/** The first plan's values, the solver's best with no rule of yours: GW A alone under the hold (planDefault 'hold', the
 *  app's), as every other solve its own week. The card reads it, each later week solves its own plan, and GW11-13 were
 *  three more solves in a row the first card waited on: 10.5 s against 3.65 s, the same transfer (owner, 2026-11-05, "why
 *  these solved"). */
export const firstPlanValues = (cctx, planDefault = 'hold') => {
  const values = planValues(cctx, []);
  return planDefault === 'hold' ? { ...values, to: values.from_r } : values;
};
/** Excludes `spec` ("id@a-b,…") less the weeks no rule could ever put him in: a player you don't have, in a week that
 *  every week from the plan's first, `from`, up to it makes no buy (rolled: --no-buys-gw), is not in your squad there
 *  whatever the solver does, so "not him" those weeks binds nothing; the span starts at the first week that can buy.
 *  owner, 2026-11-09: GW13's swap of Muharemović → Murillo solved with "not Murillo GW11-12" under no buys in
 *  GW11-12 ("if not buys in gw11-12 how it will buy murillo"). → the excludes left ('' none) */
export function unbuyableDropped(spec, rolls, from, squad = []) {
  if (!spec) return '';
  const owned = new Set(ids((squad || []).map((s) => s?.id ?? s))),
    rolled = new Set(ids(rolls));
  let free = from;
  while (rolled.has(free)) free++;
  return spanString(
    parseSpans(spec)
      .map(([id, a, b]) => [id, owned.has(id) ? a : Math.max(a, free), b])
      .filter(([, a, b]) => a <= b),
  );
}
/** The hold's weeks that may leave the bank below 0 (composePins' debts) where your exact moves up to each (its for_gw)
 *  leave it short: your bank (a cash rule's, else the team's), each sale's price in, each buy's out. → [gw] */
function shortWeeks(cctx, c) {
  if (!c.debts.length) return [];
  const L = E.playerLookup({ base: cctx.base, players: cctx.players });
  const moves = String(c.for_gw ?? '')
    .split(',')
    .filter(Boolean)
    .map((t) => t.split(':').map(Number));
  let bank = c.cash != null ? Number(c.cash) / 10 : Number(cctx.base?.bank ?? 0);
  const short = new Set();
  for (const g of cctx.gws) {
    for (const [x, out, inn] of moves)
      if (x === g) bank += (L.sellT(out) ?? L.priceT(out) ?? 0) / 10 - (L.price(inn) ?? 0);
    if (bank < -1e-9) short.add(g);
  }
  return c.debts.filter((g) => short.has(Number(g)));
}
export function planValues(cctx, list) {
  const gws = cctx.gws;
  const c = composePins(list, { from: gws[0], to: gws.at(-1) });
  let draft = E.createDraft({ name: 'Your plan' });
  for (const [g, chip] of Object.entries(c.chips)) draft = E.setChip(draft, Number(g), chip);
  const { values } = E.solveValues({
    base: cctx.base,
    draft,
    horizon: gws,
    maxHitsGw: /** @type {Record<number, number>} */ (c.hits),
    hitCap: hitCap(cctx.model),
    chipDefaults: cctx.meta?.chip_defaults,
    players: cctx.players,
  });
  if (c.sent_must) values.must_have = c.sent_must; // (a held week capped at your moves: their buys alone, composePins)
  const exclude = unbuyableDropped(c.sent_exclude, c.rolls, gws[0], cctx.base?.squad);
  if (exclude) values.exclude = exclude;
  if (c.for_gw) values.for_gw = c.for_gw; // (your exact moves as transfers: --for-gw, composePins)
  if (c.rolls.length) values.no_buys_gw = c.rolls.join(',');
  const capped = Object.entries(c.caps).sort(([a], [b]) => Number(a) - Number(b));
  if (capped.length) values.max_buys_gw = capped.map(([g, n]) => `${g}:${n}`).join(',');
  // (a week the hold makes may leave the bank below 0 only where your own transfers so far do: your bank, each exact
  // move's sale price in and buy price out, week by week; owner, 2026-11-09, "what the fuck is '-debt-gw' - fix": it
  // went on every week from your first transfer, short or not)
  const debts = shortWeeks(cctx, c);
  if (debts.length) values.debt_gw = debts.join(',');
  if (c.not_for) values.not_for = c.not_for;
  if (c.cash !== null) values.cash = c.cash;
  // Settings → Solver gap: this GW's and later GWs', where not exact (planInputs' gap); the solve's own one is picked when
  // it is asked, its `to` known (api.js solveGap)
  if (cctx.lookahead != null) values.lookahead = cctx.lookahead;
  if (cctx.hitCost != null) values.hit_cost = cctx.hitCost;
  if (cctx.gap?.now > 0) values.gap = cctx.gap.now;
  if (cctx.gap?.later > 0) values.later_gap = cctx.gap.later;
  return values;
}

/**
 * The rules of `list` that are no rule over GW from..to → [id]: a hits or Roll rule in a Wildcard or Free Hit GW, and
 * a hits rule at or above the solver's default cap (hitCap). normalizeAccepted cleans a saved plan of them on load.
 */
export function idleRules(list = [], { from = 1, to = E.LAST_ROUND, hitCap = null } = {}) {
  const chips = composePins(list, { from, to }).chips;
  const remade = (g) => chips[g] === 'wc' || chips[g] === 'fh';
  return (list || [])
    .filter((p) => {
      if (isRoll(p)) return remade(num(p.gw));
      if (kindOf(p) !== 'hits') return false;
      const caps = capsOf(p, from, to);
      return caps.length > 0 && caps.every(([g, n]) => remade(g) || (hitCap !== null && n >= hitCap));
    })
    .map((p) => p.id);
}

/** Solves this page has asked (solveKept, the one place it asks): what a tap has started so far (presolve.js SOLVE_MAX). */
export const SOLVES = { asked: 0 };
/** What Transfer on a suggested card makes, brought back with the solve that suggested it (`swap` asked: api/mobile_bundle.py
 *  _swap, its weeks then its last week's squad rolled), by that solve's road key → {weeks: {GW g: {road}}, version}; presolve.js
 *  presolveSwap keeps it under the values Transfer will ask (owner, 2026-11-12, "fix so lineups are provided by solve
 *  suggested this transfer not by some other make the swap request and in both ahead and no ahead modes"). */
export const SWAPS = new Map();
const SWAPS_MAX = 64;

/**
 * api.solve, except that a road missing a player it was solved to have (its own values' --must-have: brokenCells 'in')
 * resolves as the error it is, {state: 'error', road: null, error: {code: 'infeasible', plain, detail, dropped}}: an
 * exclude beats a must-have in the solver (solve.py add_per_player) and its bench-buy guard (rolling.py
 * _bench_buy_round) re-solves with the bench buy excluded, so "Do it anyway" for a bench player would come back
 * without him. Every phone solve goes through here (RULES_V2 §5: nothing you said is silently dropped). `dropped`:
 * [{id, gw}] earliest GW first (Ahead's status row names the first). Keeps .cancel().
 */
// (what each purpose's solve is for, in the ?solves=1 panel's words, where its caller says nothing more: the server
// logs every ask with them, GET /api/m/solves)
export const SOLVE_KINDS = {
  heal: 'Your team',
  chip: 'your chip',
  cash: 'your bank',
  wish: 'a wish',
  speculative: 'without your transfers',
  chipprep: 'a chip, ahead',
  pair: 'a choice',
  pairnext: 'a choice, ahead',
  presolve: 'a tap, ahead',
  plan: 'the plan',
};
/** The asks this page answered with no solve of their own, for the ?solves=1 panel beside the server's list (ahead/
 *  solvelog.js): ask key → {at, gw, kind, what, byKey (the answering road's solve key, as the panel names solves), job
 *  (its solve's job: when it ran)}; owner, 2026-11-09, "fix so no solves are missing from the list", "what other solves
 *  'clear' and / or logs missing". */
export const ANSWERED = new Map();
export function noteAnswer(key, said, road) {
  if (key == null) return;
  // (its first answer's time: a re-plan answering it again on every draw never moves its line)
  ANSWERED.set(key, {
    at: ANSWERED.get(key)?.at ?? Date.now(),
    ...said,
    byKey: String(road?.from ?? road?.key ?? '').slice(-8),
    job: road?.job ?? null,
  });
}
export function solveKept(api, args, opts, said = {}) {
  SOLVES.asked++;
  const p = api.solve(
    {
      ...args,
      said: {
        gw: said.gw ?? (Number(args.values?.from_r) || null),
        kind: said.kind ?? SOLVE_KINDS[args.purpose] ?? args.purpose,
        what: said.what ?? 'your rules as set',
      },
    },
    opts,
  );
  const q = p.then((r) => {
    const v = r?.road?.values;
    const gws = (r?.road?.weeks || []).map((w) => Number(w.gw));
    const broken =
      r?.state === 'done' && v && gws.length ? brokenCells(r.road, ownPins(v, gws)).filter((x) => x.want === 'in') : [];
    if (!broken.length) {
      if (r?.state === 'done' && r.swap && r.road?.key != null && r.version != null) {
        SWAPS.delete(r.road.key);
        SWAPS.set(r.road.key, { weeks: r.swap, version: r.version });
        for (const k of SWAPS.keys()) {
          if (SWAPS.size <= SWAPS_MAX) break;
          SWAPS.delete(k);
        }
      }
      return r;
    }
    const g = Math.min(...broken.map((x) => x.gw));
    const dropped = broken.map((x) => ({ id: x.id, gw: x.gw })).sort((a, b) => a.gw - b.gw);
    return {
      ...r,
      state: 'error',
      road: null,
      error: {
        code: 'infeasible',
        plain: COPY.infeasible(g),
        detail: `the solve dropped ${broken.map((x) => `${x.id}@${x.gw} ${x.want}`).join(', ')}`,
        dropped,
      },
    };
  });
  return Object.assign(q, { cancel: p.cancel });
}
