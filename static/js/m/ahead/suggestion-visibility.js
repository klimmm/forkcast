import { weekOf } from './core.js';
import { AHEAD, PAIR } from './presolve-state.js';

// A manual purchase or chip changes the plan the user can ask about. Undo restores its previous choice.
export const manualSales = (P, g) =>
  (P.pins ?? []).filter(
    (p) =>
      p.kind === 'sell' && p.in != null && Number(p.gw) === g && (p.manual || p.must?.some(([, , end]) => end > g)),
  );
export const pendingSales = (P, g) => {
  const moves = weekOf(P, g)?.moves ?? [];
  return (P.pins ?? []).filter(
    (p) =>
      Number(p.gw) === g &&
      (p.awaitingBuyer ||
        (p.kind === 'sell' && p.in == null && !moves.some((m) => Number(m.out) === Number(p.player)))),
  );
};
export const answersSales = (sales, moves) => sales.every((p) => moves.some((m) => Number(m.out) === Number(p.player)));
const suggestionKey = (P, g) =>
  JSON.stringify([P.entry, g, weekOf(P, g)?.chip ?? null, manualSales(P, g).map((p) => [p.player, p.in, p.at])]);
/** The weeks whose card shows a transfer though the plan rolls them (their Show a transfer, AHEAD.showing; owner, 2026-11-06:
 *  shown as any other transfer, not a list, and there when you come back), till its Previous or Reset all weeks. */
export const showTransfer = (P, g, on = true) => {
  AHEAD.showing[on ? 'add' : 'delete'](suggestionKey(P, g));
  PAIR.rev++;
};
export const showingAt = (P, g) => AHEAD.showing.has(suggestionKey(P, g));
/** The week's card past its opening choice (Show suggestion | Bring in a player): the solver's answer shown, this page's
 *  session (owner, 2026-11-09, "make user initially choose whether to show a suggestion - so user can just bring a
 *  player - make buttons equal to each other"). */
export const showSuggestion = (P, g, on = true) => {
  AHEAD.suggested[on ? 'add' : 'delete'](suggestionKey(P, g));
  PAIR.rev++;
};
/** …by your tap on Show suggestion (its Previous back to the choice). */
export const tappedSuggestion = (P, g) => pendingSales(P, g).length > 0 || AHEAD.suggested.has(suggestionKey(P, g));
