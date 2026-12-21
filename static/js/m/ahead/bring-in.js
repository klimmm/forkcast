// Bring a player in, from pitch selection to applying the transfer and its undo.

import { COPY } from '../calls.js';
import { pinRefusal, pinSell } from '../memory.js';
import {
  OFFLINE_EDIT,
  asYours,
  compareDecision,
  solverWeeks,
  editable,
  ids,
  pairedMoves,
  plan,
  problemText,
  sameView,
  solveFor,
  weekOf,
  wishDrop,
  wishPin,
} from './core.js';
import { asksOf, clashing, edit, endingOf, ruleOf, sub, subChoices, toastOf, vsPrev, withTaken } from './edits.js';
import { forecastGain, pairMovesOf } from './presolve.js';
import { squadWeek } from './pieces.js';
import { inkAt } from './live-week.js';
import { buyPlan, laterBuys, saleBuy, saleOptions } from './buy-plan.js';

/**
 * Player `id` in from GW g as buyPlan found him (bp, 'one' or an asked 'two'): his sale, and with 'two' the sale that
 * frees the money (marked `funds`: its row says so, its Why weighs it with the buy, its × takes that buy with it:
 * removeMove), as sales of yours (memory.pinSell): one edit, one Undo. Under the hold no week becomes the planner's
 * and no hits rule is set; the toast names what came in, the points, a hit and a new GW-g captain. → bool
 */
export function bringIn(ctx, id, g, bp) {
  const P = plan(ctx);
  if (bp?.kind === 'pick') {
    // his wish pin with the solve that made it (any week's: holdBuy), the rules wishSolve solved without off
    // (bringInTakes); a wish of him it replaces (another week's, one he came with) is named too: one wish a player
    const pins = (bp.players ?? [id]).map((player) => wishPin(P, player, g));
    const replaced = asksOf(P).filter((q) =>
      pins.some((pin) => q.id === pin.id && JSON.stringify(q.must) !== JSON.stringify(pin.must)),
    );
    const taken = [...new Map([...bringInTakes(P, id, g, bp), ...replaced].map((q) => [q.id, q])).values()];
    const what = withTaken(P, pins.map((pin) => pin.label).join(', '), taken);
    return edit(ctx, {
      pins: pins.map((pin) => tookBy(bp.refusals?.length ? { ...pin, purchaseRefusals: bp.refusals } : pin, taken)),
      drop: [...pins.map((pin) => pin.id), ...taken.map((q) => q.id)],
      road: bp.road,
      from: g,
      what,
      taken,
      text: vsPrev(ctx, what, { total: true }),
    });
  }
  if (!bp || (bp.kind !== 'one' && bp.kind !== 'two')) return false;
  const nm = P.L.name;
  const pins = buyPins(P, id, g, bp);
  const funds = fundsOf(bp);
  const taken = bringInTakes(P, id, g, bp);
  const what = withTaken(
    P,
    funds.length
      ? COPY.cameIn([id, ...funds.map((f) => f.in)].map(nm), g === P.A ? null : g)
      : COPY.cameInFor(nm(id), nm(bp.out), g === P.A ? null : g),
    taken,
  );
  return edit(ctx, {
    pins: pins.map((p) => tookBy(p, taken)),
    drop: [...wishDrop(P, id), ...funds.flatMap((f) => wishDrop(P, f.in)), ...taken.map((q) => q.id)],
    from: g,
    what,
    taken,
    ending: (Q, prev) => endingOf(Q, prev, g, { own: bp.out, named: funds }),
  });
}

/** Pin p with the rules of yours its bring-in took back (`took`, as they were), so the card's Undo transfer (presolve.js
 *  undoLastTransfer) puts them back as the toast's Undo does (qa-tk125 f15-onetap: "Not Steele" lost by Undo transfer). */
