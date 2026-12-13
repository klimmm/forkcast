// Read-only views of Ahead plan rules and chip pins.

import * as E from '../../plan/engine.js';
import { rulesOf } from './edits/pin-queries.js';
import { pinOfMove } from './transfer-edits.js';

export { rulesOf } from './edits/pin-queries.js';

/** The rules the Week sheet's "Your rules" lists: every ask but the ones it already shows as rows (a sale, slide or
 *  Wish is a transfer of yours; a chip is its GW's tile; an older plan's hits cap is not listed; a week's Roll, a
 *  plan's +, is, with its ×: owner, 2026-10-13), plus a sale, slide or Wish the plan makes no transfer for (with its ×:
 *  else a rule no plan could keep would show nowhere). `g`: the viewed week, whose block shows the rows (a later week's
 *  sale is listed too); null: every week's. */
const ROW_KINDS = new Set(['sell', 'slide', 'wish', 'hits', 'chip']);
export const MOVE_KINDS = new Set(['sell', 'slide', 'wish']);
export const listedRules = (P, g = null) => {
  // a move the viewed week or an earlier one shows as its own row and tile is not listed again; one in a later week
  // still is
  const made = new Set(
    P.weeks
      .filter((w) => g == null || w.gw <= g)
      .flatMap((w) => (w.moves || []).map((m) => pinOfMove(P, { ...m, gw: w.gw })?.id))
      .filter(Boolean),
  );
  return rulesOf(P).filter((p) => !ROW_KINDS.has(p.kind) || (MOVE_KINDS.has(p.kind) && !made.has(p.id)));
};

/** The chips your pins plan: [{gw, chip}] (memory.pinChip pins; 'none' lifts a GW's chip). */
const CHIP_PINS = new WeakMap(); // per pin list (the preparations ask for every chip × GW)
export const chipPins = (P) => {
  if (!CHIP_PINS.has(P.pins))
    CHIP_PINS.set(
      P.pins,
      P.pins
        .flatMap((p) => Object.entries(p.chips || {}).map(([g, c]) => ({ gw: Number(g), chip: c })))
        .filter((x) => E.CHIPS.includes(x.chip)),
    );
  return CHIP_PINS.get(P.pins);
};
