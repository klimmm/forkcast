// Engine drafts, local evaluation, and choice comparisons for Ahead.

import * as E from '../../plan/engine.js';
import { COPY, planInputs, compare as compareIn, counted as countedIn } from '../calls.js';
import { squadInto } from '../memory.js';
import { baseOf, info, pairedMoves, plan, roadDraft, solverWeeks, sum } from './core.js';
import { pinOfMove } from './presolve.js';
import { squadWeek } from './pieces.js';

/** The plan as an engine draft: your road's, the solver's (with the phone lineups); never an edit's ≈ (none since the
 *  owner, 2026-10-26: "fix so every squad is solver squad"), so every choice is measured against the … */
export function draftOf(ctx) {
  const P = plan(ctx);
  let d = roadDraft(ctx, P.road);
  for (const w of P.weeks)
    if (w.lineup) d = E.setLineup(d, w.gw, { xi: w.xi, bench: w.bench, captain: w.captain, vice: w.vice });
  return d;
}

/** evaluate() with the lineups from `from` on left to the engine (best XI per week, §5.7 "Best for plan"). */
export function estimate(ctx, draft, from) {
  const I = info(ctx);
  let d = draft;
  for (const g of I.gws) if (g >= from && d.lineups?.[g]) d = E.setLineup(d, g, null);
  return E.evaluate({ base: baseOf(ctx), players: I.d.players, draft: d, horizon: I.gws });
}

/** The shell's bundle as calls.js reads it (planInputs) from the bank your plan starts from (baseOf), memoised per
 *  derived data and base. */
const INPUTS = new WeakMap();
export function inputsOf(ctx) {
  const base = baseOf(ctx),
    model = info(ctx)?.base ?? null;
  let c = INPUTS.get(ctx.data);
  if (!c || c.b !== ctx.bundle || c.base !== base || c.model !== model) {
    c = { b: ctx.bundle, base, model, inputs: planInputs(ctx.bundle, { ...ctx.data, base }, model) };
    INPUTS.set(ctx.data, c);
  }
  return c.inputs;
}
export const inputs = inputsOf;
/** calls.compare: the one measure. */
export const compare = (ctx, a, b) => compareIn(inputs(ctx), a, b);
/** An evaluated plan’s net points within the selected comparison weeks. */
export const decisionPoints = (ev, gws) => sum(ev.gws.filter((w) => gws.includes(w.gw)).map((w) => w.points));
/** Compare a gameweek decision over the solver window using the weeks both plans cover. */
export function compareDecision(ctx, P, g, a, b) {
  return compareIn(inputs(ctx), a, b, solverWeeks(P, g));
}
/** calls.counted: a choice's number, the solver's own count over GW g's window where solved roads a and b carry it. */
export const ownCount = (ctx, cmp, a, b, g) => countedIn(inputs(ctx), cmp, a, b, g);

/** The plan as it stands, estimated from GW `from` (memoised per plan view): what an edit is measured against. */
const BASELINES = new WeakMap();
export function baseline(ctx, from) {
  const P = plan(ctx);
  if (!P) return null;
  let m = BASELINES.get(P);
  if (!m) {
    m = new Map();
    BASELINES.set(P, m);
  }
  if (!m.has(from)) m.set(from, estimate(ctx, draftOf(ctx), from));
  return m.get(from);
}

export const clubCounts = (L, squad) => {
  const n = new Map();
  for (const p of squad || []) {
    const c = L.club(p);
    if (c) n.set(c, (n.get(c) || 0) + 1);
  }
  return n;
};

/**
 * Reasons (from GW `from`) the phone blocks an edit before any solve (§5.5, §7.9): all of the first week that has any,
 * else []. A move that can't be made (alone), else a bank or club count the edit makes worse than the plan already
 * has. short: what the edit adds to that week's shortfall. For a pair's move that alone says what it lacks: all of
 * them (fitOf; owner, 2026-10-26: "£1.3m short · needs Calafiori's and João Pedro's sales").
 */
export function problemsOf(ctx, ev, from, { ignoreBudget = false } = {}) {
  const I = info(ctx);
  const before = baseline(ctx, from);
  for (const s of ev.gws.filter((x) => x.gw >= from)) {
    const b = before?.gws.find((x) => x.gw === s.gw);
    const bad = s.moves.find((m) => !m.ok);
    if (bad) return [{ code: 'move', gw: s.gw, reason: bad.reason }];
    const out = [];
    const was = Math.min(0, b?.bank ?? 0);
    if (!ignoreBudget && s.bank < -1e-9 && s.bank < was - 1e-9)
      out.push({ code: 'budget', gw: s.gw, short: was - s.bank });
    const had = clubCounts(I.L, b?.squad);
    for (const [club, n] of clubCounts(I.L, s.squad))
      if (n > E.MAX_PER_CLUB && n > (had.get(club) ?? 0)) out.push({ code: 'club', gw: s.gw, club, count: n });
    if (out.length) return out;
  }
  return [];
}
export const problemOf = (ctx, ev, from) => problemsOf(ctx, ev, from)[0] ?? null;

/** A problem (problemOf, findBuy's) in one line; `name`: the buy's, where known ("Groß needs £1.2m more in GW6.", not
 *  "Needs …"). */