const tookBy = (p, taken) => (taken.length ? { ...p, took: taken.map((q) => structuredClone(q)) } : p);
/** Bring in a player's second step (owner, 2026-11-05): he is chosen and the pitch of GW g asks who he replaces, nothing
 *  solved till he is on it; or a sub's (kind 'sub', chooseSub): who he swaps with. → {id, g, team, kind?} while it asks
 *  (for GW g, given), else null */
const teamKey = (P) => `${P.entry}|${P.A}`;
export const choosing = (ctx, P, g = null) => {
  const b = ctx.store.get('bringing');
  return b && P && b.team === teamKey(P) && (!b.P || sameView(b.P, P)) && (g == null || b.g === g) ? b : null;
};
export function pitchChoice(ctx, P, g = null) {
  const pick = choosing(ctx, P, g);
  return pick?.bp || pick?.pending || pick?.players ? null : pick;
}
export function setChoice(ctx, P, choice) {
  const pick = { ...choice, team: teamKey(P) };
  ctx.store.set('bringing', pick);
  return pick;
}
export function previousChoice(ctx, pick) {
  if (choosing(ctx, plan(ctx)) === pick) ctx.store.set('bringing', pick.previous ?? null);
}
export const choiceCanReset = (pick) => !!pick?.previous;
export const stopChoosing = (ctx) => ctx.store.set('bringing', null);
/** Who player `id` can replace in GW g: every sale of his position but one the club limit stops, `short` what the money
 *  lacks (saleBuy makes it all the same). → [{out, short}] */
export const replaceable = (ctx, id, g) =>
  saleOptions(ctx, id, g)
    .filter((x) => !x.problem || x.problem.code === 'budget')
    .map((x) => ({ out: x.out, short: x.problem?.short ?? 0 }));
/** The players the pitch lights while it asks (choosing's b): who he can replace, or swap with. → [id] */
export const choosable = (ctx, b) =>
  b.kind === 'sub'
    ? subChoices(ctx, plan(ctx), b.g, b.id).map((c) => c.id)
    : replaceable(ctx, b.id, b.g).map((x) => x.out);
export const canChooseSub = (ctx, P, id, g) =>
  !!P?.editable && !inkAt(ctx, P, g) && subChoices(ctx, P, g, id).length > 0;
/** A sub on the pitch (owner, 2026-11-12, "highlight players to choose to replace on pitch when sub instead of showing
 *  list"): player `id` of GW g's lineup chosen, the pitch lights who he can swap with (subChoices); a tap on one makes
 *  the sub (replaceWith). Choosing restores the plan’s own lineup before highlighting its legal swaps. → bool */
export function chooseSub(ctx, id, g) {
  const P = plan(ctx);
  if (!canChooseSub(ctx, P, id, g)) return false;
  setChoice(ctx, P, { kind: 'sub', id: Number(id), g });
  return true;
}
/** His + on the Bring in list: the pitch asks who he replaces; a Wildcard or Free Hit week has no sale to choose, him in
 *  its squad at once; no one he can replace, the reason. → bool (the sheet may go) */
