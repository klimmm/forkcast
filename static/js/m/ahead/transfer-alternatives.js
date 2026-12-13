import * as E from '../../plan/engine.js';
import { COPY, hitCap } from '../calls.js';
import { pinSell } from '../memory.js';
import { gwMode, inkAt } from './buys.js';
import {
  addMove,
  baseline,
  bestOf,
  compareDecision,
  draftOf,
  dropMove,
  estimate,
  flatMoves,
  isFrozen,
  movedFrom,
  plan,
  problemText,
  squadBefore,
  weekOf,
  wishDrop,
} from './core.js';
import {
  barred,
  buyCandidates,
  clashing,
  edit,
  endingOf,
  keptFrom,
  refusedAt,
  toastOf,
  withPoints,
  withTaken,
} from './edits.js';
import { rowGains } from './move-impact.js';
import { squadWeek } from './pieces.js';
import { modelMoves, planBaseline, takenBy } from './plans.js';
import { fundingOf, movesInOrder, pinOfMove } from './transfer-edits.js';

export function extraWeek(P, g) {
  const w = weekOf(P, g);
  if (!w || squadWeek(w)) return false;
  const n = repicks(P, g) ? w.moves.filter((m) => pinOfMove(P, m)).length : w.moves.length;
  return n > 0 && n >= Math.max(0, w.ft ?? 1);
}

/** GW g is a week Forkcast plans itself (gwMode not 'roll'; never a Wildcard or Free Hit week): it picks its own
 *  transfers there again at each solve, so they give way to one of yours (addYours) and never count as yours
 *  (extraWeek). Under the hold: a week the hold leaves to the planner (memory.holdOf); off it: every week but one a
 *  Roll locks. */
export function repicks(P, g) {
  const w = weekOf(P, g);
  return !!w && !squadWeek(w) && gwMode(P, g) !== 'roll';
}

/**
 * Your sale of `out` for `inn` in GW g added to your plan (addMove on draftOf) as the plan then makes it: in each week
 * from g on that Forkcast re-picks (repicks) where it would bring a hit, one of Forkcast's own transfers there gives
 * way instead (each dropped in turn: a free transfer back), the legal one with the most points; the hit stays a choice
 * only while that week's cap allows it (gwMode: none under 'free', at most n under 'h<n>', else the solver's cap). →
 * addMove's {draft, ev, problem} and `instead` (the first Forkcast transfer it replaces, {gw, out, in} | null).
 * Measures a suggestion's number (suggestionsOf), its Why and When line, and sellFrom. d0: draftOf; measure:
 * addMove's.
 */
export function addYours(ctx, P, g, out, inn, d0 = draftOf(ctx), measure = null) {
  let r = { ...addMove(ctx, d0, g, out, inn, measure), instead: null };
  const before = baseline(ctx, g);
  const hitsAt = (ev, x) => ev.gws.find((s) => s.gw === x)?.hits ?? 0;
  for (const x of P.gws.filter((y) => y >= g && repicks(P, y))) {
    if (hitsAt(r.ev, x) <= hitsAt(before, x)) continue;
    const mode = gwMode(P, x);
    const room = mode === 'free' ? 0 : mode.startsWith('h') ? Number(mode.slice(1)) : (hitCap(P.base) ?? Infinity);
    const drops = new Map();
    for (const m of weekOf(P, x).moves.filter((y) => !pinOfMove(P, { ...y, gw: x }) && (x !== g || y.out !== out))) {
      const dm = flatMoves(r.draft).find((y) => y.gw === x && y.out === m.out && y.in === m.in);
      if (dm) drops.set(dropMove(r.draft, dm), { gw: x, out: m.out, in: m.in });
    }
    const best = bestOf(ctx, [...(hitsAt(r.ev, x) <= room ? [r.draft] : []), ...drops.keys()], g, measure);
    if (best) r = { ...best, instead: r.instead ?? drops.get(best.draft) ?? null };
  }
  return r;
}

