import * as E from '../../plan/engine.js';
import { chipName, fmt } from '../../ui.js';
import { COPY, shownDelta } from '../calls.js';
import { isExact, isRoll, pinRoll, pinSell, rollKeeps } from '../memory.js';
import { freedBy, isLive, lineupMoved } from './buys.js';
import {
  MINUS,
  WHY_SHEET,
  draftOf,
  dropDrafted,
  estimate,
  flatMoves,
  isPick,
  noteRemoved,
  num,
  pairsOf,
  plan,
  problemOf,
  problemText,
  sameMove,
  weekOf,
  whyAct,
  wishDrop,
  withLaterChipSquads,
  withMoves,
} from './core.js';
import {
  asksOf,
  autoRuleName,
  chainOf,
  chipBackOf,
  chipEdit,
  chipOffParts,
  chipWords,
  clashing,
  edit,
  endingOf,
  keep,
  saidNow,
  sayAgain,
  toastOf,
  withPoints,
  withTaken,
} from './edits.js';
import { squadWeek } from './pieces.js';
import { SQUAD_CHIPS, choiceVs, plansListed, weekRollOf } from './plans.js';
import { AHEAD, rulesKey } from './presolve-state.js';
import { DRY, movesKey, windowRounds } from './presolve.js';
import { repicks } from './transfer-alternatives.js';

/** What a suggested plan's + takes in GW g (owner, 2026-10-12: only this week's moves): its GW-g moves not yet yours
 *  (`own`), its GW-g chip (`chips`, [[g, chip]]) and your GW-g transfers it doesn't make (`gone`). Its later weeks are
 *  Forkcast's follow-up, never taken: the number's while Forkcast makes your transfers, never under the hold (plansOf's
 *  `alone`). Pure. */
export function planTake(P, g, pl) {
  const chip = pl.chips?.[g] ?? null;
  // a move of yours the plan's choice keeps stays yours only when exact (an open sale, "Let Forkcast choose", is made
  // the choice's: the week's Roll caps it at exactly these moves, addPlan)
  const own = SQUAD_CHIPS.has(chip)
    ? []
    : pl.moves.filter((m) => m.gw === g && !(isYours(P, m) && isExact(pinOfMove(P, m))));
  // `back`: your Wildcard or Free Hit there that it doesn't play, taken off (chipBackOf; owner, 2026-10-13)
  return { own, chips: chip ? [[g, chip]] : [], gone: yoursTakenBack(P, g, pl.moves), back: chipBackOf(P, g, pl) };
}
/** The rules of yours (ids) that make the GW-g transfers a choice's + takes back (planTake's `gone`): its + drops them
 *  (addPlan). */
export const goneIds = (P, gone) => [...new Set(gone.map((m) => pinOfMove(P, m)?.id).filter(Boolean))];
/** Your transfers as the rules a choice's + leaves make them (pairsOf, less goneIds'): how the Week sheet pairs GW g
 *  once it is taken (viewOfRoadWeek), so its Why sheet pairs a Wildcard's or Free Hit's changes so before
 *  (squadChanges). Pure. → [{out, in}] */
export function takenKeep(P, g, pl) {
  const gone = new Set(goneIds(P, planTake(P, g, pl).gone));
  return pairsOf(P.pins.filter((p) => !gone.has(p.id)));
}
/** The draft taking GW g's choice makes on `base` (the plan's draft, its GW-g chip with it; or yours): GW g's moves
 *  `now`, your plan's weeks before g, and after g only the moves the + keeps (a transfer of yours, a Wildcard's or Free
 *  Hit's squad); Forkcast's own later moves are the next solve's (owner, 2026-10-13: "Same list, both modes"). One rule
 *  for the +'s draft (addPlan) and the list's (fitsAt). A later week your wish makes the planner's is kept whole as
 *  your plan has it, his buy with the sale that pays for him (owner, 2026-10-29), but a move of it the choice makes
 *  earlier goes (madeEarlier; owner, 2026-10-30). */
