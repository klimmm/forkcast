// Pointer and touch registration for the Ahead pitch and week switcher.

import { flick, h, holdTouch, reduceMotion, svg } from '../../ui.js';
import { CHIPS_OFF } from '../calls.js';
import { pitchChoice } from './buys.js';
import { GRIP_MS, LONG_MS, TC_MS, plan } from './core.js';

export const LIFT_MS = 350;

/** A hold's progress at the finger (owner, 2026-10-22): a ring round the point (x, y) filling over `ms` (m-ahead.css
 *  .ah-hold), `word` over it, what the hold plays ("TC", "BB"); its caller stops it when the hold fires, or the finger
 *  lifts or moves first, so a ring that hasn't filled never acts. Nothing without a page (the node tests). → stop() */
const holdFill = (x, y, ms, word = null) => {
  if (!globalThis.document?.body) return () => {};
  const n = h(
    'div.ah-hold',
    { 'aria-hidden': 'true', style: { left: `${x}px`, top: `${y}px`, '--ms': `${ms}ms` } },
    svg(
      'svg',
      { viewBox: '0 0 56 56' },
      svg('circle', { class: 'tr', cx: 28, cy: 28, r: 25 }),
      svg('circle', { class: 'fl', cx: 28, cy: 28, r: 25, pathLength: 100 }),
    ),
    word ? h('span.ah-holdw', null, word) : null,
  );
  document.body.append(n);
  return () => n.remove();
};

