// Construct Ahead’s plan view from solver roads and saved lineups.

import * as E from '../../plan/engine.js';
import { attach, forcedHits, solveKept, solvedKey, withBank } from '../memory.js';
import { derivedPin, ovOf } from './edits.js';
import { SQUAD_CHIPS } from './plans.js';
import { OFFLINE_EDIT, ids, info, leftBehind, lineups, memPlan, num, sameSet, sum, valuesFor } from './core.js';

/** Your plan drawn while the model's is not asked (Settings → Solve ahead Off, memory model): with it On Ahead waits for
 *  the model's as before. */
const ownFirst = (ctx, gp = memPlan(ctx)) => ctx.presolveOn?.() === false && !!gp?.road?.weeks?.length;
export const editable = (ctx) => ctx.store.get('conn')?.state !== 'offline' && !!(info(ctx)?.base || ownFirst(ctx));

let rev = 0; // bumped on every Ahead-side change (the plan view is memoised on it)
export const bump = (ctx) => {
  rev++;
  ctx.store.set('aheadRev', rev);
};

/** The engine base GW A starts from: the entry's, with the bank your "Bank as FPL shows" rule plans from
 *  (memory.withBank). */
export const baseOf = (ctx) => withBank(ctx.data.base, (ctx.store.get('memory') ?? attach()?.getPlan())?.pins);

/** Per road, by its weeks. */
const roadId = (road) => road?.weeks ?? road;
const DRAFTS = new WeakMap();
export function roadDraft(ctx, road) {
  let d = DRAFTS.get(roadId(road));
  const keep = pairsOf((ctx.store.get('memory') ?? memPlan(ctx))?.pins);
  if (!d) {
    d = E.roadToDraft(road, ctx.data.base, { players: ctx.data.players, keep });
    DRAFTS.set(roadId(road), d);
  }
  return d;
}

/** gw → bank of a road at FPL's prices (engine.planBanks: half-profit sale values, today's buy prices, no lineups) from
 *  baseOf, memoised per road and base. */
const BANKS = new WeakMap();
function banksOf(ctx, road) {
  const base = baseOf(ctx);
  let b = BANKS.get(roadId(road));
  if (b?.base !== base) {
    b = {
      base,
      gw: E.planBanks({ base, players: ctx.data.players, draft: roadDraft(ctx, road), horizon: ctx.data.horizon }),
    };
    BANKS.set(roadId(road), b);
  }
  return b.gw;
}
/** Your transfers as your rules make them, [{out, in}]: a sale with its buy, a slide; each row finds its rule
 *  (pinOfMove). */
export const pairsOf = (pins) =>
  (pins || []).flatMap((p) =>
    p.kind === 'sell' && p.in != null
      ? [{ out: p.player, in: p.in }]
      : p.kind === 'slide'
        ? [{ out: p.out, in: p.player }]
        : [],
  );
/** A week's sales `outs` and buys `ins` paired by position (engine.pairMoves), your transfers as their rules make them
 *  (`keep`: pairsOf); whole pairs only. → [{out, in}] */
export const pairedMoves = (outs, ins, L, keep = []) =>
  E.pairMoves(outs, ins, L, keep).filter((m) => m.out !== null && m.in !== null);
/** A Road week as a ViewWeek (moves paired: pairedMoves; points = the engine's on today's mean xP, the one source of
 *  every gap). bank: the engine's (FPL sale prices) else the road's. keep: pairsOf. */
export function viewOfRoadWeek(w, L, { bank = null, keep = [] } = {}) {
  const xi = ids(w.xi),
    bench = ids(w.bench),
    hits = num(w.hits) ?? 0;
  const moves = pairedMoves(w.out, w.in, L, keep);
  return {
    gw: Number(w.gw),
    xi,
    bench,
    squad: [...xi, ...bench],
    captain: num(w.captain),
    vice: num(w.vice),
    chip: w.chip ?? null,
    bank: bank ?? num(w.bank),
    ft: num(w.ft_avail),
    used: num(w.ft_used),
    hits,
    points: E.weekPoints({ ...w, xi, bench, hits }, L.xp),
    moves,
    in: moves.map((m) => m.in),
    out: moves.map((m) => m.out),
    approx: false,
  };
}
/** An engine state as a ViewWeek (≈). With `L`, a Wildcard's or Free Hit's changes (chip squad vs the week before) pair
 *  as a road's week does (pairedMoves, `keep`). */