export function planTakeDraft(ctx, P, g, base, now) {
  const wished = wishWeeks(P);
  const keeps = (m) =>
    m.gw < g ||
    (m.gw > g && !squadWeek(weekOf(P, m.gw)) && (!!pinOfMove(P, m) || wished.has(m.gw)) && !madeEarlier(now, m));
  const draft = withMoves(base, [...flatMoves(draftOf(ctx)).filter(keeps), ...now]);
  return withLaterChipSquads(ctx, P, g, draft);
}
/** Whether later move m sells or buys a player the moves `ms` (a choice's, made earlier) moved already: it is one of
 *  them made earlier, so it goes from its later week, as addMove takes it (planOfRoad, planTakeDraft). Pure. */
export const madeEarlier = (ms, m) => ms.some((y) => y.out === m.out || y.in === m.in);
/** The GWs a wish of yours makes the planner's (him from then: Add a player's button; never a chip week's pick). */
export const wishWeeks = (P) =>
  new Set(
    asksOf(P)
      .filter((p) => p.kind === 'wish' && !isPick(p))
      .map((p) => Number(p.gw)),
  );

/** Draft `base` with GW g's week taken from draft `from`: its moves, its chip and its saved lineup, every other week
 *  `base`'s (a Free Hit's week alone on the roll plan's later weeks, its squad reverting after it: plansOf's chipOf).
 *  Pure. */
export const weekOnto = (base, from, g) => {
  const d = withMoves(base, [
    ...flatMoves(base).filter((m) => m.gw !== g),
    ...flatMoves(from).filter((m) => m.gw === g),
  ]);
  const c = E.setLineup(E.setChip(d, g, from.chips?.[g] ?? null), g, null),
    lu = from.lineups?.[g];
  return lu ? E.setLineup(c, g, lu) : c;
};

/** A suggested plan's GW g taken (plansOf; planTake): each of its GW-g moves not yet yours your exact transfer from GW
 *  g (memory.pinSell), a player it buys whom a later transfer of yours sells held only until the GW before that sale;
 *  your GW-g transfers it doesn't make taken back, and in a week Forkcast re-picks under a hits rule of yours that rule
 *  too; a Wildcard or Free Hit it plays planned as useChip plans it (chipEdit); a rule of yours a move contradicts, or
 *  a hits limit below the week's hits, taken back (withTaken). Toast: the week's moves with its GW ("GW6 Scott → Groß +
 *  Tavernier → Xhaka (−4)"), the chip with the rule it replaces (chipWords), the transfers taken back; no number under
 *  the hold (its row has it; owner, 2026-10-27), with no roll plan the total's (withPoints); your total's change is the
 *  header's (owner, 2026-10-26). One edit, one Undo, Why before it (whyAct). → bool (false: it changes nothing) */
/** A take's toast with its number: the week line's once your plan and its roll are in (weekRollOf: the take re-solves
 *  the weeks after it, so its count can part from the choice's own, QA landing: "0.0 vs rolling" under a line's +1.7),
 *  else the choice's (`cmp`) until then, the toast rewritten in place when the line's lands (sayAgain) while it is the
 *  one up, for a minute at most. → its words now */