export function chooseOnPitch(ctx, id, g) {
  const P = plan(ctx);
  if (!editable(ctx)) {
    toastOf(ctx)(OFFLINE_EDIT, 'warn');
    return false;
  }
  if (squadWeek(weekOf(P, g))) return bringIn(ctx, id, g, { kind: 'pick', in: Number(id), road: null });
  const current = choosing(ctx, P, g);
  if (current?.bp || current?.players) {
    const selected = current.players ?? [current.id];
    if (!selected.includes(Number(id))) {
      const players = [...selected, Number(id)];
      const previous = current.bp && !current.pending ? current : current.previous;
      const pick = setChoice(ctx, P, { id: Number(id), g, players, previous });
      void suggestPurchase(ctx, pick);
    }
    return true;
  }
  if (!replaceable(ctx, id, g).length) {
    sayBuyProblem(ctx, P, id, buyPlan(ctx, id, g), 'info');
    return false;
  }
  setChoice(ctx, P, { id: Number(id), g });
  return true;
}
/** Preview the solver's purchase without editing the plan. Ignore a late result after a cancel or another pick. */
export async function suggestPurchase(ctx, pick) {
  const P = plan(ctx);
  if (choosing(ctx, P) !== pick || pick.kind === 'sub' || pick.pending || !P.editable) return;
  const refusals = [...(pick.bp?.refusals ?? [])];
  if (pick.bp) {
    const { moves } = weekWith(P, pick.g, { bp: pick.bp });
    refusals.push(
      pinRefusal(moves, pick.g, {
        label: `Skip ${moves.map((m) => `${P.L.name(m.out)} → ${P.L.name(m.in)}`).join(', ')} in GW${pick.g}`,
      }),
    );
  }
  const pending = setChoice(ctx, P, { ...pick, previous: pick, pending: true, error: null });
  let bp = null,
    exhausted = false;
  /** @type {string} */
  let error = COPY.unfinished;
  try {
    const players = pick.players ?? [pick.id];
    const res = await solveWishes(ctx, P, players, pick.g, 'wish', refusals);
    if (choosing(ctx, plan(ctx)) !== pending) return;
    if (res?.road) {
      const candidate = holdBuy(ctx, pick.id, pick.g, res.road);
      if (candidate?.kind === 'pick') {
        const incoming = new Set(weekWith(P, pick.g, { bp: candidate })?.moves.map((m) => m.in));
        if (players.every((player) => incoming.has(player))) bp = { ...candidate, players, refusals };
      }
    }
    if (res?.error?.code === 'infeasible') {
      exhausted = !!pick.bp;
      error = exhausted ? COPY.noOtherPurchase : COPY.infeasible(pick.g);
    }
  } catch {
    /* Keep manual selection and retry available. */
  }
  if (choosing(ctx, plan(ctx)) === pending)
    setChoice(ctx, P, {
      ...pick,
      previous: bp && (!pick.players || pick.bp) ? pick : pick.previous,
      bp: bp ?? pick.bp,
      exhausted,
      error: bp ? null : error,
    });
}
/** Adapt a completed buy-constrained solve to the same offer consumed by the week ticket. */
export function purchaseOffer(ctx, P, pick) {
  if (!pick?.bp || pick.pending) return null;
  const { bp, id, g } = pick;
  const { moves } = weekWith(P, g, { bp });
  const gws = solverWeeks(P, g, P.gws);
  return {
    candidate: { pl: bp, e: { adds: moves } },
    pts: forecastGain(gws, P.weeks, asYours(ctx, bp.road).weeks),
    rounds: gws.length,
    vs: COPY.planVs(true),
    notice: [pick.error, removesText(P, bringInTakes(P, id, g, bp))].filter(Boolean).join(' '),
    exhausted: pick.exhausted,
    another: () => suggestPurchase(ctx, pick),
    take: () => {
      if (choosing(ctx, plan(ctx), g) === pick && bringIn(ctx, id, g, bp)) stopChoosing(ctx);
    },
  };
}
/** The move a tap on the pitch made, while its solve is out: the card says it and the pitch shows it at once, nothing being
 *  solved before that tap. → {g, out, in} | null */
let PLACED = null;
export const placedAt = (g) => (PLACED?.g === g ? PLACED : null);
export const placedDone = () => {
  PLACED = null;
};
/** A player tapped on the pitch while it asks: him out, the chosen player in (a sub's: the two swapped); one who can't go
 *  is no answer. → bool */
export function replaceWith(ctx, out) {
  const P = plan(ctx),
    b = pitchChoice(ctx, P);
  if (!b || !choosable(ctx, b).includes(Number(out))) return false;
  if (b.kind === 'sub') {
    stopChoosing(ctx);
    return sub(ctx, b.g, b.id, out);
  }
  const bp = saleBuy(ctx, b.id, b.g, out);
  if (bp.kind !== 'one') {
    sayBuyProblem(ctx, P, b.id, bp, 'info');
    return false;
  }
  stopChoosing(ctx);
  PLACED = { g: b.g, out: Number(out), in: b.id };
  const made = bringIn(ctx, b.id, b.g, bp);
  if (!made) placedDone();
  return made;
}

