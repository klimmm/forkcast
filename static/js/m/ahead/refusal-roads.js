import { hitCap } from '../calls.js';
import { pinHits, pinRefusal } from '../memory.js';
import { draftOf, num, pairedMoves, valuesFor, valuesKey, weekOf } from './core.js';
import { recordDecision } from './diagnostics.js';
import { SQUAD_CHIPS, forkAsk, forkFlights, forkKept, forkRead, noteAnswered, planOfRoad } from './plans.js';
import { fitOf } from './plans/lit.js';
import { presolveNext } from './presolve.js';
import { pendingSales } from './suggestion-visibility.js';
import { rootStill } from './solve-constraints.js';

/** GW g's free transfers all used by your plan (its transfers there at least its FTs): another move there is an extra
 *  one, −4 each, so suggestionsOf's moves (plansOf's one-move choices) are each measured after its hit, losers too. In
 *  a week Forkcast re-picks (repicks) only your transfers count: its own give way to another of yours (addYours). */
/** GW w a week your plan leaves short of money (owner, 2026-10-28, as FPL allows a negative ITB): under the hold your
 *  transfers there take its bank below 0 (memory.holdOf's debts). plansOf offers Forkcast's way to pay it back
 *  (owedRoad); the week's best is a choice that does (litCan: paysBack). Pure. */
export const owedAt = (P, w) => !!P?.mem?.hold && !!w?.moves?.length && w.bank != null && w.bank < -1e-9;
/** Choice pl keeps your every transfer of GW w and leaves its bank at 0 or more (owedAt's week): its solve's bank, else
 *  its plan's as measured. Pure. */
export const paysBack = (w, pl) => {
  const g = w.gw;
  const keeps = w.moves.every((m) => pl.choice.moves.some((x) => x.gw === g && x.out === m.out && x.in === m.in));
  const bank =
    num((pl.road?.weeks || []).find((x) => Number(x.gw) === g)?.bank) ?? pl.ev?.gws.find((s) => s.gw === g)?.bank;
  return keeps && bank != null && bank >= -1e-9;
};
/** owedAt's GW g: your plan solved with that week the planner's (a hits rule there lifts the hold, memory.holdOf),
 *  asked as a fork is (forkAsk; read only when `peek`) → {key, road: its road once solved, else null}. Its moves on top
 *  of yours are the week's choices (plansOf). */
export function owedRoad(ctx, P, g, { peek = false, prep = false } = {}) {
  // (no hit the solver adds after GW A but in its own week, as a choice's: noHitsFrom)
  const values = noHitsFrom(P, g, valuesFor(ctx, [pinHits(hitCap(P.base) ?? 2, g)]), true, P.end);
  const key = valuesKey(P, values);
  const got = peek ? forkRead(key) : forkAsk(ctx, P, { key, values, gw: g, ...(prep ? { prep } : { card: true }) });
  return { key, road: got?.weeks ? got : null };
}

/** GW g's moves as the solver ranks them, refusal by refusal (owner, 2026-11-02: "solve ... all possible options for
 *  this week until rolling is actually best"): your plan solved with GW g on the planner's, as main.py --must-have
 *  plans it under your rules, its GW-g move on top of yours the week's best; that move refused in GW g alone (Show another's "Not … for …") `depth` refusals ahead (2: the next
 *  is solved before you refuse), its sale kept (the lock's Keep) at the first refusal alone: 4 solves a plan view
 *  (owner, 2026-11-02: "follow the ✕ only", at most 6 solves after an action); a road with no move of its own in GW g
 *  (rolling is best there) ends: no transfer past the solver's own. Each asked as a fork is (forkAsk; read only when
 *  `peek`). → [{key, road}], the root first */