function takeSaid(ctx, g, head, cmp, tail) {
  // (as drawn, never a solve asked: plansListed)
  const line = () => {
    const Q = plan(ctx),
      w = Q && weekOf(Q, g);
    return w ? weekRollOf(ctx, Q, w, (x) => plansListed(ctx, Q, x)) : null;
  };
  const now = line();
  if (now) return `${head}${fmt.signed(shownDelta(now))}${tail}`;
  // (the toast is made after these words: its handle a task later)
  setTimeout(() => {
    const was = saidNow();
    let off = null;
    // (unref: in node, the tests', a pending minute never holds the process open)
    const stop = setTimeout(() => off?.(), 60000);
    stop.unref?.();
    off = ctx.store.on('aheadPair', () => {
      const r = saidNow() === was ? line() : null;
      if (saidNow() !== was) {
        off();
        clearTimeout(stop);
        return;
      }
      if (r) {
        off();
        clearTimeout(stop);
        sayAgain(was, `${head}${fmt.signed(shownDelta(r))}${tail}`);
      }
    });
  }, 0);
  return `${head}${fmt.signed(shownDelta(cmp))}${tail}`;
}
export function addPlan(ctx, g, pl) {
  const P = plan(ctx);
  if (pl?.state !== 'ready') return false;
  const nm = P.L.name;
  const { own, chips, gone, back } = planTake(P, g, pl);
  // the Roll row (plansOf: Forkcast's plan rolling a week you roll) changes your week by its Roll alone: taken while
  // the week has none (owner, 2026-10-19: Roll clickable via + like the others)
  const locks = !!pl.rolls && !P.pins.some((p) => p.id === `roll:${g}`);
  if (!own.length && !chips.length && !gone.length && !back && !locks) return false;
  const draft = planTakeDraft(
    ctx,
    P,
    g,
    pl.draft,
    flatMoves(pl.draft).filter((m) => m.gw === g),
  );
  // a sale whose money its week's other buy needs (the week without it over budget) funds that buy, as a bring-in's
  // does (buyPins), so its row reads "Frees £x so Y fits"; of two that each need the other, the one that frees more
  const ev = estimate(ctx, draft, g);
  const funder = new Map(
    (() => {
      if (own.length !== 2) return [];
      const needs = (m) =>
        freedBy(ev, g, m) > 0 && problemOf(ctx, estimate(ctx, dropDrafted(draft, m), g), g)?.code === 'budget';
      const f = own.filter(needs).sort((a, c) => freedBy(ev, g, c) - freedBy(ev, g, a))[0];
      return f ? [[f, own.find((m) => m !== f).in]] : [];
    })(),
  );
  // held only until the GW before that sale (as sellsOn remakes a transfer of yours)
  const later = flatMoves(draftOf(ctx)).filter((x) => x.gw > g && pinOfMove(P, x));
  const pins = own.map((m) => {
    const p = pinSell(m.out, m.gw, P.end, {
      in: m.in,
      funds: funder.get(m) ?? null,
      label: `${nm(m.out)} → ${nm(m.in)} in GW${m.gw}`,
      week: true,
    });
    const resold = later.find((x) => x.out === m.in);
    return resold ? { ...p, must: p.must.map(([id, a]) => [id, a, resold.gw - 1]) } : p;
  });
  const drop = goneIds(P, gone);
  // your chip week, a choice that plays none: the chip off as chipOff takes it, its picks named
  const off = back ? chipOffParts(P, g, { locked: true }) : null;
  if (off) {
    pins.push(...off.pins);
    drop.push(...off.drop);
  }
  const chipSaid = new Map(),
    chipTaken = [...(off?.picks ?? [])];
  for (const [x, c] of chips) {
    const e = chipEdit(P, x, c);
    const cw = chipWords(P, x, c, e.drop, { inPlace: true });
    pins.push(...e.pins);
    drop.push(...e.drop);
    chipSaid.set(x, cw.what);
    chipTaken.push(...cw.taken);
  }
  // the week is exactly the choice in both modes (owner, 2026-10-13: "Lock it, both modes"): a Roll capping GW g at its
  // moves (none: no transfers), in Your rules with its × that hands the week back (removeMove); a Wildcard or Free Hit
  // makes its own squad
  const roll = chips.length ? null : pinRoll(g, pl.moves.filter((m) => m.gw === g).length);
  if (roll) pins.push(roll);
  // a player its moves sell whom a transfer of yours bought before GW g: that transfer stays, his hold ending the GW
  // before (sellsOn, as Sell and Replace keep it), and the rules are judged with it so
  const { chain, asks } = chainOf(P, g, own);
  pins.push(...chain.values());
  const rule = !chips.length && repicks(P, g) ? P.pins.filter((p) => p.id === `hits:${g}`) : [];
  drop.push(...rule.map((p) => p.id));
  const ids = new Set(pins.map((p) => p.id));
  // a limit counts the week's hits, not only those the take adds
  const hits = ev.gws.find((s) => s.gw === g)?.hits ?? 0;
  const limit = asksOf(P).filter(
    (p) => p.kind === 'hits' && !drop.includes(p.id) && Number(p.hits?.[g] ?? Infinity) < hits,
  );
  // the week's Roll is the choice itself, never a rule against your moves it keeps; a Wish the take makes an exact sale
  // is no rule taken back
  const wished = new Set(own.flatMap((m) => wishDrop(P, m.in)));
  // A refused card may be a subset of this suggestion. Keep its history for Undo.
  const taken = [
    ...new Map(
      [...pins.filter((p) => !isRoll(p) && !chain.has(p.id)).flatMap((p) => clashing(P, p, asks)), ...limit]
        .filter((q) => q.kind !== 'notfor' && !ids.has(q.id) && !drop.includes(q.id) && !wished.has(q.id))
        .map((q) => [q.id, q]),
    ).values(),
  ];
  const move = (m) => `${nm(m.out)} → ${nm(m.in)}`;
  const hit = own.length && pl.hits?.[g] ? ` (${MINUS}${E.HIT_COST * pl.hits[g]})` : '';
  const head =
    chipSaid.get(g) ??
    (own.length
      ? `GW${g} ${own.map(move).join(' + ')}${hit}`
      : !pl.moves.some((m) => m.gw === g)
        ? COPY.planRoll(g)
        : null);
  // the rule it adds, named as Your rules lists it, its GW once after a head that names it ("GW8 Saka → Palmer ·
  // frozen"), unless its words are the head's ("GW8 roll") or it stands already (owner, 2026-10-22)
  const rg = `GW${g} `;
  // (a standing rule is judged by what it keeps, never its stored label: rules saved before 2026-10-22 say "GW8 lock")
  const made =
    roll && roll.label !== head && !P.pins.some((p) => p.id === roll.id && rollKeeps(p) === rollKeeps(roll))
      ? head?.startsWith(rg) && roll.label.startsWith(rg)
        ? roll.label.slice(rg.length)
        : roll.label
      : null;
  // the transfers it takes back in one clause, its GW said once; where the week keeps transfers of yours beside its
  // own, their count named ("… · frozen · 3 transfers in GW8"; owner, 2026-10-22)
  const nAt = pl.moves.filter((m) => m.gw === g).length;
  const kept =
    own.length && !chips.length && nAt > own.length && (weekOf(P, g)?.moves.length ?? 0) > 0
      ? COPY.weekTransfers(nAt, g)
      : null;
  // one move in place of your one transfer of the same player, in the place's words: "GW9 Calvert-Lewin → Barry instead
  // of Evanilson", not "… · Calvert-Lewin → Evanilson removed", whose "removed" a one-line toast head would clip first
  // (ui.js toastWords; owner, 2026-10-26)
  const swapped =
    own.length === 1 &&
    gone.length === 1 &&
    gone[0].out === own[0].out &&
    head?.endsWith(move(own[0]) + hit) &&
    !chips.length &&
    !back;
  const said = [
    swapped ? `${head} ${COPY.planInsteadOf(nm(gone[0].in))}` : head,
    made,
    kept,
    gone.length && !swapped ? COPY.removed(gone.map((m, i) => `${head || i ? '' : `GW${g} `}${move(m)}`)) : null,
    off ? COPY.chipTakenOff(chipName(back), g) : null,
    ...(off?.pins ?? []).map((q) => COPY.chipBack(autoRuleName(q, g))),
    ...rule.map((q) => COPY.chipRemoves(autoRuleName(q, g))),
  ].filter(Boolean);
  const what = withTaken(P, said.join(' · '), taken);
  // a choice the solver hasn't planned (no road of its own) is checked for budget and club before its solve is asked
  // (whether a solve is worth asking; never what is drawn)
  const p = !pl.road && !chips.some(([, c]) => SQUAD_CHIPS.has(c)) ? problemOf(ctx, ev, g) : null;
  if (p) {
    toastOf(ctx)(problemText(ctx, p), 'warn');
    return false;
  }
  // the week line keeps the take's number while your plan is what it made (owner, 2026-11-02: "+1.9" after the take
  // too, not the re-plan's 1.74, a later week solved another way the solver counts the same): weekRollOf, until your
  // rules change again
  // (…only a week's first swap: a take on top of swaps of yours counts what it adds to them (choices.js decision K), so the
  // made card, naming them all, read the last one's +0.15 for both; there the week's own count against saving,
  // weekRollOf; owner, 2026-11-09, "why for every variant it shows +0.2")
  if (!DRY && pl.vsRoll && !pl.refRow && weekOf(P, g)?.moves.length) AHEAD.took = null;
  else if (!DRY && pl.vsRoll && !pl.refRow)
    AHEAD.took = {
      team: `${P.entry}|${P.A}`,
      version: P.b.version,
      g,
      sig: movesKey(pl.choice.moves.filter((m) => (m.gw ?? g) === g)),
      cmp: pl.cmp,
      forced: !!pl.forced,
      rounds: windowRounds(pl.road, g),
      before: rulesKey(P),
      pins: null,
    };
  return edit(ctx, {
    pins,
    drop: [...own.flatMap((m) => wishDrop(P, m.in)), ...drop, ...taken.map((q) => q.id)],
    road: pl.road,
    inPlace: chain.keys().next().value ?? null,
    // a GW-g armband the plan moves is said, as every edit's ending says it (B21)
    from: g,
    what,
    taken: [...chipTaken, ...rule, ...taken],
    // a Roll + that takes nothing back and changes no number says the rule it made (rollMade), not "GW8 roll · total
    // 0.0"
    text:
      locks && !own.length && !chips.length && !gone.length && !back
        ? () => COPY.rollMade(g)
        : // the row's own number and what it counts against, as its plate said it, last (review 7, 2026-11-02: "a
          // confirmation states what the edit did, with its number", reversing the owner's 2026-10-27 no number): its row
          // beside the buttons (ui.toast .split), the lineup's words in the head, which clips; never what your total moved
          // by (owner, 2026-10-26): that is the header's change (renderTotal)
          pl.vsRoll && !pl.refRow
          ? (Q, prev) => takeSaid(ctx, g, `${what}${lineupMoved(Q, prev, g)} · `, pl.cmp, ` vs ${choiceVs(P, pl)}`)
          : withPoints(ctx, what, (Q, prev) => lineupMoved(Q, prev, g), { total: true }),
    more: own.length && WHY_SHEET ? [whyAct(g, own[0].in)] : [],
    // a take's receipt: two rows on a phone, its head one line, "frozen", the week's count and the lineup's words clipping
    // after the sales, anything it takes back whole (ui.toast; owner, 2026-10-26; the lineup's since QA manyft, 2026-11-04:
    // a row with a hit beside your transfer took four lines with "Vuskovic to bench" kept whole)
    take: (Q, prev) => [made, kept, ...lineupMoved(Q, prev, g).split(' · ').slice(1)].filter(Boolean),
  });
}

