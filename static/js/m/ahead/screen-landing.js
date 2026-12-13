// Capture a transfer's starting position and animate the cards when the plan lands.

import { reduceMotion } from '../../ui.js';
import { FLY_EASE } from './core.js';
import { addPlan, planTake } from './presolve.js';

/** The landing's motion (owner, 2026-10-20): on a pitch mounted anew after an edit landed (a take, its Undo, an
 *  "instead of", a pair: FLASH) each new player comes forward into his card's place (200 ms) and the one who stood
 *  there goes up behind him and fades (his card's copy, .ah-ghost); the buy a tap took (takeFrom: S.fly) comes from
 *  where he was drawn. More than LAND_MAX new at once (a Wildcard's squad): the pitch's own cross-fade. Reduce
 *  Motion: a 150 ms cross-fade in place. Their cards' own flip (pitch.js) gives way to it; keyboard or VoiceOver
 *  focus moves to the tapped buy. S.fly once, on the first draw of the week that has him, within FLY_MS of the take;
 *  the cards as they stood: S.snap (mountHere). */
const FLY_MS = 2500,
  LAND_MAX = 3;

export function landingPart(V, closePlace) {
  /** Take choice pl (or, with `act`, take a transfer of yours back) from where it is drawn (`from`: its tab, or its
   *  card dealt in a place), through addOnce (one tap; ignored just after a re-flow): the pitch drawn after it lands
   *  brings the buy `inId` from there into his card's place and sends the player in front (`a`'s card) up behind him
   *  (landMotion). */
  function takeFrom(ev, P, g, pl, from, a, inId, act = () => addPlan(V.ctx, g, pl)) {
    const { S, addOnce, cardIn, pitchHost } = V;
    addOnce(
      ev,
      () => {
        const card = cardIn(pitchHost.querySelector(':scope > .pm'), a);
        // focus goes to him for a keyboard or VoiceOver (click with no pointer: detail 0), never a ring after a tap
        S.fly = {
          gw: g,
          at: Date.now(),
          inId,
          a,
          focus: ev.detail === 0,
          from: from.getBoundingClientRect(),
          ghost: card && { node: card.cloneNode(true), rect: card.getBoundingClientRect() },
        };
        const ok = act();
        if (ok) closePlace(false);
        else S.fly = null;
        return ok;
      },
      pl ? planTake(P, g, pl).own : [],
    );
  }
  function landMotion(fresh, g) {
    const { S, cardBoxes, cardIn, ctl, pitchHost, redeck } = V;
    const snap = S.snap;
    S.snap = null;
    if (S.fly && (Date.now() - S.fly.at > FLY_MS || S.fly.gw !== g)) S.fly = null;
    const f = S.fly;
    const root = pitchHost.querySelector(':scope > .pm'),
      rows = root?.querySelector(':scope > .pm-field > .pm-rows');
    if (!root || !rows || !snap || (!f && !fresh?.cards?.[g]?.length)) return;
    if (f && !cardIn(root, f.inId)) return; // his card not drawn yet (the take still lands): the next draw's
    S.fly = null;
    const ids = new Set([...(fresh?.cards?.[g] ?? []), ...(f ? [f.inId] : [])].map(Number));
    const now = cardBoxes(root);
    const here = new Set(now.map((c) => c.id));
    const fresh2 = now.filter((c) => ids.has(c.id) && !snap.has(c.id));
    // cards that left, by where they stood; for the tapped buy, the card he waited behind
    const gone = [...snap].filter(([id]) => !here.has(id) && id !== f?.a).map(([id, x]) => ({ id, ...x }));
    if (fresh2.length > LAND_MAX) return;
    const moves = fresh2
      .map((c) => {
        const r = c.n.getBoundingClientRect(),
          mine = f?.inId === c.id ? f : null;
        const dist = (x) => Math.hypot(x.rect.left - r.left, x.rect.top - r.top);
        const was = mine
          ? mine.ghost
          : (gone.filter((x) => dist(x) < Math.max(8, r.width / 2)).sort((x, y) => dist(x) - dist(y))[0] ?? null);
        if (was && !mine) gone.splice(gone.indexOf(was), 1);
        return land(c.n, r, rows, mine?.from ?? null, was);
      })
      .filter(Boolean);
    if (f?.focus) cardIn(root, f.inId)?.focus({ preventScroll: true });
    // the choices are placed from the cards' boxes (renderDecks), which the motion holds off their places until it
    // ends; placed meanwhile (a resize the mount made: refitPitch's redeck), a card behind would find less turf than a
    // tab and draw edges or none. So none is placed while they move (redeck); once landed, they are placed again
    if (!moves.length) return;
    const landing = Promise.allSettled(moves.map((a) => a.finished));
    S.landing = landing;
    landing.then(() => {
      if (S.landing !== landing) return;
      S.landing = null;
      if (ctl.isConnected) redeck();
    });
  }
  /** Card `to` (at r) lands: from `from` (a rect) or from behind his slot; `was` ({rect, node}, the card that stood
   *  there) goes up behind him and fades. → his card's motion (an Animation) | null */
  function land(to, r, rows, from, was) {
    to.querySelector('.pm-face.back')?.remove();
    for (const a of to.querySelector('.pm-face.front')?.getAnimations?.() ?? []) a.finish();
    to.classList.add('ah-landed');
    const base = rows.getBoundingClientRect();
    const ghost = was?.node ?? null;
    if (ghost) {
      ghost.removeAttribute('data-id');
      ghost.classList.remove('ah-stepout', 'ah-landed');
      ghost.classList.add('ah-ghost');
      ghost.setAttribute('aria-hidden', 'true');
      ghost.inert = true;
      Object.assign(ghost.style, { left: `${was.rect.left - base.left}px`, top: `${was.rect.top - base.top}px` });
      rows.append(ghost);
    }
    const off = () => ghost?.remove();
    if (!to.animate) {
      off();
      return null;
    }
    if (reduceMotion()) {
      const a = to.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150 });
      if (ghost) ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: 'forwards' }).onfinish = off;
      return a;
    }
    // behind him: a tab's height and its 4 px up (the card behind's place)
    const lift = from && was ? Math.max(24, was.rect.top - from.top) : 28;
    const a = to.animate(
      from
        ? [
            { transform: `translate(${from.left - r.left}px, ${from.top - r.top}px)`, zIndex: 6 },
            { transform: 'none', zIndex: 6 },
          ]
        : [
            { transform: `translateY(${-lift}px) scale(.94)`, opacity: 0.7, zIndex: 1 },
            { transform: 'none', opacity: 1, zIndex: 4 },
          ],
      { duration: 200, easing: FLY_EASE },
    );
    if (ghost)
      ghost.animate(
        [
          { transform: 'none', opacity: 1 },
          { transform: `translateY(${-lift}px) scale(.94)`, opacity: 0 },
        ],
        { duration: 200, easing: FLY_EASE, fill: 'forwards' },
      ).onfinish = off;
    return a;
  }
  return { takeFrom, landMotion, land };
}