/** A bring-in's other sales: [{out, in}] (buyPlan's one `fund`). */
const fundsOf = (bp) => (bp.fund ? [bp.fund] : []);
/** What transfer m (a sale's `out`) frees in GW g on estimate ev: its sale less its buy, £m (below 0 it spends). */
export const freedBy = (ev, g, m) => {
  const x = ev?.gws.find((s) => s.gw === g)?.moves.find((y) => y.out === m.out);
  return (x?.sell ?? 0) - (x?.buy ?? 0);
};
/** A bring-in's sales as your exact transfers (memory.pinSell): his, then each other sale, marked `funds` only when it
 *  frees money. */
const buyPins = (P, id, g, bp) => [
  {
    ...pinSell(bp.out, g, P.end, { in: id, label: `${P.L.name(bp.out)} → ${P.L.name(id)} from GW${g}` }),
    manual: true,
  },
  ...fundsOf(bp).map((f) =>
    pinSell(f.out, g, P.end, {
      in: f.in,
      funds: freedBy(bp.ev, g, f) > 0 ? Number(id) : null,
      label: `${P.L.name(f.out)} → ${P.L.name(f.in)} from GW${g}`,
    }),
  ),
];
/** Your later buy of player `id` (a sale of yours for him after GW g) and the sales that fund it, that GW: [Pin]. Him
 *  from GW g voids that buy (addMove) and leaves its money moves paying for nothing, so they go with it, named. */
/** "Him from GW g" solved as the tap would leave your rules (Add a player's weeks): his wish pin, your later buy of him
 *  and its funding off (laterBuys: the tap takes them back, bringInTakes). → solveFor */
// the rules its tap takes back left out of the solve too (bringInTakes): your later buy of him (laterBuys) and every
// rule his wish clashes with, a Roll of yours in GW g first
const solveWishes = (ctx, P, players, g, purpose, refusals) =>
  solveFor(
    ctx,
    [...players.map((player) => wishPin(P, player, g)), ...refusals],
    purpose,
    players.flatMap((player) => wishTakes(P, player, g).map((p) => p.id)),
  );
export const wishSolve = (ctx, P, id, g, purpose, refusals = []) => solveWishes(ctx, P, [id], g, purpose, refusals);
/** The rules of yours his wish from GW g takes back, each once: the ones it clashes with, a Roll of yours in GW g first,
 *  and your later buy of him with its funding (laterBuys). wishSolve solves without them and a 'pick' tap drops them
 *  (bringInTakes), so the road it lands is the plan of the rules it leaves. → [Pin] */
const wishTakes = (P, id, g) => [
  ...new Map([...clashing(P, wishPin(P, id, g)), ...laterBuys(P, id, g)].map((p) => [p.id, p])).values(),
];
/** The rules of yours bringing `id` in from GW g as bp takes back: the asks its sales contradict (clashing) and your
 *  later buy of him with its funding (laterBuys), never one its own sales replace. bringIn drops them, its verdict
 *  names them (withTaken), and Add a player names them before the tap. → [Pin] */