export function viewOfState(s, L = null, keep = []) {
  const moves =
    L && SQUAD_CHIPS.has(s.chip)
      ? pairedMoves(s.sold, s.bought, L, keep)
      : s.moves.filter((m) => m.ok).map((m) => ({ out: m.out, in: m.in }));
  return {
    gw: s.gw,
    xi: s.xi,
    bench: s.bench,
    squad: s.squad,
    captain: s.captain,
    vice: s.vice,
    chip: s.chip,
    bank: s.bank,
    ft: s.ft,
    used: s.used,
    hits: s.hits,
    points: s.points,
    moves,
    in: moves.map((m) => m.in),
    out: moves.map((m) => m.out),
    approx: true,
  };
}

/** A phone-only lineup over a week (engine.applyLineup: the one rule GW A as you play it uses too, calls.planFromRoad),
 *  re-scored by the one rule (engine.weekPoints); lineupDelta: what it changes against the plan's own … */
function withLineup(w, lu, L) {
  if (!lu || !['xi', 'bench', 'captain', 'vice'].some((k) => lu[k] != null)) return w;
  const { xi, bench, captain, vice } = E.applyLineup(w, lu, L);
  if (sameSet(xi, w.xi) && sameList(bench, w.bench) && captain === w.captain && vice === w.vice) return w;
  const delta = E.weekPoints({ ...w, xi, bench, captain }, L.xp) - E.weekPoints(w, L.xp);
  return { ...w, xi, bench, captain, vice, points: w.points + delta, lineup: true, lineupDelta: delta };
}
const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
/** Your phone lineup for GW g (memory's frozenLineups first: a frozen GW's, none since Freeze went, 2026-10-12): GW A's
 *  from plan memory, a later GW's from this device. */
const lineupOf = (ctx, I, gp, g) => gp?.frozenLineups?.[g] ?? (g === I.A ? gp?.lineup : lineups(ctx, I)[g]);
/** The frozen GWs of a plan view (memory's frozen), ascending: none since Freeze went (memory.normalizeAccepted thaws
 *  an older plan's); isFrozen(P, g): GW g is one of them. */
export const frozenOf = (P) => P?.mem?.frozen ?? [];
export const isFrozen = (P, g) => frozenOf(P).includes(Number(g));

/** A road with your lineups on its planned weeks (withLineup): what a solve of an alternative is measured in against
 *  your plan (P.weeks), so your subs and armbands never count. → {weeks} */
export function asYours(ctx, road, gp = memPlan(ctx)) {
  const I = info(ctx);
  return {
    weeks: (road?.weeks || [])
      .filter((w) => I.gws.includes(Number(w.gw)))
      .map((w) => withLineup(viewOfRoadWeek(w, I.L), lineupOf(ctx, I, gp, Number(w.gw)), I.L)),
  };
}

let memo = { key: null, P: null };
/** Plan memory hands out a new plan object on every change; some draw nothing (a save's echo, memory.flush): for such a
 *  copy the plan view and its memoised work are kept. */
const SAME_SKIP = new Set(['saving', 'doc']);
const sameMemPlan = (a, b) => {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => SAME_SKIP.has(k) || a[k] === b[k] || JSON.stringify(a[k]) === JSON.stringify(b[k]))
  );
};

/** Plan views a and b for the same team, week, data and rules (pins): a view drawn anew for a bundle sent again (a
 *  first plan's solve landing, a refresh) is the same one, so a solve in flight for it is never let go and asked
 *  again (2026-11-03: a new team's load asked GW11's preparation and the ✕'s refusal up to seven times each). */
export const sameView = (a, b) =>
  a === b ||
  (!!a &&
    !!b &&
    String(a.entry) === String(b.entry) &&
    a.A === b.A &&
    a.b?.version === b.b?.version &&
    (a.pins ?? [])
      .map((p) => p.id)
      .sort()
      .join() ===
      (b.pins ?? [])
        .map((p) => p.id)
        .sort()
        .join());