/** Each week's last root (refusalRoads): `${entry}|${g}` → {version, values, road}. */
const ROOTS = new Map();
/** …cleared with the fork solves' state (forks.resetForks: between the node tests). */
export const clearRoots = () => ROOTS.clear();
/** The values refusalRoads solves GW g's choices under: your rules plus `extra`, less `drop` (ids), the solver's hit cap
 *  in every week from g, GW g's Roll off (a take's cap at its moves, a Roll of k > 0 (addPlan), and your own Roll
 *  alike: the solver's moves on top of yours, or in place of your roll, "instead of rolling", are the week's choices;
 *  with the Roll kept the root after a take was the take's own solve again, and under your Roll no move was offered:
 *  2026-11-02). With a tap's pins made dry (askOf): the root that tap's plan will ask, solved ahead. */
export function rootValues(ctx, P, g, extra = [], drop = []) {
  const cap = hitCap(P.base) ?? 2,
    roll = `roll:${g}`;
  // (a later week's Show another left out: a week before it changes by your transfers alone, never by a refusal after it;
  // GW13's "Not Murillo for Gabriel" turned GW12's Save into Gabriel → Murillo; owner, 2026-11-11, "Show another on week
  // g doesn't change the weeks before, only concrete transfers made do")
  drop = [...drop, ...P.pins.filter((p) => p.kind === 'notfor' && Number(p.gw) > g).map((p) => p.id)];
  // (solved to GW g alone, `to`, as a choice's (forkValues): only its GW-g moves are read, the weeks after it your
  // plan's (planOfRoad); owner, 2026-11-03, "why anytime goes to GW11–13": the ✕ and Keep refusals 8-10 s, GW10 0.3 s)
  const sales = pendingSales(P, g).filter((p) => !drop.includes(p.id));
  drop.push(...sales.map((p) => p.id));
  const values = valuesFor(
    ctx,
    [
      ...P.gws.filter((x) => x >= g).map((x) => pinHits(cap, x)),
      ...sales.map((p) => ({ ...p, awaitingBuyer: false })),
      ...extra.filter((p) => p.id !== roll),
    ],
    [...drop, ...P.pins.filter((p) => p.id === roll).map((p) => p.id)],
  );
  return { ...noHitsFrom(P, g, values), to: g };
}
/**
 * A week after GW A solved without hits (owner, 2026-11-09, "solve gws after 11 without hits", "fix so gw12 and gw13
 * handled same way"): solve values `values` with no hit the solver adds in any week after GW A, the look-ahead past your plan's
 * last week too (values.max_hits, the window-wide cap; the solver's per-round cap overrides it, Rules.hit_cap); GW A at
 * the cap it had (values.max_hits_gw, else its window-wide cap, else the solver's own: hitCap(P.base)), and with `own`
 * GW g too (a choice's week: its moves are yours); a week of yours after GW A at the hits its transfers cost there,
 * so a hit you took stands and the solver adds none. A Wildcard or Free Hit week is its chip's (the solver lifts its
 * cap).
 * 56 phone solves measured: GW13's week's plan 1.55 -> 0.77 s, Show another 1.95 -> 1.51 s, the same moves; your
 * plan's weeks alone capped moved the hits past its end, 1.76-3.02 s. GW A's own solves: `values` as they are.
 */