export function bringInTakes(P, id, g, bp) {
  if (bp?.kind === 'pick')
    return [
      ...new Map((bp.players ?? [id]).flatMap((player) => wishTakes(P, player, g).map((p) => [p.id, p]))).values(),
    ];
  const pins = buyPins(P, id, g, bp);
  const ids = new Set(pins.map((p) => p.id));
  // (a sale of a player your own earlier sale bought (q.in) is its next transfer, never a clash: the earlier buy stands,
  // its keep of him ending the week before (composePins: the newer rule wins from its week); taken back it left the
  // sale of a player never bought, and no plan fit; card-audit 1110, 383130 GW11 395692 → 332867, GW12 332867 → 123761)
  const ownBuy = (q, p) =>
    q.kind === 'sell' &&
    p.kind === 'sell' &&
    q.in != null &&
    Number(q.in) === Number(p.player) &&
    Number(q.gw) < Number(p.gw);
  return [
    ...new Map(
      [...pins.flatMap((p) => clashing(P, p).filter((q) => !ownBuy(q, p))), ...laterBuys(P, id, g)]
        .filter((q) => !ids.has(q.id))
        .map((q) => [q.id, q]),
    ).values(),
  ];
}
/** Rules of yours `pins` a tap takes back, said before it in their chips' words (ruleOf): "It removes “Sell Saka from
 *  GW7 for Palmer”, …", '' with none (Add a player's line). */
export const removesText = (P, pins) =>
  pins.length ? `It removes ${pins.map((q) => `“${ruleOf(P, q).text}”`).join(', ')}.` : '';
/** Him from GW g as Add a player's week button makes him: a solve's road for him (wishSolve) is his wish pin with that
 *  road ('pick': pickOfRoad), in every week as a Wildcard's or Free Hit's always was, so the sale for him and the money
 *  are the solver's and your rules say only "him from GW g" (owner, 2026-10-29: never the sales or buys that fund him);
 *  without a road the phone's buy (buyPlan: his best sale, or with one more that funds it). → buyPlan's shape | null */
export function holdBuy(ctx, id, g, road = null) {
  const P = plan(ctx);
  if (!P) return null;
  return road ? pickOfRoad(ctx, P, id, g, road) : buyPlan(ctx, id, g);
}

/** A week's solve with him in from GW g (wishSolve: his wish pin; in a Wildcard or Free Hit week, in its squad) as a
 *  buyPlan of its own kind, 'pick': that road against your plan (cmp), the hits it takes there more than now; bringIn
 *  makes it his wish pin with that road, so the plan is the solve at once. */
function pickOfRoad(ctx, P, id, g, road) {
  const rw = (road.weeks || []).find((x) => Number(x.gw) === Number(g));
  if (!ids([...(rw?.xi || []), ...(rw?.bench || [])]).includes(Number(id))) return buyPlan(ctx, id, g);
  return {
    kind: 'pick',
    in: Number(id),
    road,
    cmp: compareDecision(ctx, P, g, asYours(ctx, road), { weeks: P.weeks }),
    hits: Math.max(0, (rw?.hits ?? 0) - (weekOf(P, g)?.hits ?? 0)),
  };
}

/** GW g with player `id` brought in: the moves your plan doesn't make yet, and the WEEK's transfers and hits in all (a
 *  bp's hits are those he adds, a road's the week's own): road, a solve's GW g; else bp, a buy (buyPlan) as its sale
 *  and funding sales; a chip week's pick, its changes to that squad (`chip`). → {moves, n, hits, chip} | null */
export function weekWith(P, g, { road = null, bp = null } = {}) {
  const chip = squadWeek(weekOf(P, g));
  if (bp?.kind === 'pick' && chip) {
    // a Wildcard or Free Hit week's pick (pickOfRoad): who leaves that week's chip squad for whom, and how many such
    // changes (never the chip's own transfers against the week before)
    const w = (bp.road.weeks || []).find((x) => Number(x.gw) === g);
    if (!w) return null;
    const now = weekOf(P, g)?.squad ?? [],
      sq = ids([...(w.xi || []), ...(w.bench || [])]);
    const moves = pairedMoves(
      now.filter((x) => !sq.includes(x)),
      sq.filter((x) => !now.includes(x)),
      P.L,
    );
    return { moves, n: moves.length, hits: w.hits ?? 0, chip };
  }
  // (another week's pick: its road's GW g, the solver's transfers there)
  const rd = road ?? (bp?.kind === 'pick' ? bp.road : null);
  if (rd) {
    const w = (rd.weeks || []).find((x) => Number(x.gw) === g);
    if (!w) return null;
    return { moves: pairMovesOf(rd, g, weekOf(P, g)?.moves ?? [], P.L), n: (w.in || []).length, hits: w.hits ?? 0 };
  }
  if (bp?.kind !== 'one' && bp?.kind !== 'two') return null;
  const w = bp.ev.gws.find((s) => s.gw === g);
  return { moves: [{ out: bp.out, in: bp.in }, ...fundsOf(bp)], n: w?.transfers ?? 0, hits: w?.hits ?? 0 };
}