/**
 * Your transfer's other buys, for its Why sheet's grid and the week's suggested plans (xferRow, plansOf: the best two
 * each): the same sale in the same GW with another buy, from the suggestions' source (modelMoves: the model's buys for
 * him) and Replace's (buyCandidates) where one gains more than your buy (or, when the model has none for him,
 * Replace's best OWN_ALTS_ALONE), each measured as your row is (rowGains, a hit counted), only those the swap can make
 * (addMove) and none your plan moves from GW g on (movedFrom), best first (those inside the best's noise cheaper
 * first: cheaperFirst), at most OWN_ALTS; `all` (a place you opened: plansOf's placesAsked) every one Replace's tries
 * find. None in a Wildcard / Free Hit week, for a funding sale or the buy it pays for, or for a move no sale of yours
 * makes. A suggested move the week doesn't make yet has the list it will have once taken, measured as its row will be
 * (owner, 2026-10-21). Once per plan view and move. → [{out, in, cmp}]
 */
export const OWN_ALTS = 6;
const OWN_ALT_TRIES = 12; // Replace's best few of his position that fit (buyCandidates' order: mean xP)
const OWN_ALTS_ALONE = 3; // …shown when the model has no other buy for him (a buy you chose yourself)
const OWNALTS = new WeakMap();
export function ownAltsOf(ctx, P, w, m, all = false) {
  const g = w?.gw;
  const made = !!w?.moves.some((x) => x.out === m.out && x.in === m.in);
  if (
    !w ||
    isFrozen(P, g) ||
    squadWeek(w) ||
    (made ? pinOfMove(P, m)?.kind !== 'sell' || fundingOf(P, g, m) : !w.squad.includes(m.out) || w.squad.includes(m.in))
  )
    return [];
  let by = OWNALTS.get(P);
  if (!by) {
    by = new Map();
    OWNALTS.set(P, by);
  }
  const key = `${g}:${m.out}>${m.in}${all ? ':all' : ''}`;
  if (by.has(key)) return by.get(key);
  const d0 = draftOf(ctx);
  // the plan as the row measures it (`d`: the week's moves up to this one, later ones dropped last first; `cut` when
  // some are), against those before it (rowGains); a suggestion's: your plan with it added against your plan
  let rg = null,
    d = d0,
    bank = w.bank ?? 0;
  if (made) {
    rg = rowGains(ctx, P, w).get(`${m.out}>${m.in}`);
    const ms = movesInOrder(P, w);
    const k = ms.findIndex((x) => x.out === m.out && x.in === m.in);
    for (let j = ms.length - 1; j > k; j--)
      d = dropMove(d, flatMoves(d).find((x) => x.gw === g && x.out === ms[j].out) ?? { gw: g, ...ms[j] });
  } else {
    const r = addMove(ctx, d0, g, m.out, m.in, takenBy(ctx, P)),
      without = planBaseline(ctx, P, g);
    if (!r.problem) {
      rg = { cmp: compareDecision(ctx, P, g, r.ev, without), without };
      d = r.draft;
      bank = r.ev.gws.find((s) => s.gw === g)?.bank ?? 0;
    }
  }
  const cut = made && d !== d0;
  let list = [];
  if (rg) {
    const no = barred(P, g),
      refused = refusedAt(P, g);
    const mine = movedFrom(P, g);
    const measure = (ids) =>
      ids
        .flatMap((id) => {
          if (id === m.in || w.squad.includes(id) || mine.has(id) || no.has(id) || refused.has(`${m.out}>${id}`))
            return [];
          const r = addMove(ctx, d, g, m.out, id, takenBy(ctx, P));
          if (r.problem || (cut && addMove(ctx, d0, g, m.out, id).problem)) return [];
          return [{ out: m.out, in: id, cmp: compareDecision(ctx, P, g, r.ev, rg.without) }];
        })
        .sort((a, b) => b.cmp.delta - a.cmp.delta);
    const model = measure([...new Set([...modelMoves(P, g).values()].filter((x) => x.out === m.out).map((x) => x.in))]);
    const room = bank + (P.L.price(m.in) ?? 0) + 1e-6; // the bank after the week, and what its buy costs back
    const fits = buyCandidates(P, { pos: P.L.pos(m.out), from: g, not: [m.in], limit: 80 }).filter(
      (x) => (P.L.price(x) ?? Infinity) <= room,
    );
    const more = measure(fits.slice(0, OWN_ALT_TRIES).filter((id) => !model.some((x) => x.in === id)));
    const better = more.filter((x) => x.cmp.delta > rg.cmp.delta + 0.05);
    list = all
      ? [...model, ...more]
      : model.length || better.length
        ? [...model, ...better]
        : more.slice(0, OWN_ALTS_ALONE);
    list = cheaperFirst(list, P.noise, P.L.price);
  }
  list = list.slice(0, OWN_ALTS);
  by.set(key, list);
  return list;
}