/** Transfer m ({gw, out, in}) is one of yours in your plan: a rule of yours makes it and its week has it. */
const isYours = (P, m) => !!pinOfMove(P, m) && !!weekOf(P, m.gw)?.moves.some((y) => y.out === m.out && y.in === m.in);
/** GW g's transfers that `moves` (a plan's) doesn't make, yours and Forkcast's (owner, 2026-10-13), never a Wildcard's
 *  or Free Hit's squad: what taking it takes back (addPlan's toast, the plan row's "instead of"). → [{gw, out, in}] */
export const yoursTakenBack = (P, g, moves) =>
  (weekOf(P, g)?.moves || [])
    .map((m) => ({ gw: g, out: m.out, in: m.in }))
    .filter((m) => (!squadWeek(weekOf(P, g)) || isYours(P, m)) && !moves.some((x) => sameMove(x, m)));
/** Your Roll holds GW g (a Roll row's +: addPlan; "Rolling ✓" beside the goal) while the week has no transfer and no
 *  Wildcard or Free Hit: a choice that moves someone there takes it back, so its rows and cards say "instead of
 *  rolling". */
export const rollingAt = (P, g) => {
  const w = weekOf(P, g);
  return !!w && !w.moves.length && !squadWeek(w) && P.pins.some((p) => p.id === `roll:${g}` && !rollKeeps(p));
};