export function plan(ctx) {
  const I = info(ctx);
  const gp = ctx.store.get('memory') ?? memPlan(ctx);
  if (!I || (!I.base && !ownFirst(ctx, gp))) return null;
  const conn = ctx.store.get('conn')?.state;
  const key = [gp, I.b, I.d, conn, rev];
  if (memo.key && key.every((x, i) => x === memo.key[i])) return memo.P;
  if (memo.key && key.every((x, i) => i === 0 || x === memo.key[i]) && sameMemPlan(gp, memo.key[0])) {
    memo.key = key;
    return memo.P;
  }
  // under the hold, until the solver's first plan for your rules there is nothing to draw: Ahead waits as for the model's plan
  // (renderBaking), never showing the phone's evaluation (owner, 2026-10-26)
  if (gp?.hold && !gp.road?.weeks?.length) return null;
  const ov = ovOf(ctx, I);
  const road = gp?.road?.weeks?.length ? gp.road : I.base;
  const byGw = new Map(road.weeks.map((w) => [Number(w.gw), w]));
  const pins = gp?.pins || [];
  // after a reload, the week the edit being checked changes (memory's pending.edit), not the earliest pin's
  const pendFrom = gp?.pending ? (gp.pending.edit?.gw ?? Math.min(I.end, ...pins.map((p) => num(p.gw) ?? I.A))) : null;
  const from = ov?.from ?? pendFrom;
  // every week is the solver's returned plan (memory's: the model's plan where it fits, or a heal's) with your lineups; while an
  // edit plans, the plan before it with the edit's weeks waiting (shimmer). The phone's own ≈ is never drawn (owner,
  // 2026-10-26)
  const approx = new Set(from == null ? [] : I.gws.filter((g) => g >= from));
  const mark = new Set(from != null && approx.has(from) ? [from] : []);
  const made = pairsOf(pins);
  const weeks = I.gws
    .map((g) => {
      if (!byGw.has(g)) return null;
      const w = viewOfRoadWeek(byGw.get(g), I.L, { bank: banksOf(ctx, road)[g], keep: made });
      w.approx = mark.has(g);
      return withLineup(w, lineupOf(ctx, I, gp, g), I.L);
    })
    .filter(Boolean);
  const total = sum(weeks.map((w) => w.points));
  // hits a shown week takes that its road's rules don't allow, or its planner never priced (memory.forcedHits); never a
  // waiting week's
  const drawn = (list) => list(road).filter((f) => !approx.has(f.gw));
  const forced = drawn((r) => forcedHits(r, I.gws));
  const edited = weeks.filter((w) => w.lineup);
  const lineupGap = edited.length
    ? { delta: sum(edited.map((w) => w.lineupDelta ?? 0)), gws: edited.map((w) => w.gw) }
    : null;
  const comparable = !ov && !gp?.pending && (gp?.source !== 'yours' || (!gp.stale && !!road.objective));
  const bareRoad = bareRef(ctx, I, pins);
  const bare = bareRoad ? new Map(bareRoad.weeks.map((w) => [Number(w.gw), viewOfRoadWeek(w, I.L)])) : null;
  const ok = editable(ctx);
  const P = {
    ...I,
    mem: gp,
    road,
    pins,
    weeks,
    total,
    approx,
    mark,
    forced,
    healing: !!(ov || gp?.pending),
    bare,
    editable: ok,
    why: ok ? '' : OFFLINE_EDIT,
    lineupGap,
    comparable,
  };
  memo = { key, P };
  return P;
}

/** Options solves (optionsRef), per roads version and options: a Road, 'solving', or 'error' (never asked again). */
const OPTIONS = new Map();
/** A background solve's cache key: the roads version and its values (key order aside). */
export const valuesKey = (I, values) => solvedKey(I.b.version, values);

/** Your team as it is, the plan to compare yours with (owner, 2026-10-26): the solver's plan with none of your rules,
 *  one speculative solve per roads version (specRoad). → Road | null */
function bareRef(ctx, I, pins) {
  const own = pins.filter((p) => !derivedPin(p));
  if (!own.length || !specOk(ctx, I)) return null;
  return specRoad(
    ctx,
    I,
    valuesFor(
      ctx,
      [],
      own.map((p) => p.id),
    ),
  );
}
/** A speculative solve can be asked (a solver there, this browser not left behind). */
const specOk = (ctx, I) => !!ctx.api?.solve && !leftBehind(ctx, I);
/** One speculative solve of `values` per roads version (OPTIONS). → Road | null. */
function specRoad(ctx, I, values) {
  const key = valuesKey(I, values);
  const got = OPTIONS.get(key);
  if (got?.weeks) return got;
  if (got || ctx.api.slotBusy?.('spec') || ctx.store.get('conn')?.state === 'offline') return null;
  OPTIONS.set(key, 'solving');
  solveKept(ctx.api, { entry: Number(I.entry), purpose: 'speculative', values }).then(
    (r) => {
      if (r.road) OPTIONS.set(key, r.road);
      else if (r.state === 'error') OPTIONS.set(key, 'error');
      else {
        OPTIONS.delete(key);
        // asked again once the slot is free: the re-draw then asks it (api.whenFree)
        if (r.state === 'superseded')
          ctx.api.whenFree?.('spec').then(() => {
            if (attach()?.ctx === ctx) bump(ctx);
          });
      }
      bump(ctx);
    },
    () => OPTIONS.delete(key),
  );
  return null;
}
