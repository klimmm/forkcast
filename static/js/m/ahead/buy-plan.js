// Evaluate and cache the exact sales that can fund a requested buy.

import { verdictLabel } from '../../plan/engine.js';
import {
  addMove,
  compareDecision,
  decisionPoints,
  draftOf,
  dropMove,
  flatMoves,
  movedFrom,
  plan,
  problemsOf,
  solverWeeks,
  squadBefore,
  weekOf,
} from './core.js';
import { asksOf, buyCandidates, keptFrom } from './edits.js';
import { squadWeek } from './pieces.js';
import { planBaseline, takenBy } from './plans.js';

const FUND_MAINS = 3,
  FUND_SELLS = 8,
  FUND_BUYS = 4;
/**
 * How player `id` comes in from GW g as exact moves of yours (an action does only what it says; more is asked first),
 * each measured on the engine as adding it to your plan (under the hold the plan of exact moves is the engine's own
 * evaluation, memory.holdRoad):
 * {kind: 'one', out, in, draft, ev, cmp, hits}: the best sale of his position going into g, none your week already
 * makes nor your Keeps hold (keptFrom), that fits the bank and the club limit (`out`'s, when the sale is chosen:
 * Replace);
 * {kind: 'two', out, in, fund: {out, in}, short, draft, ev, cmp, hits}: none fits, so that sale with one more that
 * frees the money (`short`: what the buy alone lacks): asked first ("Also sell Calafiori → Bassey (−4)? Do both");
 * {kind: 'none', short (null: not the money), problem}: not even with one more sale (problem 'kept': every sale of his
 * position is a player your Keeps hold, {gw, kept: [[id, first GW his Keep holds him]]}).
 * hits: the hits GW g takes more than now. Never drops a move of yours or sets a hits rule. Memoised per plan view.
 */
const BUYS = new WeakMap();
export function buyPlan(ctx, id, g, { out = null } = {}) {
  const P = plan(ctx);
  if (!P || !weekOf(P, g)) return { kind: 'none', short: null, problem: null };
  let by = BUYS.get(P);
  if (!by) {
    by = new Map();
    BUYS.set(P, by);
  }
  const k = `${id}:${g}:${out ?? ''}`;
  if (!by.has(k)) by.set(k, findBuy(ctx, P, Number(id), Number(g), out == null ? null : Number(out)));
  return by.get(k);
}

/** Each sale of player `id`'s position going into GW g with him in its place, on the engine (the plan as it is, a later
 *  buy of him dropped: draftFor), never a player your plan already moves from GW g on (movedFrom) but one your later
 *  buy of him sells (movedBesides); `fixed` alone when given; as taken (takenBy). → [{o, r: addMove's {draft, ev,
 *  problem}}] best first. buyPlan's one sale and Add a player's sales (saleOptions) are these. */
function saleTries(ctx, P, id, g, fixed = null) {
  const d0 = draftFor(ctx, P, id, g);
  const mine = movedBesides(P, id, g);
  const sells = fixed != null ? [fixed] : squadBefore(P, g).filter((p) => P.L.pos(p) === P.L.pos(id) && !mine.has(p));
  const gws = solverWeeks(P, g);
  return sells
    .map((o) => {
      const r = addMove(ctx, d0, g, o, id, takenBy(ctx, P));
      return { o, r, points: decisionPoints(r.ev, gws) };
    })
    .sort((a, b) => b.points - a.points);
}

// Manual buys allow a short bank. Check the rest of the plan before offering that exception.
function saleProblem(ctx, result, g) {
  if (result.problem?.code !== 'budget') return result.problem;
  return problemsOf(ctx, result.ev, g, { ignoreBudget: true })[0] ?? result.problem;
}

/** The sales that can bring player `id` in from GW g, for you to choose from (owner, 2026-10-10): each as saleTries
 *  makes it, against your plan (planBaseline): [{out, cmp | null, problem (budget: its `short`; club)}], best first.
 *  Once per plan view, player and GW. */