/** The rule of yours that makes transfer m (a sale, with its buy or the plan's pick; a slide or a Wish that buys him; a
 *  chip week's pick only in its week) | null: the row's × lifts it. P: a plan view. */
export const pinOfMove = (P, m) =>
  asksOf(P).find(
    (p) =>
      (p.kind === 'sell' && Number(p.player) === Number(m.out) && (p.in == null || Number(p.in) === Number(m.in))) ||
      ((p.kind === 'slide' || p.kind === 'wish') &&
        Number(p.player) === Number(m.in) &&
        !(isPick(p) && (m.gw == null || Number(m.gw) !== Number(p.gw)))),
  ) ?? null;

/**
 * GW g's transfers in the order they were made (their rules' order, oldest first; the planner's own after yours), so a
 * week's free transfers go to the first and a hit to the extra one. P: a plan view; w: its week. → [move]
 */
export function movesInOrder(P, w) {
  const asks = asksOf(P);
  const rank = (m) => {
    const p = pinOfMove(P, { ...m, gw: w.gw });
    const i = p ? asks.indexOf(p) : -1;
    return i < 0 ? Infinity : i;
  };
  return (w?.moves || [])
    .map((m, i) => [m, i])
    .sort(([a, i], [b, j]) => rank(a) - rank(b) || i - j)
    .map(([m]) => m);
}

