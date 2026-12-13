import { SOLVES, attach } from '../memory.js';
import { AHEAD } from './presolve-state.js';

// and nothing asked ahead past the owner's 6 after a tap (2026-11-02), whichever asks first: the rest waits for the
// next tap (forkPump: tapSpent; QA solve-budget, 2026-11-04: 8 on a card's ×, a place's own four and four ahead)
const SOLVE_MAX = 6;

// (the page's own team, memory's attached shell, never only AHEAD.ctx: that is set by the first solve asked ahead, so a tap
// before it was counted for no team, and once a solve ahead set it no tap of that team's was ever spent: 7 solves after
// GW13's tab; qa-tk118 j-ahead-random-b2, the dev page 2026-11-09 tappedOn null)
const teamOn = () => (AHEAD.ctx ?? attach()?.ctx)?.store.get('entry') ?? null;
// (your taps counted from the page's first: a page reloaded onto a week with your transfer made presolves nothing before
// its first tap, so the listener watchPage added missed it and that tap's preparation went past the 6; qa-cold trace)
// (…from the press, not the click: a tab's week is drawn on the press and asked its solves before the click came, so
// they went uncounted and a tap asked 7; qa-tk117 j-ahead-random-b2. A click with no press just before it, a keyboard's
// or a script's, counts from itself; one right after its press is the same tap)
let pressedAt = 0;
/** A tap of yours: the 6 solves after it counted from here (tapSpent). */
export const tapNow = () => {
  AHEAD.tapped = SOLVES.asked;
  AHEAD.tappedOn = teamOn();
};
if (typeof document !== 'undefined' && document.addEventListener) {
  const opt = { capture: true, passive: true };
  document.addEventListener(
    'pointerdown',
    () => {
      pressedAt = Date.now();
      tapNow();
    },
    opt,
  );
  document.addEventListener(
    'click',
    () => {
      if (Date.now() - pressedAt > 1000) tapNow();
    },
    opt,
  );
  document.addEventListener('keydown', tapNow, opt);
}

/** Your last tap on this team has asked the 6 it may (SOLVE_MAX). No tap yet is no action, nor the tap that opened it, a
 *  load like any other: its own solves spent the 6 and left Make the swap and Show another unsolved (owner, 2026-11-05,
 *  "Yes, full preparation"). */
export const tapSpent = (reserve = 0) =>
  AHEAD.tapped !== null && AHEAD.tappedOn === teamOn() && SOLVES.asked - AHEAD.tapped >= SOLVE_MAX - reserve;