/** A suggestion's (or another buy's) gain: its cmp's, or a bare gain. */
const choiceGain = (x) => x?.cmp?.delta ?? x?.gain ?? 0;
/** Buy c is tied with the row's chosen buy x, inside the noise (engine.verdictLabel of main minus alt is 'coin'): the
 *  cheaper goes first (cheaperFirst). */
export const tiedBuy = (x, c, noise) => !!x && E.verdictLabel(choiceGain(x) - choiceGain(c), noise) === 'coin';
/** One sale's buys best first, those tied with the best (tiedBuy) cheaper first, so a tenth never crowns one of them
 *  (owner, 2026-10-10). price(id) → £m | null (unknown after the known); without it the gain order. Pure. [{in, cmp:
 *  {delta}}] → a new list */
export function cheaperFirst(list, noise = 0, price = null) {
  const out = [...(list || [])].sort((a, b) => choiceGain(b) - choiceGain(a));
  if (!price || !out.length) return out;
  const cost = (x) => price(x.in) ?? Infinity;
  const tied = out.filter((x) => tiedBuy(out[0], x, noise)).sort((a, b) => cost(a) - cost(b));
  return [...tied, ...out.filter((x) => !tied.includes(x))];
}

/**
 * The best single move for the free transfer your transfer `m` of GW g takes, found as the suggestions are
 * (suggestionsOf: the model's moves on the bundle's roads, none barred, kept or moved from GW g on, but this
 * transfer's own two) on the plan without it, measured against that plan as its row is (rowGains' without; addYours,
 * compare). Only while it takes a free transfer (no hit of its own) and the week has none left (extraWeek): none off
 * the hold. Once per plan view and move. → {out, in, cmp} | null
 */
const OTHERUSE = new WeakMap();
export function otherUseOf(ctx, P, w, m) {
  const g = w?.gw;
  if (!P?.mem?.hold || !w || isFrozen(P, g) || squadWeek(w) || !extraWeek(P, g)) return null;
  let by = OTHERUSE.get(P);
  if (!by) {
    by = new Map();
    OTHERUSE.set(P, by);
  }
  const key = `${g}:${m.out}>${m.in}`;
  if (by.has(key)) return by.get(key);
  const rg = rowGains(ctx, P, w).get(`${m.out}>${m.in}`);
  let best = null;
  if (rg && !rg.hit) {
    const into = squadBefore(P, g),
      squad = rg.without.gws.find((s) => s.gw === g)?.squad ?? [];
    const no = barred(P, g),
      refused = refusedAt(P, g),
      kept = keptFrom(P, g),
      mine = movedFrom(P, g);
    mine.delete(m.out);
    mine.delete(m.in);
    for (const x of modelMoves(P, g, { now: true }).values()) {
      if (
        (x.out === m.out && x.in === m.in) ||
        !into.includes(x.out) ||
        !squad.includes(x.out) ||
        squad.includes(x.in) ||
        mine.has(x.out) ||
        mine.has(x.in) ||
        no.has(x.in) ||
        refused.has(`${x.out}>${x.in}`) ||
        kept.has(x.out)
      )
        continue;
      const r = addYours(ctx, P, g, x.out, x.in, rg.dWithout, takenBy(ctx, P));
      if (r.problem) continue;
      const cmp = compareDecision(ctx, P, g, r.ev, rg.without);
      if (!best || cmp.delta > best.cmp.delta) best = { out: x.out, in: x.in, cmp };
    }
  }
  by.set(key, best);
  return best;
}

// ---------------------------------------------------------------- When: the same move in another GW

/** Your draft without your GW-g transfer m (dropMove), your lineups from GW `from` on gone with it (they name its players). */
function draftWithout(ctx, P, g, m, from = -Infinity) {
  const d0 = draftOf(ctx);
  let d = dropMove(d0, flatMoves(d0).find((x) => x.gw === g && x.out === m.out) ?? { gw: g, out: m.out, in: m.in });
  for (const x of P.gws) if (x >= from && d.lineups?.[x]) d = E.setLineup(d, x, null);
  return d;
}