/**
 * A funding move (a sale of yours made so another buy fits: pin.funds, bringIn's "Do both") and the move it funds,
 * both in GW g of plan view P: {fund: {pin, move}, main: {pin, move}} | null. m: either of the two moves.
 */
export function fundingOf(P, g, m) {
  const w = weekOf(P, g);
  const pin = w ? pinOfMove(P, { ...m, gw: g }) : null;
  if (!pin) return null;
  const fp =
    pin.funds != null
      ? pin
      : asksOf(P).find((p) => p.kind === 'sell' && p.funds != null && Number(p.funds) === Number(m.in));
  if (!fp) return null;
  const main = w.moves.find((x) => x.in === Number(fp.funds));
  const fund = w.moves.find((x) => x.out === Number(fp.player) && x.in === Number(fp.in));
  const mp = main ? pinOfMove(P, { ...main, gw: g }) : null;
  return main && fund && mp && mp !== fp ? { fund: { pin: fp, move: fund }, main: { pin: mp, move: main } } : null;
}

/** The player a sale of yours sells (a sale's own; a slide's `out`), and the one a rule of yours brings in (a sale's buy,
 *  a slide's player, a Wish's), else null. */
export const soldBy = (q) => (q.kind === 'sell' ? q.player : q.kind === 'slide' ? q.out : null);
export const boughtBy = (q) => (q.kind === 'sell' ? q.in : q.kind === 'slide' || q.kind === 'wish' ? q.player : null);
/** A transfer as a removal's toast names it: "Tavernier → Gomez". */
const moveSaid = (nm, x) => `${nm(x.out)} → ${nm(x.in)}`;
/**
 * A transfer off the plan by its row's × (or its place's Remove): its rule of yours goes, with Undo, and the week's
 * Roll a take made with it (addPlan); under the hold its GW rolls again. Nothing else goes with it: what the remaining
 * rules need is the solver's to plan, or to say it can't (fail: "… removed: no plan keeps your GW9 choices …"); no
 * phone arithmetic (owner, 2026-10-26: "fix so every squad is solver squad, no hardcoded logic whatsoever"). A move
 * the planner made (a week you let it plan) has no rule: × keeps the player it sells in that GW (keep, scope 'gw'). →
 * bool
 */