export function noHitsFrom(P, g, values, own = false, last = g) {
  if (g <= P.A) return values;
  const caps = Object.fromEntries(
    String(values.max_hits_gw ?? '')
      .split(',')
      .filter(Boolean)
      .map((t) => {
        const [gw, cap] = t.split(':').map(Number);
        return [gw, cap];
      }),
  );
  const was = num(values.max_hits) ?? hitCap(P.base) ?? 2;
  // (every week after GW A alike, the weeks before g too: owner, 2026-11-09, "fix so gw12 and gw13 handled same way"),
  // each at the hits your own transfers there already cost in your plan (its week's hits; none: 0), never above the cap
  // it had: the solver adds no hit after GW A, and one you took stands ("fix all side effects")
  const yours = (y) => Math.max(0, num(weekOf(P, y)?.hits) ?? 0);
  // (none for a week no one is bought in, values.no_buys_gw: no hit is possible there; and nothing at all where every
  // week the solve commits buys no one; owner, 2026-11-09, "why max-hits passed": the roll ahead of GW12 sent
  // --max-hits=0 --max-hits-gw=11:2,12:2 under --no-buys-gw=11,12)
  const rolled = new Set(
    String(values.no_buys_gw ?? '')
      .split(',')
      .filter(Boolean)
      .map(Number),
  );
  // (`last`: the solve's last week, its `to`; owedRoad's has none, the plan's end)
  if (P.gws.filter((y) => y <= last).every((y) => rolled.has(y))) return values;
  for (const y of P.gws)
    if (!rolled.has(y)) caps[y] = y <= P.A || (own && y === g) ? (caps[y] ?? was) : Math.min(caps[y] ?? was, yours(y));
  for (const y of rolled) delete caps[y];
  const spec = Object.entries(caps)
    .sort(([x], [y]) => Number(x) - Number(y))
    .map(([y, n]) => `${y}:${n}`)
    .join(',');
  return { ...values, max_hits: 0, ...(spec ? { max_hits_gw: spec } : {}) };
}
/** Keep a week's accepted transfers and allow at most one more. */
export function singleTransferValues(values, g, accepted) {
  const caps = new Map(
    String(values.max_buys_gw ?? '')
      .split(',')
      .filter(Boolean)
      .map((x) => {
        const [gw, cap] = x.split(':').map(Number);
        return [gw, cap];
      }),
  );
  caps.set(g, Math.min(caps.get(g) ?? Infinity, accepted + 1));
  return {
    ...values,
    max_buys_gw: [...caps]
      .sort(([a], [b]) => a - b)
      .map(([gw, n]) => `${gw}:${n}`)
      .join(','),
  };
}

/** `lead`: the move the week's best token shows (plansOf: the solver's row with the highest number), the one its ✕
 *  refuses, refused first at the root; else, and below the root, the road's first move as the week draws it (owner,
 *  2026-11-02, Boss of the gym GW10: the token Palmer, the refusal solved ahead Hill's, so each ✕ waited on a solve). */
