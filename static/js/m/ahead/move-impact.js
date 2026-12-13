import * as E from '../../plan/engine.js';
import { fmt } from '../../ui.js';
import { COPY, statusText } from '../calls.js';
import { freedBy } from './buys.js';
import { MINUS, compare, compareDecision, draftOf, dropMove, flatMoves, weekOf } from './core.js';
import { hitsLater } from './edits.js';
import { asTaken, planBaseline } from './plans/forks.js';
import { SQUAD_CHIPS } from './plans/suggest.js';
import { otherUseOf } from './transfer-alternatives.js';
import { movesInOrder } from './transfer-edits.js';

/**
 * Each of GW g's transfers measured in the order they were made (movesInOrder): the plan with it and the ones before
 * it against the plan with only the ones before it, from GW g on (asTaken). Free transfers go to the first moves, so a
 * hit is the extra move's and the rows add up to the week's gain. Once per plan view and GW. → Map(`${out}>${in}` →
 * {cmp, hit, withIt, without (estimates), dWith, dWithout (drafts)})
 */
const ROWGAINS = new WeakMap();
export function rowGains(ctx, P, w) {
  let by = ROWGAINS.get(P);
  if (!by) {
    by = new Map();
    ROWGAINS.set(P, by);
  }
  if (by.has(w.gw)) return by.get(w.gw);
  const g = w.gw;
  const ms = movesInOrder(P, w);
  // evs[k]: the plan with the week's first k moves (later ones dropped last first); ds[k] its draft (as taken: your
  // saved lineups kept, as a plan row counts them)
  const evs = [planBaseline(ctx, P, g)];
  let d = draftOf(ctx);
  const ds = [d];
  for (let k = ms.length - 1; k >= 0; k--) {
    const dm = flatMoves(d).find((x) => x.gw === g && x.out === ms[k].out) ?? { gw: g, ...ms[k] };
    d = dropMove(d, dm);
    evs.unshift(asTaken(ctx, P, d, g));
    ds.unshift(d);
  }
  const hitsAt = (ev) => ev.gws.find((x) => x.gw === g)?.hits ?? 0;
  const out = new Map(
    ms.map((m, k) => [
      `${m.out}>${m.in}`,
      {
        cmp: compareDecision(ctx, P, g, evs[k + 1], evs[k]),
        hit: Math.max(0, hitsAt(evs[k + 1]) - hitsAt(evs[k])),
        withIt: evs[k + 1],
        without: evs[k],
        dWith: ds[k + 1],
        dWithout: ds[k],
      },
    ]),
  );
  by.set(g, out);
  return out;
}

/** A Why sheet's number set on the sheet's own baseline (owner, 2026-10-22: one baseline per sheet, all vs rolling):
 *  `delta` measured against the same plan as `own` (keeping the player it sells, or your plan as it stands), moved by
 *  the gap between that baseline and the header's (`head`, the same choice against rolling): own − head is what rolling
 *  makes over that plan. Pure. → delta (head null: as it is) */
export const onBase = (delta, own, head = null) => (head == null ? delta : delta - own + head);
/** The When line's weeks (whenOf, against keeping the player it sells) on the header's baseline (`head`, its number
 *  against rolling: onBase, its own week's number the base), so its own week reads the header's number and another week
 *  what moving it there gives against rolling ("GW9 0.0": rolling makes the same move then). Pure. → weeks */
export function whenOnBase(weeks, head = null) {
  const cur = weeks?.find((x) => x.current && x.ok);
  return head == null || !cur
    ? weeks
    : weeks.map((x) => (x.ok ? { ...x, delta: onBase(x.delta, cur.delta, head) } : x));
}

/** If move `m` of GW g's buy misses that GW: the plan with it (dWith) against the plan without it (dWithout) from GW g
 *  on, his GW-g forecast 0 in both and the lineups still picked on the forecasts (engine.evaluate fixedLineups), played
 *  as taken (asTaken). `base`: the same two plans with his forecast → compare + {base}. */
export function ifMisses(ctx, P, g, m, dWith, dWithout) {
  const score = { xp: (id, x) => (id === m.in && x === g ? 0 : P.L.xp(id, x)), fixedLineups: true };
  const base = compareDecision(ctx, P, g, asTaken(ctx, P, dWith, g), asTaken(ctx, P, dWithout, g)).delta;
  return { ...compareDecision(ctx, P, g, asTaken(ctx, P, dWith, g, score), asTaken(ctx, P, dWithout, g, score)), base };
}

/**
 * What a move changes besides its two players' numbers (the Why sheet's list under its table), from the data: "frees
 * £0.2m" (money it takes from the bank, with the bank it takes it from: "£0.3m from the bank (£0.9m in the bank
 * now)"), "−4: the extra transfer", "replaces Szoboszlai → Gibbs-White" (a Forkcast transfer it takes the place of,
 * addYours); the plan with it (withIt) against the plan without it (without), estimates from GW g on. "GW7: 1 FT, not
 * 2" when it changes the next GW's free transfers; "−4 in GW8" for a later week it brings a hit (hitsLater). If its
 * buy misses GW g, and when he plays ("if Bassey misses GW6: −1.2, not +3.4": ifMisses on `drafts`, [with it, without
 * it]). Your transfer (`yours`) beside a better use of its free transfer by more than the noise, against `c`, the
 * sheet's number (otherUseOf). No bench remark (owner, 2026-10-09). `head`: the sheet's own number where its header
 * counts against another baseline than `without` (rolling): the miss and the better use are set on it (onBase) so the
 * sheet has one baseline (owner, 2026-10-22). → [text]
 */
