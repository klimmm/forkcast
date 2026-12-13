// Explain a suggested plan against its baseline in the Ahead Why sheet.

import { chipName } from '../../ui.js';
import { COPY, shownDelta } from '../calls.js';
import { addPlan, pairOf, takenKeep, whyFacts } from './presolve.js';
import { WHY_SHEET, clubCounts, draftOf, ids, solverWeeks, span } from './core.js';
import { chipBack, rollFt } from './pieces.js';
import {
  SQUAD_CHIPS,
  countedAfter,
  mineAny,
  planBack,
  planBaseline,
  planWeeks,
  plansOf,
  rollOnly,
  squadChanges,
} from './plans.js';
import * as E from '../../plan/engine.js';
import { veto } from './edits.js';

export function planWhyPart(V) {
  /** A plan's Why sheet: the two plans the row's number compares side by side (plansOf `vsRoll` under the hold,
   *  `vsMine` in a week of yours, `vsBest` for the roll's own row; else its + against your plan), titled with its GW-g
   *  choice alone (owner, 2026-10-12), laid out as openWhy: its buttons (the row's own, planTake, filled as its + is
   *  solid: litPays, `lit`; a "Not Groß · GW6" per GW-g buy), each GW-g move's two players, then what else it changes
   *  (whyFacts on the week alone: COPY.planAdds; the Roll row of a week you roll: COPY.rollAlready, no Take: rollOnly).
   *  One baseline per sheet (owner, 2026-10-22): whyFacts `head`, COPY.chipUses. Read-only: what its number counts
   *  after its week (countedAfter) and a Wildcard's or Free Hit's changes (squadChanges). */
  function openPlanWhy(P, g, pl, lit = V.litPays(pl)) {
    const { S, ctx, frozenAt, movesTitle, notAct, roadOfEv, whySub } = V;
    // (hidden: its first buy's player sheet; a chip's or a roll's the Week sheet, its row's + plays it: WHY_SHEET)
    if (!WHY_SHEET) {
      const m = pl.choice.moves.find((x) => x.gw === g);
      return m ? ctx.openSheet('player', Number(m.in), { gw: g }) : V.weekSheet(g);
    }
    const nm = P.L.name;
    const without = planBaseline(ctx, P, g);
    const gws = solverWeeks(P, g, P.gws);
    const moved = (x) => (SQUAD_CHIPS.has(x.chips?.[g]) ? [] : x.moves.filter((m) => m.gw === g));
    const titleOf = (x) =>
      planWeeks(P, { ...x, moves: moved(x), hits: {} }, g, false).find(([y]) => y === g)?.[1] ?? COPY.planRoll(null);
    const now = moved(pl);
    const best = pl.refRow && pl.vsBest ? pl.best : null;
    // in a week of yours its plan against yours, Forkcast's later moves in both (plansOf `vsMine`, the list's `mine`;
    // owner, 2026-10-25), where vsMine is that; else (your chip week, a Wildcard row) what its + gives against your
    // plan, as below
    const mine = pl.vsMine && pl.vsMine !== pl.alone && !pl.refRow ? plansOf(ctx, P, g).mine : null;
    const [ev, other, cmp, vs, short] = best
      ? [pl.bestFrom ?? pl.fullEv, best.fullEv, pl.vsBest, titleOf(best), titleOf(best)]
      : mine
        ? [pl.fullEv, mine.ev, pl.cmp, COPY.planVs(true), COPY.planVs(true)]
        : pl.vsRoll && !pl.refRow && !pl.vsMine
          ? [pl.fullEv, pl.refEv, pl.cmp, COPY.planVsRoll, COPY.planRoll(null)]
          : [
              pl.ev,
              without,
              pl.alone ?? pl.cmp,
              COPY.planVs(!!pl.vsMine || mineAny(P)),
              COPY.planVs(!!pl.vsMine || mineAny(P)),
            ];
    const d0 = draftOf(ctx);
    // one baseline per sheet (owner, 2026-10-22): a miss set on the header's number where it counts against rolling
    // (onBase), never against your plan under it; a Wildcard or Free Hit says the chip it spends and when the next
    // comes
    const onHead = best || mine || (pl.vsRoll && !pl.refRow && !pl.vsMine) ? shownDelta(cmp) : null;
    const sqChip = SQUAD_CHIPS.has(pl.chips?.[g]) ? pl.chips[g] : null;
    // why its moves go together, the solver's own: its solved road's GW-g squad (pl.road, never the phone's composed
    // pl.ev) holds a club's most with a buy, a sale of the same club its other move ("Neto's sale makes room: Palmer is
    // your 3rd CHE player"); never the phone's sums (fitOf), no solve asked
    const rw = (pl.road?.weeks || []).find((x) => Number(x.gw) === g),
      clubs = clubCounts(P.L, rw ? ids([...(rw.xi || []), ...(rw.bench || [])]) : []);
    // over the moves it adds to yours (planBack's `adds`): a take-back's reason is never one of your own transfers
    const {
      adds: added,
      back: undone,
      taken,
    } = SQUAD_CHIPS.has(pl.chips?.[g]) ? { adds: [], back: '', taken: [] } : planBack(P, g, pl);
    const several = added.length > 1 || (!!undone && added.length > 0);
    const room =
      added.length < 2
        ? []
        : added.flatMap((m) => {
            const club = P.L.club(m.in),
              by = added.find((o) => o !== m && P.L.club(o.out) === club);
            return club && by && clubs.get(club) === E.MAX_PER_CLUB
              ? [COPY.planRoom(nm(by.out), nm(m.in), E.MAX_PER_CLUB, club)]
              : [];
          });
    const facts = [
      ...new Set([
        ...now.flatMap((m) =>
          whyFacts(ctx, P, g, m, pl.ev, without, { drafts: [pl.taken ?? pl.draft, d0], head: onHead }),
        ),
        ...(sqChip ? [COPY.chipUses(chipName(sqChip), chipBack(P, g))] : []),
        ...(pl.alone && !pl.rolls && Math.abs(pl.alone.delta - shownDelta(cmp)) >= 0.05
          ? [COPY.planAdds(pl.alone.delta)]
          : []),
        ...(pl.rolls ? [COPY.rollAlready(g)] : []),
        ...rollFt(P, g, pl),
      ]),
    ];
    const head = planWeeks(P, { ...pl, moves: now }, g).find(([x]) => x === g)?.[1] ?? COPY.planRoll(g);
    // its moves one sentence as on the pitch and in a place, each move unbroken (never split inside a move or a name)
    const title = several
      ? `${added.map((m) => `${nm(m.out)} → ${nm(m.in)}`.replace(/ /g, '\u00a0')).join(', ')}${undone ? ` ${undone}` : ''}`
      : titleOf(pl);
    // the two plans' later weeks, rolling's (else what it counts against) first
    const later = countedAfter(
      P,
      g,
      best
        ? [
            [COPY.countedRoll, ev],
            [short, other],
          ]
        : pl.vsRoll && !pl.refRow && !pl.vsMine
          ? [
              [COPY.countedRoll, other],
              [title, ev],
            ]
          : [
              [short[0].toUpperCase() + short.slice(1), other],
              [title, ev],
            ],
      cmp?.gws ?? gws,
    );
    // what its + gives in GW g (pl.ev, paired as the Week sheet will pair it once taken: takenKeep), a player your Keep
    // holds there "kept: your rule"
    const sq = SQUAD_CHIPS.has(pl.chips?.[g]) ? squadChanges(P, g, pl.ev, takenKeep(P, g, pl)) : [];
    const swapLook = S.M?.lit?.move === pl ? 'best' : lit ? 'pays' : 'quiet';
    ctx.openSheet('why', {
      a: { road: roadOfEv(ev, g), label: title },
      b: { road: roadOfEv(other, g), label: short, short },
      // its players each a link to his card where the title names its moves (movesTitle)
      title: several
        ? movesTitle(P, g, added, { nb: true, tail: undone })
        : now.length === 1 && title === `${nm(now[0].out)} → ${nm(now[0].in)}`
          ? movesTitle(P, g, now)
          : title,
      sub: whySub(g, shownDelta(cmp), `over ${span(cmp?.gws ?? gws)} vs ${vs}`),
      gw: g,
      gws: cmp?.gws ?? gws,
      reason: room.join('. ') || null,
      // each GW-g move's two players: a move in place of your buy of the same seller (planBack's `taken`), its buy
      // against YOURS it replaces, each at his buy price (sheets/why.js `yours`; the seller leaves in both plans, so
      // his column answered nothing); any other, its buy against its sale
      pairs: now.map((m) => {
        const t = taken.find((y) => Number(y.out) === Number(m.out) && Number(y.in) !== Number(m.in));
        return t
          ? { ...pairOf(pl.ev, g, m), out: t.in, sell: pairOf(without, g, t).buy, yours: true }
          : pairOf(pl.ev, g, m);
      }),
      facts,
      later,
      changes: sq.length
        ? {
            head: COPY.nChanges(sq.filter((m) => !m.kept).length),
            rows: sq.map((m) => V.changeRow(P, { gw: g }, m, true)),
          }
        : null,
      // a choice of several moves: its one take named for what it does, "Swap both", and nothing else (the sheet says
      // why; its "Not …" vetoes are each player's own sheet's). Its take the one mark, worded as its row's and its
      // place's ("Swap", "Swap both", "Roll"); ink the week's best, green where it pays, outlined where not (owner,
      // 2026-10-28)
      acts: frozenAt(P, g)
        ? null
        : several
          ? [
              {
                label: COPY.swapGo(added.length),
                said: COPY.planTake(head),
                fill: lit,
                swap: swapLook,
                act: () => addPlan(ctx, g, pl),
              },
            ]
          : [
              ...(rollOnly(pl)
                ? []
                : [
                    {
                      label: COPY.takeWord(now.length, !now.length && !!pl.chips?.[g]),
                      said: COPY.planTake(head),
                      fill: lit,
                      swap: swapLook,
                      act: () => addPlan(ctx, g, pl),
                    },
                  ]),
              ...now.map((m) => notAct(P, g, m)),
            ],
      presolve: frozenAt(P, g)
        ? null
        : [
            ...(rollOnly(pl) ? [] : [{ kind: 'take', gw: g, run: () => addPlan(ctx, g, pl) }]),
            ...(several ? [] : now.map((m) => ({ kind: 'veto', gw: g, run: () => veto(ctx, { ...m, gw: g }) }))),
          ],
    });
  }
  return { openPlanWhy };
}