export function removeMove(ctx, m) {
  const P = plan(ctx);
  const nm = P.L.name;
  // GW A under way is FPL's (memory.inkClash judges added pins; a removal adds none, so it is judged here)
  if (m.gw === P.A && isLive(ctx)) {
    toastOf(ctx)(COPY.live(P.A), 'warn');
    return false;
  }
  const pin = pinOfMove(P, m);
  if (!pin) return m.gw != null ? keep(ctx, m.out, { gw: m.gw, scope: 'gw' }) : false;
  // the week's Roll (a plan's + stored it: addPlan): the × hands the week back to whoever makes the rest, said as every
  // rule an edit takes back is (withTaken)
  const taken = m.gw == null ? [] : P.pins.filter((q) => q.id === `roll:${m.gw}`);
  const from = Math.max(P.A, num(pin.gw) ?? P.A);
  const own = { ...m, gw: m.gw ?? from };
  const what = withTaken(P, COPY.removed(moveSaid(nm, own)), taken);
  // the verdict's ending (endingOf, B21): a hit, what the planner put in its place, a later week's hit and a new
  // captain of the edit's week, never the move its own words name
  const end = (Q, prev) => endingOf(Q, prev, own.gw, { own: m.out, named: [own] });
  // B24's premise ("its number is on its row") fails here, the row is gone: its points even when it lands at once,
  // named as what your total moves by; where it was GW g's one move (it rolls again, its week's choices standing:
  // weekRollOf on plansListed) no number, as a take's toast (owner, 2026-10-27)
  const w = weekOf(P, own.gw);
  const rolls = !!w && !squadWeek(w) && w.moves.every((x) => x.out === own.out && x.in === own.in);
  const vr = rolls ? weekRollOf(ctx, P, w, (x) => plansListed(ctx, P, x)) : null;
  const text = vr ? (Q, prev) => `${what}${end(Q, prev)}` : withPoints(ctx, what, end, { total: true });
  // the move its toast names is remembered as removed by you, part of its Undo (edit's `also`, after the snapshot)
  return edit(ctx, {
    drop: [pin.id, ...taken.map((q) => q.id)],
    from,
    what,
    taken,
    text,
    also: () => noteRemoved(P, [own]),
  });
}

/** Undo the latest recorded transfer in this week, including a later buy-back that depends on its sale. */
export function undoLastTransfer(ctx, g) {
  const P = plan(ctx);
  const move = movesInOrder(P, weekOf(P, g)).findLast((m) => pinOfMove(P, { ...m, gw: g }));
  if (!move) return false;
  // …and a later week's swap that buys back a player this week sells: with this week's sale undone he is yours, the
  // buy can't stand, and the plan it asked for failed, the Undo taking nothing back (qa-tk110 j-moves-undo-earlier: GW11
  // Muharemović → Van Hecke, GW12 Gabriel → Muharemović, Undo in GW11 left both)
  const back = P.gws
    .filter((x) => x > g)
    .flatMap((x) =>
      (weekOf(P, x)?.moves || []).filter((m) => Number(m.in) === Number(move.out)).map((m) => ({ ...m, gw: x })),
    );
  const moves = [{ ...move, gw: g }, ...back];
  if (g === P.A && isLive(ctx)) {
    toastOf(ctx)(COPY.live(P.A), 'warn');
    return false;
  }
  const taken = P.pins.filter((q) => q.id === `roll:${g}`);
  // (…and the rules of yours those transfers' bring-in took back, as they were (buys.js tookBy): its Undo's, so "Undo
  // transfer" and the toast's Undo leave the same rules)
  const gone = goneIds(P, moves),
    had = new Set(P.pins.map((q) => q.id));
  const again = [
    ...new Map(
      P.pins
        .filter((q) => gone.includes(q.id))
        .flatMap((q) => q.took ?? [])
        .filter((q) => !had.has(q.id))
        .map((q) => [q.id, q]),
    ).values(),
  ];
  const what = withTaken(P, COPY.removed(moves.map((m) => moveSaid(P.L.name, m)).join(', ')), taken);
  // (no noteRemoved: an Undo, never a refusal, so the card it undid comes back)
  return edit(ctx, {
    pins: again,
    drop: [...gone, ...taken.map((q) => q.id)],
    from: g,
    what,
    taken,
    text: withPoints(ctx, what, () => '', { total: true }),
  });
}