export function problemText(ctx, p, name = null) {
  if (!p) return '';
  // never "Try GW7" unless GW7 fits (the caller that knows says it: buyProblem)
  if (p.code === 'budget') return COPY.noFit(name, p.short, p.gw);
  if (p.code === 'club') return COPY.club(p.count, p.club, p.gw);
  if (p.code === 'kept') {
    // findBuy: each by the first GW your Keep holds him, "Scott is kept in GW6. Rogers is kept in GW7."
    const by = new Map();
    for (const [id, gw] of p.kept) by.set(gw, [...(by.get(gw) ?? []), info(ctx).L.name(id)]);
    return [...by].map(([gw, names]) => COPY.keptIn(names, gw)).join(' ');
  }
  return COPY.infeasible(p.gw);
}
/** …as a list row says it in its number's place (plansOf `needs`): "£1.2m short", "3 from ARS", else "can't fit". */
export const problemShort = (p) =>
  p?.code === 'budget' ? COPY.moneyShort(p.short) : p?.code === 'club' ? COPY.clubFull(p.club) : "can't fit";

export const flatMoves = (draft) =>
  Object.entries(draft?.moves || {}).flatMap(([g, ms]) =>
    (ms || []).map((m) => ({ gw: Number(g), out: Number(m.out), in: Number(m.in) })),
  );
export const withMoves = (draft, list) => {
  const moves = {};
  for (const m of list) {
    if (m.out === m.in) continue;
    moves[m.gw] ||= [];
    moves[m.gw].push({ out: m.out, in: m.in });
  }
  return { ...draft, moves };
};

/** Keep each later chip's squad by pairing its changes against the updated squad entering that week. */
export function withLaterChipSquads(ctx, P, from, draft) {
  const chipWeeks = P.weeks.filter((w) => w.gw > from && squadWeek(w) && w.chip === draft.chips?.[w.gw]);
  if (!chipWeeks.length) return draft;
  const base = baseOf(ctx),
    moves = { ...draft.moves };
  const updated = { ...draft, moves };
  for (const w of chipWeeks) {
    const horizon = P.gws.filter((g) => g < w.gw);
    const { gws } = E.evaluate({ base, players: P.d.players, draft: updated, horizon, banksOnly: true });
    const before = squadInto((g) => gws.find((s) => s.gw === g), w.gw, P.A, P.owned);
    const pairs = pairedMoves(
      before.filter((id) => !w.squad.includes(id)),
      w.squad.filter((id) => !before.includes(id)),
      P.L,
      w.moves,
    );
    if (pairs.length) moves[w.gw] = pairs;
    else delete moves[w.gw];
  }
  return updated;
}

export const sameMove = (a, b) => a.gw === b.gw && a.out === b.out && a.in === b.in;

/** Same sale, a different buy (a later sale of the old buy now sells the new one). */
function swapIn(list, m, inn) {
  return list
    .map((x) => (sameMove(x, m) ? { ...x, in: inn } : x.gw > m.gw && x.out === m.in ? { ...x, out: inn } : x))
    .filter((x) => !(!sameMove(x, { ...m, in: inn }) && x.gw > m.gw && x.in === inn));
}

/**
 * Sell `out` from GW g for `inn` on a draft: a move already selling him that GW changes its buy; a later buy of `inn`
 * is void; a later sale of `out` is dropped or carried onto `inn`; the best legal variant wins → {draft, ev, problem}.
 */
export function addMove(ctx, draft, g, out, inn, measure = null) {
  const list = flatMoves(draft);
  const variants = [];
  const same = list.find((x) => x.gw === g && x.out === out);
  if (same) variants.push(swapIn(list, same, inn));
  else {
    const kept = list.filter((x) => !(x.gw >= g && x.in === inn));
    const later = kept.filter((x) => x.gw > g && x.out === out);
    const add = (l) => [...l, { gw: g, out, in: inn }];
    variants.push(add(kept.filter((x) => !later.includes(x))));
    if (later.length) variants.push(add(kept.map((x) => (later.includes(x) ? { ...x, out: inn } : x))));
  }
  return bestOf(
    ctx,
    variants.map((v) => withMoves(draft, v)),
    g,
    measure,
  );
}

/** `measure(d, from)` → evaluate's state (default: estimate); takenBy for a number the tap or your row must give. */
export function bestOf(ctx, drafts, from, measure = null) {
  const gws = solverWeeks(info(ctx), from);
  return drafts
    .map((d) => {
      const ev = measure ? measure(d, from) : estimate(ctx, d, from);
      return { draft: d, ev, problem: problemOf(ctx, ev, from), points: decisionPoints(ev, gws) };
    })
    .sort((a, b) => Number(!!a.problem) - Number(!!b.problem) || b.points - a.points)[0];
}

/** Players plan view P moves (sells or buys) in GW g or later: Set(id). A new move of one in GW g would silently change
 *  that transfer (addMove swaps its buy, voids a later buy, drops or carries a later sale) and his sale rule would
 *  overwrite his own, so suggestions, a row's other buy and a bring-in's sale avoid them. Never a Wildcard or Free Hit
 *  week's changes. `own`: your moves only. */
export const movedFrom = (P, g, own = false) =>
  new Set(
    P.weeks
      .filter((w) => w.gw >= g && !squadWeek(w))
      .flatMap((w) => (w.moves || []).filter((m) => !own || pinOfMove(P, m)).flatMap((m) => [m.out, m.in])),
  );

/** Drop a move: keep the player it sold (a later sale of the player it bought now sells him). */
export function dropMove(draft, m) {
  const list = flatMoves(draft);
  return withMoves(
    draft,
    list.filter((x) => !sameMove(x, m)).map((x) => (x.gw > m.gw && x.out === m.in ? { ...x, out: m.out } : x)),
  );
}
/** The draft's own move for transfer x | undefined, and the draft without it (dropMove). */
const draftMove = (d, x) => flatMoves(d).find((y) => sameMove(y, x));
export const dropDrafted = (d, x) => {
  const y = draftMove(d, x);
  return y ? dropMove(d, y) : d;
};