export function whyFacts(
  ctx,
  P,
  g,
  m,
  withIt,
  without,
  { drafts = null, c = null, yours = false, vs = null, head = null } = {},
) {
  const nm = P.L.name;
  const wa = withIt.gws.find((x) => x.gw === g),
    wb = without.gws.find((x) => x.gw === g);
  const nx = P.gws.find((x) => x > g);
  const mv = wa?.moves.find((x) => x.out === m.out && x.in === m.in);
  const hit = (wa?.hits ?? 0) - (wb?.hits ?? 0);
  // a transfer the plan without it makes and the plan with it doesn't (its buy not made that week): one of Forkcast's
  // it takes the place of (addYours), in its week from g on
  const gone = without.gws
    .filter((s) => s.gw >= g)
    .flatMap((s) =>
      s.moves
        .filter(
          (x) =>
            x.ok &&
            !(s.gw === g && x.out === m.out) &&
            !withIt.gws.find((y) => y.gw === s.gw)?.moves.some((y) => y.in === x.in),
        )
        .map((x) => `${nm(x.out)} → ${nm(x.in)}${s.gw === g ? '' : ` in GW${s.gw}`}`),
    );
  const miss = drafts ? ifMisses(ctx, P, g, m, ...drafts) : null;
  const use = yours && c ? otherUseOf(ctx, P, weekOf(P, g), m) : null;
  const better = use && use.cmp.delta > c.delta && E.verdictLabel(use.cmp.delta - c.delta, P.noise) !== 'coin';
  // the bank it spends from: after the week's other transfers where it has some (their money in it), as Replace's
  // header says it (bankNow); your transfer's in your plan as it stands (rowGains' plan with it drops the week's later
  // moves: a buy's funding sale)
  const evB = yours ? planBaseline(ctx, P, g) : withIt;
  const wk = evB.gws.find((x) => x.gw === g);
  const others = (wk?.moves || []).some((x) => x.ok && x.out !== m.out);
  const bank = wk ? COPY.bankNow(fmt.money(wk.bank - freedBy(evB, g, m)), g, P.A, others) : null;
  // the next GW's free transfers read as the bank is: your transfer's in your plan as it stands, and without it there
  // one transfer fewer in its week (engine: evaluate's `used`, nextFt, ftGrant); a choice's with and without (two or
  // more transfers: without all of them, said so: "4 without these 3 transfers")
  const fa = evB.gws.find((x) => x.gw === nx)?.ft;
  const fb = !yours
    ? without.gws.find((x) => x.gw === nx)?.ft
    : wk && nx != null && !SQUAD_CHIPS.has(wk.chip)
      ? E.nextFt(wk.ft, Math.min(wk.ft, Math.max(0, wk.transfers - 1)), E.ftGrant(P.season, nx))
      : null;
  const nOff = yours ? 1 : Math.max(1, (wa?.transfers ?? 0) - (wb?.transfers ?? 0));
  return [
    mv ? COPY.frees(freedBy(withIt, g, m), bank) : null,
    hit > 0 ? `${MINUS}${E.HIT_COST * hit}: the extra transfer` : null,
    gone.length ? COPY.replaces(gone.join(', ')) : null,
    fa != null && fb != null && fa !== fb ? COPY.ftWithout(nx, fa, fb, nOff) : null,
    ...hitsLater(withIt.gws, without.gws, g),
    miss ? COPY.ifMisses(nm(m.in), g, onBase(miss.delta, miss.base, head), head ?? miss.base, vs) : null,
    better
      ? COPY.instead(`${nm(use.out)} → ${nm(use.in)}`, onBase(use.cmp.delta, c.delta, head), head ?? c.delta, vs)
      : null,
  ].filter(Boolean);
}
/** Move m's prices in an estimate's GW g (engine: FPL's sale price, the half-profit rule; the buy's price), as the Why
 *  sheet's table shows them: {in, out, buy, sell}. */
export const pairOf = (ev, g, m) => {
  const x = ev?.gws.find((s) => s.gw === g)?.moves.find((y) => y.out === m.out && y.in === m.in);
  return { in: m.in, out: m.out, buy: x?.buy ?? null, sell: x?.sell ?? null };
};

/** An edit's verdict (`text`, edit's) with player `id`'s FPL flag after it when the edit loses points: a Why sheet
 *  act's reason ("Keeping Scott in GW6 · −7.5 pts · Scott is injured (knee)": keep, veto). */
export const withFlag = (ctx, id, text) => (Q, prev) => {
  const t = text(Q, prev);
  const flag = statusText(Q.L.name(id), Q.L.get(id)?.row);
  return flag && compare(ctx, { weeks: Q.weeks }, { weeks: prev.weeks }).delta <= -0.05 ? `${t} · ${flag}` : t;
};