/** Another week's refusal solving ahead (a side flight, not a root): what holds GW g's refusals ahead back. */
const sideBusy = (g, key) => forkFlights().some(([, f]) => f.side && !f.root && f.key !== key && f.gw !== g);
export function refusalRoads(ctx, P, g, { peek = false, prep = false, depth = 1, offered = null } = {}) {
  const yours = weekOf(P, g)?.moves || [],
    out = [],
    seen = new Set(),
    d0 = draftOf(ctx);
  // (`chain`: the node is Show another's next card, the root's own refused: its swap solved ahead too, presolveNext)
  const walk = (extra, d, chain = false) => {
    const values = rootValues(ctx, P, g, extra),
      key = valuesKey(P, values);
    if (seen.has(key)) return;
    seen.add(key);
    // (the root's flight never let go by a later view: plansOf; an Undo back finds it. A refusal ahead is the plan
    // service's lowest priority (prep: 'pairnext'), one at a time: 2026-11-02, five at once beside a take's own solves
    // slowed each to 20–50 s)
    // (…one at a time against OTHER weeks' refusals only: the viewed week's own chain, the card after next beside the next,
    // goes at once in a lane of its own. Held behind each other a cold server solved GW13's Show another chain one card
    // per 4–7 s on one core of four, and a tap waited 11–19 s; qa-tk87 trace n)
    const root = d === depth,
      busy = !root && sideBusy(g, key);
    // (the week's last root still its best under rules it already keeps: kept, no solve; owner, 2026-11-02, "nothing
    // greyed out after any choice made")
    const last = root ? ROOTS.get(`${P.entry}|${g}`) : null;
    const lane = {
      gw: g,
      side: true,
      ...(prep || !root ? { prep: true } : {}),
      ...(root ? { root: true } : {}),
      ...(root && !prep ? { card: true } : {}),
    };
    if (last && !forkRead(key) && last.version === P.b.version && rootStill(last.values, values, last.road)) {
      forkKept(key, { ...last.road, key, values, from: last.road.from ?? last.road.key });
      noteAnswered(ctx, P, { key, values, ...lane }, last.road);
    }
    const ask = (k, v) => (peek || busy ? forkRead(k) : forkAsk(ctx, P, { key: k, values: v, ...lane }));
    const got = ask(key, values);
    const free = got?.weeks ? got : null;
    if (root && free) ROOTS.set(`${P.entry}|${g}`, { version: P.b.version, values, road: free });
    // (its GW-g moves as the week draws them, planOfRoad's, yours aside: the first the one the best token's ✕ refuses)
    // (…your own GW-g moves aside by their sale and buy, however the road pairs the week's sales and buys: Konsa →
    // Muharemović yours and the solver's Rice → Gibbs-White read Konsa → Gibbs-White, Rice → Muharemović, two moves not
    // yours, and the card waited on halves; owner, 2026-11-09, "what happening")
    const yo = new Set(yours.map((y) => Number(y.out))),
      yi = new Set(yours.map((y) => Number(y.in)));
    const movesOf = (r) => {
      const x = r?.weeks.find((y) => Number(y.gw) === g);
      if (!x) return [];
      const ms = planOfRoad(ctx, P, r, g, d0)?.choice.moves ?? pairedMoves(x.out || [], x.in || [], P.L);
      if (!yours.length) return ms;
      const outs = ms.map((m) => Number(m.out)).filter((o) => !yo.has(o)),
        ins = ms.map((m) => Number(m.in)).filter((i) => !yi.has(i));
      const kept = ms.filter((m) => outs.includes(Number(m.out)) && ins.includes(Number(m.in)));
      return kept.length === outs.length ? kept : pairedMoves(outs, ins, P.L).map((m) => ({ gw: g, ...m }));
    };
    const road = free;
    const ms = road ? movesOf(road) : [];
    let single;
    if (root && ms.length > 1 && !SQUAD_CHIPS.has(weekOf(P, g)?.chip)) {
      const v = singleTransferValues(values, g, yours.length);
      const k = valuesKey(P, v),
        answer = ask(k, v);
      single = { key: k, values: v, road: answer?.weeks ? answer : null, answered: answer != null, single: true };
    }
    if (root && !prep) {
      const checks =
        ms.length > 1
          ? ms.map((move) => ({
              ...move,
              ...fitOf(ctx, P, g, { moves: [...yours, move], chips: {} }, d0),
            }))
          : [];
      recordDecision(P, g, {
        key,
        checks,
        reason: road ? 'solver-plan' : 'pending',
        original: ms,
        requests: [
          { label: 'Week plan', key, values, state: road ? 'ready' : (got ?? 'pending'), moves: ms },
          ...(single
            ? [
                {
                  label: 'Best single transfer',
                  key: single.key,
                  values: single.values,
                  state: single.road ? 'ready' : single.answered ? 'unavailable' : 'pending',
                  moves: movesOf(single.road),
                },
              ]
            : []),
        ],
      });
    }
    out.push({ key, road });
    if (single) out.push(single);
    const refusal = root && offered ? offered : ms.length === 1 ? ms : [];
    if (!d || !refusal.length) return;
    // (the next card's Make the swap, its transfer alone (a pair's half is the card's own pick: weekBest), once its road is in)
    if (chain && road && ms.length === 1 && !peek && !prep) presolveNext(ctx, P, g, road, extra, d0);
    const nx = [...extra, pinRefusal(refusal, g)];
    walk(nx, d - 1, root);
  };
  walk([], depth);
  return out;
}
