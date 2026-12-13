// srcs: 'week' | 'next' | 'sheet' → {P, gw, sig, owner, asks: [ask], made: [ask], tried: Set(tap id)}; failed: keys of failed
// solves (not your rules'); at: viewed week {P, g} (plansOf); ctx: the page's; tapped: SOLVES.asked at your last tap
// (null before the first: a page's load is no action), tappedOn: the team it was on
export const AHEAD = {
  srcs: new Map(),
  failed: new Set(),
  at: null,
  ctx: null,
  watching: false,
  asked: [],
  dropped: new Map(),
  landed: new Map(),
  took: null,
  tapped: null,
  tappedOn: null,
  showing: new Set(),
  suggested: new Set(),
  urgent: new Set(),
};

// Prepared roots and roll comparisons are read by the choice solver's fork cache.
export const preparedFork = (ask) => ask.kind === 'root' || ask.kind === 'ref';

// the slot's fork solve in flight (lane 0: forkFlights), when a refused or cancelled ask may go again, and the landed
// solves' count (pairChanged; plansOf's cache keys on it)
export const PAIR = { flight: null, until: 0, prepUntil: 0, rev: 0 };
export const PAIR_AGAIN_MS = 1500,
  PAIR_HOLD_MS = 30000;

/** A suggested plan's solve landed: the week line, the choices on the pitch and an open Week sheet alone re-draw (Ahead's
 *  mount listens to aheadPair: renderPair). */
export const pairChanged = (ctx) => ctx.store.set('aheadPair', ++PAIR.rev);

export const rulesKey = (P) => JSON.stringify(P.pins.filter((p) => p.id !== 'hold' && p.id !== 'hits'));

/** Speculative-slot solves of this browser a suggested plan's solve takes the slot from: its own background asks (a
 *  chip preparation, the options road; each asked again later) and an older fork. A Wish solve is a sheet you are
 *  looking at: the fork waits for it. */
export const PAIR_TAKES = new Set(['chipprep', 'speculative', 'pair', 'card', 'pairnext', 'presolve']);
/** …and those the next week's preparation (prepNext) goes beside, in a lane of its own: never a Wish's or the options
 *  road's. */
export const PREP_BESIDE = new Set(['chipprep', 'pair', 'card', 'pairnext', 'presolve']);
