// Describe Ahead choice plans for the pitch, week line and comparison sheet.

import * as E from '../../../plan/engine.js';
import { chipName } from '../../../ui.js';
import { COPY } from '../../calls.js';
import { MINUS, solverWeeks, viewOfState } from '../core.js';
import { keptCells } from '../edits.js';
import { SQUAD_CHIPS } from './suggest.js';

/** The week's notices where they are drawn (renderLine): on the strip the first problem of `notices` (a clash, the
 *  price watch, a new forecast; weekModel's order), " · +N" for the others standing (`more`); GW A's lineup notice
 *  (`quiet`: an instruction that stands, FPL's to do) never on the strip but on the week's status beside the goal, in
 *  every week (statusTok; owner, 2026-10-26); none while GW A is under way (`live`). Pure. → {problem, more, lineup:
 *  its words | null} */
export const lineNotices = (notices, live = false) => {
  const loud = notices.filter((n) => !n.quiet);
  return {
    problem: loud[0] ?? null,
    more: Math.max(0, loud.length - 1),
    lineup: live ? null : (notices.find((n) => n.quiet)?.text ?? null),
  };
};
/** A plan's weeks in words, from GW `from` on (moves joined by " + ", the hit "(−4)"; a Wildcard or Free Hit week its
 *  chip's name; a Bench Boost or Triple Captain after the week's moves), each led by its week ("GW7 …"; `tag` false:
 *  not). Pure. → [[gw, text]] for the weeks that do something */
export function planWeeks(P, pl, from, tag = true) {
  const nm = P.L.name;
  return P.gws
    .filter((x) => x >= from)
    .map((x) => {
      const chip = pl.chips?.[x] ?? pl.yours?.[x] ?? null,
        ms = pl.moves.filter((m) => m.gw === x);
      const hit = pl.hits?.[x] ? ` (${MINUS}${E.HIT_COST * pl.hits[x]})` : '';
      const at = tag ? `GW${x} ` : '';
      if (SQUAD_CHIPS.has(chip)) return [x, `${at}${chipName(chip)}`];
      const moves = ms.map((m) => `${nm(m.out)} → ${nm(m.in)}`).join(' + ');
      return ms.length || chip
        ? [x, `${at}${[moves, chip ? chipName(chip) : ''].filter(Boolean).join(' · ')}${hit}`]
        : null;
    })
    .filter(Boolean);
}
/** An engine estimate as a plan planWeeks reads: each week's moves (viewOfState's: those the engine made), chip and
 *  hits. → {moves: [{gw, out, in}], chips: {gw: chip}, hits: {gw: n}} */
const planOfEv = (ev) => {
  const gws = ev?.gws || [];
  return {
    moves: gws.flatMap((s) => viewOfState(s).moves.map((m) => ({ gw: s.gw, ...m }))),
    chips: Object.fromEntries(gws.filter((s) => s.chip).map((s) => [s.gw, s.chip])),
    hits: Object.fromEntries(gws.map((s) => [s.gw, s.hits ?? 0])),
  };
};
/** What a choice's number counts after its week, in its Why sheet: each of the two plans the sheet sets side by side
 *  (`sides`: [[name, ev]], plansOf's `refEv` and `fullEv`, rolling's first), its weeks after GW g in words (planWeeks),
 *  "Rolling: GW9 Saka → Palmer · GW11 Rice → Wirtz"; a plan that makes none, "no transfers". Read-only. Pure. → {head,
 *  lines} | null (neither makes a later move) */
export function countedAfter(P, g, sides, gws = solverWeeks(P, g)) {
  const weeks = sides.map(([name, ev]) => [
    name,
    planWeeks(P, planOfEv(ev), g + 1)
      .filter(([gw]) => gws.includes(gw))
      .map(([, t]) => t),
  ]);
  return weeks.some(([, ws]) => ws.length)
    ? { head: COPY.countedAfter(g), lines: weeks.map(([name, ws]) => COPY.countedLine(name, ws)) }
    : null;
}
/** A Wildcard or Free Hit choice's changes in its week, for its Why sheet: plan `ev`'s GW-g changes (the chip's squad
 *  against the week before: changeRow), paired as the Week sheet pairs them once its + takes it (viewOfState, `keep`:
 *  your transfers as the rules its + leaves make them, takenKeep), then each player a Keep of yours holds in that
 *  squad, `kept`: as its solve holds him (keptCells: in a Free Hit week only a Keep made for that week). Pure. → [{out,
 *  in} | {in, kept: true}] */
export function squadChanges(P, g, ev, keep = []) {
  const s = ev?.gws.find((x) => x.gw === g);
  if (!s) return [];
  const kept = keptCells(P, g, s.chip ?? null)
    .filter(([id, x]) => x === g && s.squad.includes(id))
    .map(([id]) => ({ in: id, kept: true }));
  return [...viewOfState(s, P.L, keep).moves, ...kept];
}
/** A lit choice drawn as its place's edges, never a one-tap tab (renderDecks), where its + takes back more than the
 *  player it waits behind: a buy of yours elsewhere, so his place says so ("instead of Palmer": noteOf) before its +.
 *  Your chip in your chip week no longer takes (chipBackOf; owner, 2026-10-25: first click the tab, then Swap inside):
 *  its place says "instead of Free Hit" before its Swap, and the best move there is ink as in any week (owner,
 *  2026-10-26). `a`: the place's player; `e`: its entry (decksOf). Pure. */
export const litEdges = (a, e) => !!e.taken?.some((t) => Number(t.in) !== Number(a));
