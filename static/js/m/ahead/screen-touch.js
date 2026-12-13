// screen.js mount: swipes, drags, the armband and subs

import { EDGE_PX, SPENT_PX, adjacentWeek, plan, squadBefore, weekOf } from './core.js';
import { h, fill, reduceMotion } from '../../ui.js';
import { COPY } from '../calls.js';
import { sub, useChip, veto } from './edits.js';
import { inkAt } from './buys.js';
import { shirtOf, squadWeek } from './pieces.js';
import * as E from '../../plan/engine.js';
import { rowTouchPart } from './screen-row-touch.js';
import { armbandPart } from './screen-armband.js';

/** What lies under (x, y) past the cards' marks (screen-decks cardMarks: their 44 px targets reach over the cards; review
 *  7 B13): a drag's drop finds the card there. */
const underMarks = (x, y) => document.elementsFromPoint(x, y).find((el) => !el.closest('.ah-cm')) ?? null;

export function touchPart(V) {
  const spend = (e) => {
    const { spent } = V;
    return Object.assign(spent, { on: true, x: e.clientX, y: e.clientY });
  };
  /** A swipe that acts (the pitch's week, a move row's veto) lets its finger go at once: spent, its click is swallowed
   *  (spentClick), so it holds no re-draw (S.down, lifted) and the screen draws the change now, not LIFT_MS on. */
  const letGo = (e) => {
    const { S } = V;
    return S.down.delete(e.pointerId);
  };
  /** A finger down within EDGE_PX of the screen's sides: the system's back / forward swipe, never a swipe or scrub of
   *  ours; a tap or long press there stays one. */
  const atEdge = (e) => {
    const { el } = V;
    const box = el.getBoundingClientRect();
    return e.clientX - box.left < EDGE_PX || box.right - e.clientX < EDGE_PX;
  };
  const tickAt = (x, y) => {
    const { ticks } = V;
    return [...ticks.querySelectorAll('.ah-tick')].find((t) => {
      const r = t.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    });
  };
  const railEnd = (e) => {
    const { S, rail, setGw } = V;
    const st = S.drag?.rail;
    if (!st) return;
    S.drag = null;
    rail.classList.remove('dragging');
    // a tap on a GW, or a scrub that ended (it switched GW as it went): the gesture is spent, its click is not a tap
    if (e.type !== 'pointerup') return;
    if (st.dragging) {
      spend(e);
      return;
    }
    // a tap moved under 10 px in all: a finger that went further (sideways at the screen's edge) picks nothing
    if (Math.hypot(e.clientX - st.x, e.clientY - st.y) >= 10) return;
    const t = tickAt(e.clientX, e.clientY);
    if (t) {
      spend(e);
      setGw(Number(t.dataset.gw));
    }
  };
  /** A pitch gesture's hold ring gone (holdFill: its hold fired, or it was let go or moved first). */
  const unfill = (st) => {
    st.fill?.();
    st.fill = null;
  };
  /** The finger on the bench where no shirt is (its labels, its edges), by its point: a touch browser moves a touch on
   *  the labels' thin strip onto the card under it (Chrome's touch adjustment), so the event's target can't say. */
  const benchBare = (e) => {
    const { decks, pitchHost } = V;
    const inside = (n) => {
      const r = n.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    };
    const bench = pitchHost.querySelector('.pm-bench');
    // (nor a sub's plate, on his card under his label: labelWalls; its tap opens his place)
    return (
      !!bench &&
      inside(bench) &&
      ![...bench.querySelectorAll('.pm-bs'), ...decks.querySelectorAll('.ah-sp')].some(inside)
    );
  };
  /** The week a swipe of dx px goes to (left: the next, right: the one before), null past the window's last or first. */
  const swipeGw = (dx) => adjacentWeek(V.ctx, dx < 0 ? 1 : -1);
  const pitchEnd = (e) => {
    const { S, pitchHost, setGw } = V;
    const st = S.drag?.pitch;
    if (!st || st.pid !== e.pointerId) return;
    clearTimeout(st.timer);
    clearTimeout(st.chip);
    unfill(st);
    if (st.done) {
      releaseSoon(st);
      return;
    }
    // a gesture the system cancels (a call, the phone locked: pointercancel) never acts: it only cleans up
    const act = e.type === 'pointerup';
    if (st.lifted) {
      dropOn({ act });
      return;
    }
    if (st.badge && st.flying) {
      armband.dropBadge(st, { act });
      return;
    }
    const dx = e.clientX - st.x,
      dy = e.clientY - st.y;
    // 45 px, or a quick flick of a swipe (its lock: st.swipe) whose release carries it that far (ui.flick)
    const far = Math.abs(dx) > 45 ? dx : st.swipe ? st.fl.add(e.clientX, e.timeStamp).project(e.clientX) - st.x : 0;
    if (act && !st.edge && Math.abs(far) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      S.drag.used = true;
      const g = swipeGw(far);
      if (g != null) {
        // the new week's pitch comes in from the side the finger went, beside where it left this one (mountHere), now
        settle();
        if (st.tx != null) S.slide = dx + (far < 0 ? 1 : -1) * pitchHost.clientWidth;
        letGo(e);
        setGw(g);
        releaseSoon(st);
        return;
      }
    }
    if (st.tx != null) settle(st.tx); // back in place: short of a week, no week that way, or cancelled
    releaseSoon(st);
  };
  /** The pitch to its place from x px over --dur (.settle, m-ahead.css: --ease, no overshoot): from where a swipe left
   *  it, or from beside it (a swipe's new week); with no x, or under Reduce Motion, at once. Its inline transform goes
   *  at once (mountPitch and fitPitch never meet a stale one); .settle at the transition's end or the next swipe. */
  function settle(x = 0) {
    const { pitchHost } = V;
    const s = pitchHost.style;
    pitchHost.classList.remove('settle');
    s.transform = x && !reduceMotion() ? `translateX(${x}px)` : '';
    if (!s.transform) return;
    void pitchHost.offsetWidth; // from x: the transition starts there
    pitchHost.classList.add('settle');
    s.transform = '';
  }
  /** The gesture ended (gesture(): no longer under way); cleared once its pointerup has run everywhere (the window's
   *  `spentUp` reads S.drag.used). */
  const releaseSoon = (st) => {
    const { S } = V;
    st.ended = true;
    setTimeout(() => {
      if (S.drag && Object.values(S.drag).includes(st)) S.drag = null;
    }, 0);
  };
  /** The gesture under way (the switcher's, the pitch's or a move row's), null once its release has been handled. */
  const gesture = () => {
    const { S } = V;
    return [S.drag?.rail, S.drag?.pitch, S.drag?.row].find((st) => st && !st.ended) ?? null;
  };
  /** End the gesture under way as the system's cancel ends it, by its own handler: nothing acts; a lifted shirt or row,
   *  or the armband, goes back and the pitch to its place. */
  const cancelGesture = () => {
    const st = gesture();
    st?.end({ type: 'pointercancel', pointerId: st.pid, clientX: st.x, clientY: st.y, timeStamp: performance.now() });
  };

  const armband = armbandPart(V, { underMarks, unfill, releaseSoon });

  /** The shirt's drag to a tick: a lifted ghost follows the finger, valid ticks glow; also onto a player (`subs`: the
   *  ids he can swap with, outlined on the pitch; `onPlayer(id)` the drop there). */
  function lift(st, e, { ghost, valid, onDrop, hintText, subs = [], onPlayer = null }) {
    const { S, hint, pitchHost, ticks } = V;
    st.lifted = true;
    S.drag.used = true;
    try {
      st.src.setPointerCapture(e.pointerId);
    } catch {
      /* the finger already left */
    }
    st.ghost = h('div.ah-dragghost', { 'aria-hidden': 'true' }, ghost);
    document.body.append(st.ghost);
    st.onDrop = onDrop;
    st.subs = new Set(subs);
    st.onPlayer = onPlayer;
    for (const n of pitchHost.querySelectorAll('.pm-pl[data-id], .pm-bs[data-id]'))
      n.classList.toggle('ah-subok', st.subs.has(Number(n.dataset.id)));
    fill(hint, h('span', null, hintText));
    hint.classList.add('on');
    for (const t of ticks.querySelectorAll('.ah-tick')) {
      const ok = valid.includes(Number(t.dataset.gw));
      t.classList.toggle('glow', ok);
      t.classList.toggle('bad', !ok);
    }
    dragTo(st.last ?? e);
  }
  function dragTo(e) {
    const { S, pitchHost, ticks } = V;
    const st = S.drag?.pitch;
    if (!st?.ghost) {
      if (st) st.last = e;
      return;
    }
    st.ghost.style.transform = `translate(${e.clientX - 28}px, ${e.clientY - 50}px) scale(1.06)`;
    st.over = null;
    if (st.subs?.size) {
      const under = underMarks(e.clientX, e.clientY)?.closest?.('.pm-pl[data-id], .pm-bs[data-id]');
      const id = under instanceof HTMLElement && pitchHost.contains(under) ? Number(under.dataset.id) : null;
      st.overPl = id !== null && st.subs.has(id) ? id : null;
      for (const n of pitchHost.querySelectorAll('.ah-captarget'))
        n.classList.toggle('ah-captarget', n === under && st.overPl !== null);
      if (st.overPl !== null) under.classList.add('ah-captarget');
    }
    for (const t of ticks.querySelectorAll('.ah-tick')) {
      const r = t.getBoundingClientRect();
      const on =
        t.classList.contains('glow') &&
        e.clientX >= r.left &&
        e.clientX <= r.right &&
        e.clientY >= r.top - 28 &&
        e.clientY <= r.bottom + 12;
      t.classList.toggle('hover', on);
      if (on) st.over = Number(t.dataset.gw);
    }
  }
  /** The lifted shirt let go: on a glowing week, its onDrop (act: a pointerup; a cancelled drag only cleans up, its
   *  redraw scheduled: a cancel from the next press's capture would otherwise redraw the screen under that press before
   *  its own handlers run). */
  function dropOn({ act = true } = {}) {
    const { S, hint, pitchHost, render, schedule, ticks } = V;
    const st = S.drag?.pitch;
    if (!st) return;
    st.ghost?.remove();
    hint.classList.remove('on');
    st.pl?.classList.remove('ah-lifted');
    for (const t of ticks.querySelectorAll('.ah-tick')) t.classList.remove('glow', 'bad', 'hover');
    for (const n of pitchHost.querySelectorAll('.ah-subok, .ah-captarget'))
      n.classList.remove('ah-subok', 'ah-captarget');
    releaseSoon(st);
    if (act) render();
    else schedule();
    if (act && st.over != null) st.onDrop(st.over);
    else if (act && st.overPl != null) st.onPlayer?.(st.overPl);
  }

  /** The pitch's chip gestures (owner, 2026-10-13): the C held still plays the Triple Captain in the viewed week, the
   *  bench held where no shirt is the Bench Boost, either taken off when the week plays it (useChip: its toast, Undo,
   *  or why it can't); the gesture is spent (the finger's moves and its click). */
  function pitchChip(st, chip) {
    const { S, ctx, gwNow, learn } = V;
    st.done = true;
    S.drag.used = true;
    learn('chips');
    useChip(ctx, chip, gwNow(plan(ctx)));
  }
  /** A shirt held (LONG_MS): dropped on a glowing week, sold from then (Replace); dropped on an outlined player of the
   *  viewed week, swapped with him (owner, 2026-10-13; ahead.sub: engine.swapCandidates keeps a legal formation, the
   *  armband moving as FPL moves it; none while GW A is under way). */
  function liftShirt(st, e) {
    const { ctx, gwNow, learn } = V;
    const P = plan(ctx);
    const id = st.id;
    const g = gwNow(P);
    const w = weekOf(P, g);
    // a Wildcard's or Free Hit's own player (the chip brought him in: not in the squad going into its week) dropped on
    // that week is ruled out of its squad there, the chip picking another (owner, 2026-10-13; the player card's Sell ·
    // Not GW7: veto, scope 'gw')
    const chipOut = !!squadWeek(w) && w.squad.includes(id) && !squadBefore(P, g).includes(id) && !inkAt(ctx, P, g);
    const valid = P.gws.filter((x) => (squadBefore(P, x).includes(id) || (chipOut && x === g)) && !inkAt(ctx, P, x));
    const subs = w && !inkAt(ctx, P, g) ? E.swapCandidates(w, id, P.L.pos) : [];
    // nothing to swap or sell: it lifts all the same and says so (every week .bad, a drop does nothing), as a row does
    learn('pitch');
    st.pl.classList.add('ah-lifted');
    lift(st, e, {
      ghost: shirtOf(P.L, id, 56),
      valid,
      subs,
      hintText: COPY.liftShirt(
        P.L.name(id),
        subs.length > 0,
        valid.some((x) => !(chipOut && x === g)),
        chipOut ? g : null,
      ),
      onDrop: (x) =>
        chipOut && x === g ? veto(ctx, { gw: g, out: null, in: id }, { scope: 'gw' }) : ctx.openSheet('replace', id, x),
      onPlayer: (o) => sub(ctx, g, id, o),
    });
  }

  // ---------------------------------------------------------------- wiring

  // a finger down anywhere but the rail holds the background re-renders (schedule) until it lifts: then they draw, once
  // the gesture's own pointerup handlers (and releaseSoon) have run and its click has landed (lifted). A press first
  // ends what was held before it whose release never came (Chrome on macOS: a lifted shirt left on the screen): its
  // gesture as cancelled, and, with no other pointer down (isPrimary), its pointer no longer counted down
  const pressed = (e) => {
    const { S, el, rail } = V;
    cancelGesture();
    if (e.isPrimary) S.down.clear();
    // the Week sheet's too: it is drawn by render (a landing must not draw its rows anew under a finger)
    if ((!rail.contains(e.target) && el.contains(e.target)) || S.week?.sheet.el.contains(e.target))
      S.down.add(e.pointerId);
  };
  // so does a release its gesture's own handler never had (bubbling: after it), Escape, or the window losing focus
  const stray = (e) => {
    const st = gesture();
    if (st && (e.type === 'blur' || (e.type === 'keydown' ? e.key === 'Escape' : e.pointerId === st.pid)))
      cancelGesture();
  };
  const lifted = (e) => {
    const { LIFT_MS, S, covered, render } = V;
    const draw = () =>
      setTimeout(() => {
        if (!S.down.size && S.held && !covered()) {
          S.held = false;
          render();
        }
      }, 0);
    if (e.type === 'blur') {
      S.down.clear();
      if (S.held) draw();
      return;
    }
    if (!S.down.has(e.pointerId)) {
      if (!S.down.size && S.held) draw();
      return;
    } // a finger on the rail (never held)
    // a tap's click comes after its pointerup: its finger counts as down until that click has landed on the control it
    // was on, or LIFT_MS on when no click comes (a scroll, a drag), so nothing re-draws in between (a chip row drawn
    // there sent "Take Bench Boost off" to the row)
    const id = e.pointerId;
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      globalThis.removeEventListener('click', soon, true);
      S.down.delete(id);
      if (!S.down.size && S.held) draw();
    };
    // caught as it starts, gone a task later: after every handler of it, a control's that stops its propagation too, a
    // take's + (addOnce), whose plan pre-solved lands in its tap and waited LIFT_MS to be drawn
    const soon = () => setTimeout(go, 0);
    globalThis.addEventListener('click', soon, true);
    setTimeout(go, LIFT_MS);
  };
  // a gesture its own pointerup acted on (a GW tapped or scrubbed on the switcher: railEnd; a swipe, a drop or a row
  // swiped away: S.drag.used) is not also a tap: the browser's click after it lands on whatever the re-draw put under
  // the finger. That one click is swallowed in the window's capture phase (before any control's own, a sheet's too):
  // only within SPENT_PX of the pointerup's point and only until the next finger goes down; a keyboard's or assistive
  // tech's click (detail 0) never is. No time limit: a busy page dispatches that click late.
  const spentUp = (e) => {
    const { S } = V;
    if (S.drag?.used) spend(e);
  }; // bubbling: after the gesture's own pointerup handlers
  const spentDown = () => {
    const { spent } = V;
    spent.on = false;
  };
  const spentClick = (e) => {
    const { spent } = V;
    if (!spent.on || e.detail === 0) return;
    const ours = Math.hypot(e.clientX - spent.x, e.clientY - spent.y) <= SPENT_PX;
    spent.on = false;
    if (!ours) return;
    e.stopPropagation();
    e.preventDefault();
  };
  return {
    spend,
    letGo,
    atEdge,
    tickAt,
    railEnd,
    unfill,
    benchBare,
    swipeGw,
    pitchEnd,
    settle,
    releaseSoon,
    gesture,
    cancelGesture,
    ...armband,
    lift,
    dragTo,
    dropOn,
    pitchChip,
    liftShirt,
    ...rowTouchPart(V, { atEdge, letGo, releaseSoon }),
    pressed,
    stray,
    lifted,
    spentUp,
    spentDown,
    spentClick,
  };
}