export function bindScreenInput({
  S,
  atEdge,
  benchBare,
  ctx,
  dragBadge,
  dragTo,
  historyTiles,
  liftShirt,
  lifted,
  pitchChip,
  pitchEnd,
  pitchHost,
  pressed,
  rail,
  railEnd,
  railWrap,
  setGw,
  spentClick,
  spentDown,
  spentUp,
  stray,
  swipeGw,
  tickAt,
  unfill,
}) {
  // ---------------------------------------------------------------- the GW switcher: tap, scrub, keys

  railWrap.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || (historyTiles.childElementCount && e.pointerType === 'touch')) return;
    S.drag = {
      rail: {
        x: e.clientX,
        y: e.clientY,
        dragging: false,
        pid: e.pointerId,
        edge: atEdge(e),
        scrollStart: railWrap.scrollLeft,
        end: railEnd,
      },
    };
  });
  railWrap.addEventListener('pointermove', (e) => {
    const st = S.drag?.rail;
    if (!st || st.pid !== e.pointerId) return;
    const dx = e.clientX - st.x,
      dy = e.clientY - st.y;
    if (!st.dragging && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
      st.dragging = true;
      rail.classList.add('dragging');
      try {
        railWrap.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic pointer */
      }
    } else if (!st.dragging && Math.abs(dy) > 10) {
      S.drag = null;
      return;
    }
    if (!st.dragging) return;
    if (historyTiles.childElementCount) {
      railWrap.scrollLeft = st.scrollStart - dx;
      return;
    }
    if (railWrap.scrollWidth > railWrap.clientWidth) {
      const bounds = railWrap.getBoundingClientRect();
      if (e.clientX > bounds.right - 20 || e.clientX < bounds.left + 20) railWrap.scrollLeft += e.movementX;
    }
    // a GW past the plan (edgeTicks) is passed over: its word comes from a tap, not from every scrub across it
    const tk = tickAt(e.clientX, e.clientY);
    const gg = tk && !tk.classList.contains('edge') ? Number(tk.dataset.gw) : NaN;
    if (Number.isFinite(gg) && gg !== Number(ctx.store.get('gw'))) setGw(gg);
  });
  railWrap.addEventListener('pointerup', railEnd);
  railWrap.addEventListener('pointercancel', railEnd);
  rail.addEventListener('contextmenu', (e) => e.preventDefault());
  // the keys: the tiles' radio group (ui.roving, where ticks is made)

  // ---------------------------------------------------------------- the pitch: swipe ±1 GW, long-press a shirt → a
  // tick (M6), drag the C badge onto another shirt (M4, phone-only)

  pitchHost.addEventListener('pointerdown', (e) => {
    // a tab (a bench player's too: the Bench Boost is the empty bench's), a token and an open place have their own taps
    // and hold (renderDecks, drawPlace): no lift, swipe or Bench Boost starts there (a plate's every one: the ⇄ handle
    // is a plate; owner, 2026-10-25); a card's mark (cardMarks: its 44 px target over the card, review 7 B13) still
    // starts the pitch's swipe, its tap its own
    if (e.button > 0 || e.target.closest('.ah-place, .ah-decks button:not(.ah-cm:not(.tno))')) return;
    const P = pitchHost.classList.contains('historical') ? null : plan(ctx);
    // the C's armband or the V's
    const badge = e.target.closest('.pm-badge[data-badge="c"], .pm-badge[data-badge="v"]');
    const bare = benchBare(e);
    const pl = bare ? null : e.target.closest('.pm-pl[data-id], .pm-bs[data-id]');
    const st = {
      x: e.clientX,
      y: e.clientY,
      id: pl ? Number(pl.dataset.id) : null,
      pl,
      moved: false,
      lifted: false,
      pid: e.pointerId,
      src: pitchHost,
      edge: atEdge(e),
      fl: flick().add(e.clientX, e.timeStamp),
      end: pitchEnd,
    };
    S.drag = { pitch: st, used: false };
    // the armband drags after a short hold (GRIP_MS): a finger that moves before it scrolls; the C held still (TC_MS)
    // plays the Triple Captain there or takes it off (owner, 2026-10-13): a drag moves it, a still hold plays it
    if (badge && P) {
      st.badge = badge.dataset.badge;
      st.timer = setTimeout(() => {
        st.held = true;
      }, GRIP_MS);
      if (st.badge === 'c' && P.editable && !CHIPS_OFF) {
        st.fill = holdFill(e.clientX, e.clientY, TC_MS, 'TC');
        st.chip = setTimeout(() => {
          unfill(st);
          if (!st.flying) pitchChip(st, 'tc');
        }, TC_MS);
      }
      return;
    }
    if (pl && P?.editable && !pitchChoice(ctx, P)) st.timer = setTimeout(() => liftShirt(st, e), LONG_MS);
    // the bench held where no shirt is (its labels, its edges): the Bench Boost there, or off (owner, 2026-10-13); its
    // progress fills at the finger (holdFill)
    else if (bare && P?.editable && !CHIPS_OFF) {
      st.fill = holdFill(e.clientX, e.clientY, LONG_MS, 'BB');
      st.timer = setTimeout(() => {
        unfill(st);
        pitchChip(st, 'bb');
      }, LONG_MS);
    }
  });
  pitchHost.addEventListener('pointermove', (e) => {
    const st = S.drag?.pitch;
    if (!st || st.pid !== e.pointerId || st.done) return;
    st.fl.add(e.clientX, e.timeStamp);
    const dx = e.clientX - st.x,
      dy = e.clientY - st.y;
    if (st.badge) {
      const far = Math.hypot(dx, dy) > 6;
      // the armband gripped (GRIP_MS) and moving past a still finger's 3 px: it can only move now, its Triple Captain
      // off (owner, 2026-10-22)
      if (st.held && Math.hypot(dx, dy) > 3) {
        clearTimeout(st.chip);
        unfill(st);
      }
      if (st.flying || (st.held && far)) dragBadge(st, e);
      if (st.held || !far) return;
      // moved before the hold: no armband drag, no Triple Captain; the finger is the shirt's (the screen scrolls, or
      // the pitch swipes)
      clearTimeout(st.timer);
      clearTimeout(st.chip);
      unfill(st);
      st.badge = false;
    }
    if (!st.lifted && Math.hypot(dx, dy) > 8) {
      st.moved = true;
      clearTimeout(st.timer);
      unfill(st);
      // sideways: the swipe's lock (never from the screen's edge: atEdge)
      if (!st.edge && Math.abs(dx) > Math.abs(dy)) {
        st.swipe = true;
        try {
          pitchHost.setPointerCapture(e.pointerId);
        } catch {
          /* synthetic pointer */
        }
      }
    }
    // the pitch follows the finger, a third as far where no week is that way (the window's first or last); under Reduce
    // Motion it stays put and the week swaps on the lift
    if (st.swipe && !reduceMotion()) {
      st.tx = swipeGw(dx) != null ? dx : dx / 3;
      pitchHost.classList.remove('settle');
      pitchHost.style.transform = `translateX(${st.tx}px)`;
    }
    if (st.lifted) dragTo(e);
  });
  pitchHost.addEventListener('pointerup', pitchEnd);
  pitchHost.addEventListener('pointercancel', pitchEnd);
  pitchHost.addEventListener('transitionend', (e) => {
    if (e.target === pitchHost) pitchHost.classList.remove('settle');
  });
  // shirts are touch-action: pan-y so the screen scrolls from them; once a shirt is lifted (long-press) or the C badge
  // is held (GRIP_MS), the drag owns the finger: stop the scroll (needs a non-passive listener)
  pitchHost.addEventListener(
    'touchmove',
    (e) => {
      const st = S.drag?.pitch;
      if (st && (st.lifted || (st.badge && st.held))) holdTouch(e);
    },
    { passive: false },
  );
  pitchHost.addEventListener('contextmenu', (e) => e.preventDefault());
  globalThis.addEventListener('pointerdown', pressed, true);
  const strays = ['pointerup', 'pointercancel', 'keydown', 'blur'];
  for (const t of strays) globalThis.addEventListener(t, stray);
  const lifts = ['pointerup', 'pointercancel', 'blur'];
  for (const t of lifts) globalThis.addEventListener(t, lifted);
  globalThis.addEventListener('pointerup', spentUp);
  globalThis.addEventListener('pointerdown', spentDown, true);
  globalThis.addEventListener('click', spentClick, true);

  return () => {
    for (const t of lifts) globalThis.removeEventListener(t, lifted);
    for (const t of strays) globalThis.removeEventListener(t, stray);
    globalThis.removeEventListener('pointerdown', pressed, true);
    globalThis.removeEventListener('pointerup', spentUp);
    globalThis.removeEventListener('pointerdown', spentDown, true);
    globalThis.removeEventListener('click', spentClick, true);
  };
}