const SALES = new WeakMap();
export function saleOptions(ctx, id, g) {
  const P = plan(ctx);
  if (!P || !weekOf(P, g)) return [];
  let by = SALES.get(P);
  if (!by) {
    by = new Map();
    SALES.set(P, by);
  }
  const k = `${id}:${g}`;
  if (!by.has(k)) {
    const ev0 = planBaseline(ctx, P, g);
    by.set(
      k,
      saleTries(ctx, P, Number(id), Number(g)).map(({ o, r }) => ({
        out: o,
        cmp: r.problem ? null : compareDecision(ctx, P, g, r.ev, ev0),
        problem: saleProblem(ctx, r, g),
      })),
    );
  }
  return by.get(k);
}

function findBuy(ctx, P, id, g, fixed) {
  // as taken (takenBy, planBaseline): the number is what the tap gives, your saved lineups kept
  const ev0 = planBaseline(ctx, P, g);
  const by = takenBy(ctx, P);
  const into = squadBefore(P, g),
    w = weekOf(P, g);
  // a Wildcard or Free Hit week remakes the squad: no one sale brings him in there, the solve for him does
  // (solvesRound), one of yours too whom that week's squad leaves out
  if (squadWeek(w))
    return { kind: 'none', short: null, problem: { code: w.squad.includes(id) ? 'owned' : 'chip', gw: g } };
  if (into.includes(id) || w.squad.includes(id))
    return { kind: 'none', short: null, problem: { code: 'owned', gw: g } };
  const hitsAt = (ev) => ev.gws.find((s) => s.gw === g)?.hits ?? 0;
  const done = (kind, r, extra) => ({
    kind,
    in: id,
    draft: r.draft,
    ev: r.ev,
    cmp: compareDecision(ctx, P, g, r.ev, ev0),
    hits: Math.max(0, hitsAt(r.ev) - hitsAt(ev0)),
    ...extra,
  });
  // he comes in for one of his position, as one more transfer (saleTries), never one your Keeps hold from GW g on
  // (keptFrom) but the sale you chose (`fixed`: it takes the Keep back, named); every sale kept says so
  const mine = movedBesides(P, id, g),
    kept = keptFrom(P, g);
  const all = saleTries(ctx, P, id, g, fixed);
  const tries = fixed != null ? all : all.filter((t) => !kept.has(t.o));
  if (all.length && !tries.length)
    return { kind: 'none', short: null, problem: { code: 'kept', gw: g, kept: all.map((t) => [t.o, kept.get(t.o)]) } };
  const fits = tries.find((t) => !t.r.problem);
  const broke = tries.filter((t) => t.r.problem?.code === 'budget');
  if (!fits && !broke.length) return { kind: 'none', short: null, problem: tries[0]?.r.problem ?? null };
  // one more sale that frees the money: the squad's weakest few from GW g on (never one your plan moves, mine, nor one
  // your Keeps hold, kept), each for the best few buys of his position his sale pays for. Each is weighed net of the
  // funding move, the plan with that move alone (`alone`) its baseline, not by its whole total with the funding move's
  // own gain
  const d0 = draftFor(ctx, P, id, g);
  const gws = solverWeeks(P, g);
  const fromG = (p) => gws.reduce((s, x) => s + (P.L.xp(p, x) ?? 0), 0);
  const prev = ev0.gws.find((s) => s.gw === g - 1);
  const sale = (p) => prev?.sell?.[p] ?? (P.L.sellT(p) ?? P.L.priceT(p) ?? 0) / 10;
  const pool = new Map(); // position → the buys your rules allow, best first
  const buysOf = (pos) =>
    pool.get(pos) ?? pool.set(pos, buyCandidates(P, { pos, from: g, not: [id], limit: 80 })).get(pos);
  const solo = new Map(); // `${y}>${z}` → the plan with that funding move alone
  const aloneOf = (y, z) =>
    solo.get(`${y}>${z}`) ?? solo.set(`${y}>${z}`, addMove(ctx, d0, g, y, z, by)).get(`${y}>${z}`);
  const ev1 = by(d0, g),
    base = decisionPoints(ev1, gws);
  let best = null;
  for (const t of broke.filter((x) => !fits || x.points > fits.points).slice(0, FUND_MAINS)) {
    const need = t.r.problem.short;
    // the weakest few whose sale can pay for it at all (a cheaper buy of his position exists)
    const held = into
      .filter((p) => p !== t.o && !mine.has(p) && !kept.has(p))
      .sort((a, b) => fromG(a) - fromG(b))
      .map((y) => [
        y,
        buysOf(P.L.pos(y))
          .filter((z) => (P.L.price(z) ?? Infinity) <= sale(y) - need + 1e-6)
          .slice(0, FUND_BUYS),
      ])
      .filter(([, zs]) => zs.length)
      .slice(0, FUND_SELLS);
    for (const [y, buys] of held) {
      for (const z of buys) {
        const r = addMove(ctx, t.r.draft, g, y, z, by);
        if (r.problem) continue;
        const a = aloneOf(y, z);
        const net = decisionPoints(r.ev, gws) - (a.problem ? base : decisionPoints(a.ev, gws));
        if (!best || net > best.net) best = { o: t.o, need, y, z, r, net };
      }
    }
  }
  const two = best && done('two', best.r, { out: best.o, fund: { out: best.y, in: best.z }, short: best.need });
  if (fits) {
    // a single sale fits: the funded way only when, net of its funding move, it beats that sale beyond the noise
    const gap = best ? best.net - (fits.points - base) : 0;
    return best && gap > 0 && verdictLabel(gap, P.noise) !== 'coin' ? two : done('one', fits.r, { out: fits.o });
  }
  const short = Math.min(...broke.map((t) => t.r.problem.short));
  return two ?? { kind: 'none', short, problem: { code: 'budget', gw: g, short } };
}