/** How player `id` comes in from GW g in words, every move it makes and then the week's transfers and hit (weekWith):
 *  "Scott → B.Fernandes · Haaland → Thiago · 2 transfers, −4". The one description Add a player shows before the tap
 *  (owner, 2026-10-09). */
export function inWords(P, g, how) {
  const nm = (x) => (x == null ? '—' : P.L.name(x));
  const w = weekWith(P, g, how);
  if (!w?.moves.length) return null;
  const said = (ms) => ms.map((m) => `${nm(m.out)} → ${nm(m.in)}`);
  return [
    ...said(w.moves),
    w.chip ? COPY.chipChanges(w.chip, w.n) : `${w.n} transfer${w.n === 1 ? '' : 's'}, ${COPY.hitsIn(w.hits)}`,
  ].join(' · ');
}

/** Why `id` can't come in from GW g (a buyPlan 'none'), in one line: in your team already, the money even with one more
 *  sale ("Try GW7" only when GW7 fits him), the club limit, every sale kept, or no plan. */
export function buyProblem(ctx, P, id, bp) {
  const p = bp?.problem;
  const g = p?.gw ?? P.A;
  if (p?.code === 'owned') return COPY.inTeam(P.L.name(id));
  if (p?.code === 'club' || p?.code === 'kept') return problemText(ctx, p);
  if (p?.code === 'budget') {
    const next = fitsLater(ctx, P, id, bp);
    return COPY.noFit(P.L.name(id), p.short, g, next);
  }
  return COPY.infeasible(g);
}
/** The later week buyProblem names for a buy the money stops ("He fits in GW7"): the first after it one sale pays for
 *  him in (buyPlan 'one'), else null. */
export const fitsLater = (ctx, P, id, bp) =>
  bp?.problem?.code !== 'budget'
    ? null
    : (P.gws.find((x) => x > (bp.problem.gw ?? P.A) && buyPlan(ctx, id, x).kind === 'one') ?? null);
/** Him from the later week a money refusal names (fitsLater), exactly the buy the other doors make there (buyPlan 'one'
 *  → bringIn, as Add a player's pill); then every sheet closes and Ahead opens on that week at its top, as theirs do
 *  (the address replaced, no new entry; owner, 2026-10-10). → bool */
export function bringInFrom(ctx, id, g) {
  if (!bringIn(ctx, id, g, buyPlan(ctx, id, g))) return false;
  ctx.sheets?.closeAll();
  ctx.navigate?.('ahead', { gw: g }, { replace: true, top: true });
  return true;
}
/** buyProblem as a toast (kind as its caller's), with "Bring in from GW7" (bringInFrom) when it names a later week. */
export function sayBuyProblem(ctx, P, id, bp, kind = 'warn') {
  const next = fitsLater(ctx, P, id, bp);
  toastOf(ctx)(
    buyProblem(ctx, P, id, bp),
    kind,
    next == null ? {} : { action: { label: COPY.bringIn(null, next), onClick: () => bringInFrom(ctx, id, next) } },
  );
}
/** A buyPlan 'none' a solve may still get round with more sales (the money, a club's limit), so Add a player solves it;
 *  any other (in your team, every sale kept) is said at once. */
export const solvesRound = (bp) => bp?.kind === 'none' && ['budget', 'club', 'chip'].includes(bp.problem?.code);