/**
 * The Why sheet's When line: the same move made in each GW of the plan's window, P.A to P.end, each measured as the
 * sheet's own number is: your plan without it (dropMove), then the move added in that GW, against your plan without it
 * at all (so two weeks differ by what moving it there does; lineups left to the engine from GW A on in both); its own
 * GW is the move's own number (rowGains). Never the sheet's "vs rolling" number (owner, 2026-10-19).
 * A GW where the move can't be made is {ok: false} ("—"): the bank, club limit or squad can't take it (addMove's
 * problem), it is GW A under way (inkAt) or its own GW, or a Wildcard or Free Hit week. Single moves under the hold
 * only: null for a funding sale or the buy it pays for, a move no sale of yours makes, or a squad week's change.
 * m: {gw (the move's own GW), out, in}. → [{gw, ok, current, delta, label}] | null
 */
export function whenOf(ctx, P, m) {
  const g = Number(m.gw);
  const w = weekOf(P, g);
  if (!P?.mem?.hold || !w || squadWeek(w) || pinOfMove(P, m)?.kind !== 'sell' || fundingOf(P, g, m)) return null;
  const d = draftWithout(ctx, P, g, m);
  const without = estimate(ctx, d, P.A);
  const own = rowGains(ctx, P, w).get(`${m.out}>${m.in}`)?.cmp ?? null;
  return P.gws.map((x) => {
    const current = x === g;
    const no = { gw: x, ok: false, current, delta: null, label: null };
    const wx = weekOf(P, x);
    if (current && own) return { gw: x, ok: true, current, delta: own.delta, label: own.label }; // made there, frozen or not
    if (!wx || inkAt(ctx, P, x) || squadWeek(wx) || inkAt(ctx, P, g)) return no;
    const r = addMove(ctx, d, x, m.out, m.in);
    if (r.problem) return no;
    const c = compareDecision(ctx, P, x, r.ev, without);
    return { gw: x, ok: true, current, delta: c.delta, label: c.label };
  });
}

/**
 * Your transfer m ({gw, out, in}) made in GW g2 instead, keeping its buy, in ONE edit (one Undo): its sale rule
 * (memory.pinSell, sell:<out>) dropped and made again from g2, checked first on your plan without it (dropMove) with
 * it added in g2 (addMove). Made again it is your newest rule, so in a week with a transfer of yours already it is the
 * extra one (rowGains). A rule of yours it contradicts goes and is named (withTaken); a move into GW A under way is
 * refused (memory.inkOf; one out of it is never offered: whenOf, whyActs). Toast "Chilwell → Bassey moved to GW7 ·
 * −2.2 pts" (vsPrev) with Undo. → bool
 */
export function moveTo(ctx, m, g2) {
  const P = plan(ctx);
  const g = Number(m.gw),
    to = Number(g2);
  const pin = P ? pinOfMove(P, m) : null;
  if (
    !P ||
    to === g ||
    !P.gws.includes(to) ||
    pin?.kind !== 'sell' ||
    !weekOf(P, g)?.moves.some((x) => x.out === m.out && x.in === m.in)
  )
    return false;
  const nm = P.L.name;
  const lo = Math.min(g, to);
  const d = draftWithout(ctx, P, g, m, lo);
  const r = addMove(ctx, d, to, m.out, m.in);
  if (r.problem) {
    toastOf(ctx)(problemText(ctx, r.problem, nm(m.in)), 'warn');
    return false;
  }
  const next = pinSell(m.out, to, P.end, { in: m.in, label: `${nm(m.out)} → ${nm(m.in)} from GW${to}` });
  const taken = clashing(P, next).filter((q) => q.id !== pin.id);
  const what = withTaken(P, COPY.movedTo(`${nm(m.out)} → ${nm(m.in)}`, to), taken);
  // its row leaves the week on screen: its points even when it lands at once (B24's premise fails)
  return edit(ctx, {
    pins: [next],
    drop: [pin.id, ...wishDrop(P, m.in), ...taken.map((q) => q.id)],
    from: lo,
    what,
    taken,
    text: withPoints(ctx, what, (Q, prev) => endingOf(Q, prev, to, { own: m.out })),
  });
}
