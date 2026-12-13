// Feasibility and stable keys for one gameweek's fork choices.

import * as E from '../../../plan/engine.js';
import { estimate, flatMoves, problemOf, problemsOf } from '../core.js';
import { chipBackOf } from '../edits.js';
import { pinOfMove, planTakeDraft } from '../presolve.js';
import { SQUAD_CHIPS } from './suggest.js';

/** GW g's choice c ({moves, chips}) can be made on your plan as it stands: its moves in place of your GW-g ones, your
 *  other weeks kept (estimate: every move legal, no week's bank or clubs worse off than your plan has them, since the +
 *  takes GW g alone), and none buys back a player your plan has between his last sale and g (rebought). A Wildcard or
 *  Free Hit is its solve's to make. Once per plan view and choice: no solve asked for one that can't be (fitsAt). →
 *  {ok, problems: problemsOf's that stop it (a pair's move alone says what it lacks: `needs`), [] for one your plan has
 *  already or a buy back} */
const FITS = new WeakMap();
export function fitOf(ctx, P, g, c, d0) {
  if (Object.keys(c.chips || {}).length) return { ok: true, problems: [] };
  let by = FITS.get(P);
  if (!by) {
    by = new Map();
    FITS.set(P, by);
  }
  const k = `${g}|${forkKey(c, g)}`;
  if (!by.has(k)) {
    const mine = flatMoves(d0);
    const base = chipBackOf(P, g, c) ? E.setChip(d0, g, null) : d0;
    const ev = estimate(ctx, planTakeDraft(ctx, P, g, base, c.moves), g);
    const ps = problemsOf(ctx, ev, g),
      p = ps[0] ?? null,
      p0 = p && problemOf(ctx, estimate(ctx, d0, g), g);
    const own = !!p && p0?.code === p.code && p0.gw === p.gw;
    by.set(k, {
      ok:
        (!p || own) &&
        !rebought(
          P,
          c.moves,
          ev,
          mine.filter((m) => pinOfMove(P, m)),
        ),
      problems: own ? [] : ps,
    });
  }
  return by.get(k);
}
export const fitsAt = (ctx, P, g, c, d0) => fitOf(ctx, P, g, c, d0).ok;

/** a move of `moves` from GW x > A buys back a player plan `ev` has in a week (no Free Hit's) between his last sale (by
 *  a move of `moves` or a transfer of yours, `mine`; else GW A) and x: the exact sale's rule keeps the player it buys
 *  out from then until x (memory.composePins). → bool */
export function rebought(P, moves, ev, mine) {
  return moves.some((m) => {
    if (m.gw <= P.A) return false;
    const sold = [...moves, ...mine].filter((x) => x.out === m.in && x.gw < m.gw).map((x) => x.gw);
    const from = Math.max(P.A, ...sold);
    return ev.gws.some((s) => s.gw >= from && s.gw < m.gw && s.chip !== 'fh' && s.squad.includes(m.in));
  });
}

/** A plan's GW-g choice as a key: GW g's decision only, the moves it makes there or the Wildcard or Free Hit it plays
 *  there (a chip in a later week is that week's decision, never a second "GW7 roll"). */
export const forkKey = (p, g) =>
  SQUAD_CHIPS.has(p.chips?.[g])
    ? p.chips[g]
    : p.moves
        .filter((m) => m.gw === g)
        .map((m) => `${m.out}>${m.in}`)
        .sort()
        .join(',');
