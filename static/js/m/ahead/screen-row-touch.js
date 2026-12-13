// Week sheet transfer swipes and the matching veto action from Why.

import { SWIPE_MS, SWIPE_PX, editable } from './core.js';
import { flick, holdTouch, reduceMotion } from '../../ui.js';
import { veto } from './edits.js';

export function rowTouchPart(V, { atEdge, letGo, releaseSoon }) {
  /** A Week sheet move row's gesture: its surface `fg` over the frame `row` (whose backdrop, "Not Groß · GW6", shows
   *  under it as it moves). Left past SWIPE_PX, or a quick flick whose release carries it that far (ui.flick), rules
   *  the buy out in this GW (vetoRow; owner, 2026-10-10: one swipe, the left one); right moves nothing. No long press
   *  (owner, 2026-10-19). */
  function wireMoveRow(row, fg, m) {
    const { S, learn } = V;
    fg.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      // a swipe may start on the row's × too: a tap there stays the button's (no swipe: its click; a swipe: spent, its
      // click swallowed)
      const st = {
        x: e.clientX,
        y: e.clientY,
        dx: 0,
        swiping: false,
        row,
        pid: e.pointerId,
        src: fg,
        edge: atEdge(e),
        fl: flick().add(e.clientX, e.timeStamp),
        end: up,
      };
      S.drag = { row: st, used: false };
    });
    fg.addEventListener('pointermove', (e) => {
      const st = S.drag?.row;
      if (!st || st.row !== row || st.pid !== e.pointerId) return;
      st.fl.add(e.clientX, e.timeStamp);
      const dx = e.clientX - st.x,
        dy = e.clientY - st.y;
      // a move of more than 6 px down or up decides too: in the Week sheet that is where the sheet's own drag starts
      // (app.js wireDrag), so a row never swipes while the sheet moves
      if (!st.swiping && (Math.hypot(dx, dy) > 8 || Math.abs(dy) > 6)) {
        // sideways from the screen's edge is the system's back swipe (atEdge): the row lets it go, as it does a scroll
        if (!st.edge && Math.abs(dx) > Math.abs(dy)) {
          st.swiping = true;
          S.drag.used = true;
          fg.classList.add('dragging');
          try {
            fg.setPointerCapture(e.pointerId);
          } catch {
            /* synthetic pointer */
          }
        } else {
          S.drag = null;
          return;
        }
      }
      if (st.swiping) {
        st.dx = Math.min(0, dx);
        fg.style.transform = `translateX(${st.dx}px)`;
      }
    });
    const up = (e) => {
      const st = S.drag?.row;
      if (!st || st.row !== row) return;
      releaseSoon(st);
      fg.classList.remove('dragging');
      // left only; past SWIPE_PX, or a quick flick whose release carries it that far (ui.flick)
      const far =
        !st.swiping || e.type !== 'pointerup'
          ? 0
          : st.dx < -SWIPE_PX
            ? st.dx
            : st.fl.add(e.clientX, e.timeStamp).project(e.clientX) - st.x;
      if (far < -SWIPE_PX) {
        letGo(e);
        learn('row');
        vetoRow(row, fg, m);
      } else fg.style.transform = '';
    };
    fg.addEventListener('pointerup', up);
    fg.addEventListener('pointercancel', up);
    fg.addEventListener(
      'touchmove',
      (e) => {
        if (S.drag?.row?.row === row && S.drag.row.swiping) holdTouch(e);
      },
      { passive: false },
    );
  }
  /** A swipe released past SWIPE_PX: the row springs back (its backdrop showing under it as it goes: .out) and the veto
   *  starts at once (its toast never waits for the motion), the row drawn again (the plan before it until the solver's
   *  lands with the new buy), never faded to nothing; a refused veto draws the row as it was. */
  function vetoRow(row, fg, m) {
    const { ctx, render } = V;
    row.classList.add('out');
    fg.style.transform = '';
    if (!veto(ctx, m, { scope: 'gw' })) render();
  }
  /** The Why sheet's "Not Groß · GW6" sends its row in the Week sheet under it the swipe's own way, left until its
   *  backdrop's words show, then releases it as a swipe (vetoRow). With the row not drawn (no Week sheet under it),
   *  Reduce Motion or no edit possible: the veto at once (a refusal says why and keeps the sheet). → bool */
  function vetoFromWhy(m) {
    const { S, ctx } = V;
    const at = `[data-gw="${m.gw}"][data-out="${m.out}"][data-in="${m.in}"]`;
    const row = S.week?.host.querySelector(`.ah-mrow${at}`),
      fg = row?.querySelector(':scope > .ah-fg');
    if (!row || !fg || reduceMotion() || !editable(ctx)) return veto(ctx, m, { scope: 'gw' });
    const words = row.querySelector(':scope > .ah-veto > span');
    row.classList.add('out');
    fg.style.transform = `translateX(-${Math.max(SWIPE_PX, (words?.offsetWidth ?? 0) + 32)}px)`; // the words and their 16 px each side
    setTimeout(() => vetoRow(row, fg, m), SWIPE_MS);
    return true;
  }

  return { wireMoveRow, vetoRow, vetoFromWhy };
}
