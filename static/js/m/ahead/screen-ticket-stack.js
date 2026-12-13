// Pointer gestures and drag feedback for the Ahead week stack.

import { reduceMotion } from '../../ui.js';
import { adjacentWeek } from './core.js';

/** A swipe on the stack past this, px: the prototype's (design_1105f ticket.html). */
const STACK_SWIPE_PX = 36;
const STACK_MOTION = { duration: 180, easing: 'cubic-bezier(.2,.7,.2,1)' };
/** The stack under a finger, px: it starts past `start`, follows up to `far`, and a quarter of that where no week is left
 *  (owner, 2026-11-05: "wont ever know if you moving anything"). */
const STACK_PULL = { start: 8, far: 96, end: 24 };

/** Swipes on the stack, cards and tabs alike: down or left the next week, up or right the one before. Left and right
 *  on a tab are the switcher's own scrub (rail). Up and down the card follows the finger, the tabs staying (owner,
 *  2026-11-06: "only full stack moving randomly"), on any screen: a short one scrolls from the pitch. Let go short of a
 *  swipe it goes back, past one holdStack takes the card from where the finger left it. The finger is let go at once: the
 *  week drawn at the release, not LIFT_MS on, when the card's picture has gone. */
export function bindTicketStack({ atEdge, ctx, letGo, setGw, spend, stack, strip }) {
  let at = null;
  const weekBy = (step) => adjacentWeek(ctx, step);
  const card = () => strip.querySelector(':scope > .ah-ticket');
  const pull = (px, axis) => {
    const c = card();
    if (c) c.style.transform = px ? `translate${axis}(${px}px)` : '';
  };
  const back = (px, axis) => {
    pull(0);
    if (px) card()?.animate([{ transform: `translate${axis}(${px}px)` }, { transform: 'none' }], STACK_MOTION);
  };
  // (d: the finger's way, on towards the next week where `on`)
  const reach = (d, on) => {
    const far = weekBy(on ? 1 : -1) != null ? STACK_PULL.far : STACK_PULL.end;
    return Math.sign(d) * Math.min(far, Math.abs(d) * (far === STACK_PULL.far ? 1 : 0.25));
  };
  stack.addEventListener('pointerdown', (e) => {
    if (at?.px != null || e.target.closest('.ah-weekpicker')) return;
    for (const selector of ['.ah-tkmine', '.ah-tkbody', '.ah-ticket']) {
      const area = e.target.closest(selector);
      if (area && area.scrollHeight > area.clientHeight + 1 && getComputedStyle(area).overflowY === 'auto') return;
    }
    at =
      e.isPrimary && e.button < 1
        ? {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            sideways: !atEdge(e) && !e.target.closest('.ah-railwrap'),
            px: null,
          }
        : null;
  });
  stack.addEventListener('pointermove', (e) => {
    if (at?.id !== e.pointerId) return;
    const dx = e.clientX - at.x,
      dy = e.clientY - at.y;
    if (at.px == null) {
      const across = at.sideways && Math.abs(dx) > Math.abs(dy);
      if (
        (across ? Math.abs(dx) : Math.abs(dy)) < STACK_PULL.start ||
        (!across && Math.abs(dy) < Math.abs(dx)) ||
        reduceMotion()
      )
        return;
      at.axis = across ? 'X' : 'Y';
      stack.setPointerCapture(e.pointerId);
    }
    at.px = at.axis === 'X' ? reach(dx, dx < 0) : reach(dy, dy > 0);
    pull(at.px, at.axis);
  });
  stack.addEventListener('pointercancel', (e) => {
    if (at?.id !== e.pointerId) return;
    back(at.px, at.axis);
    at = null;
  });
  stack.addEventListener('pointerup', (e) => {
    if (at?.id !== e.pointerId) return;
    const dx = e.clientX - at.x,
      dy = e.clientY - at.y,
      { sideways, px, axis } = at;
    at = null;
    const down = Math.abs(dy) > STACK_SWIPE_PX && Math.abs(dy) >= Math.abs(dx);
    const g = down || (sideways && Math.abs(dx) > STACK_SWIPE_PX) ? weekBy((down ? dy > 0 : dx < 0) ? 1 : -1) : null;
    if (px != null || down || g != null) {
      spend(e);
      letGo(e);
    }
    if (g == null) return back(px, axis);
    setGw(g);
    pull(0);
  });
}