/** A sale chip's bring-in (Bring in…'s Sells; owner, 2026-10-28, as FPL allows a negative ITB): him for exactly that
 *  sale from GW g, as buyPlan's 'one' even where the bank can't pay (`short`: what it lacks; the plan then shows the
 *  bank below 0, memory.holdOf's debts, and Forkcast's way to pay it back: owedRoad); one the club limit stops, or none
 *  his place has, is buyPlan's answer. */
export function saleBuy(ctx, id, g, out) {
  const bp = buyPlan(ctx, id, g, { out });
  if (bp.kind === 'one' || (bp.kind === 'none' && bp.problem?.code !== 'budget')) return bp;
  const P = plan(ctx);
  const t = saleTries(ctx, P, Number(id), Number(g), Number(out))[0];
  if (!t) return bp;
  const problem = saleProblem(ctx, t.r, g);
  if (problem && problem.code !== 'budget') return { kind: 'none', short: null, problem };
  const ev0 = planBaseline(ctx, P, g);
  const hitsAt = (ev) => ev.gws.find((s) => s.gw === g)?.hits ?? 0;
  return {
    kind: 'one',
    out: Number(out),
    in: Number(id),
    draft: t.r.draft,
    ev: t.r.ev,
    cmp: compareDecision(ctx, P, g, t.r.ev, ev0),
    hits: Math.max(0, hitsAt(t.r.ev) - hitsAt(ev0)),
    short: t.r.problem?.short ?? 0,
  };
}

export const laterBuys = (P, id, g) => {
  // a Free Hit pick is his for that week alone (the squad comes back after it), so your later buy of him stands beside
  // it, as composePins lets both bind; a Wildcard's squad is kept, so him from then voids that buy
  if (squadWeek(weekOf(P, g)) === 'fh') return [];
  const buys = asksOf(P).filter((p) => p.kind === 'sell' && p.in === Number(id) && p.gw > g);
  return [
    ...buys,
    ...asksOf(P).filter((p) => p.kind === 'sell' && p.funds === Number(id) && buys.some((b) => b.gw === p.gw)),
  ];
};
/** movedFrom(P, g) but the players your later buy of `id` and its funding sell (laterBuys: a buy of him from GW g takes
 *  them back, so they are free to sell). */
const movedBesides = (P, id, g) => {
  const s = movedFrom(P, g);
  for (const p of laterBuys(P, id, g)) if (p.funds == null) s.delete(Number(p.player));
  return s;
};
/** The plan's draft without the funding sales laterBuys takes back (his later buy itself addMove voids): what a buy
 *  of `id` from GW g is added to, so its number is the plan the tap makes. */
const draftFor = (ctx, P, id, g) =>
  laterBuys(P, id, g)
    .filter((p) => p.funds != null)
    .reduce((d, p) => {
      const m = flatMoves(d).find((x) => x.gw === p.gw && x.out === p.player);
      return m ? dropMove(d, m) : d;
    }, draftOf(ctx));
