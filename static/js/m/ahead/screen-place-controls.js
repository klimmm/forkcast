// Opening and closing a player's place on the Ahead pitch.

import { reduceMotion } from '../../ui.js';
import { askPlace } from './plans.js';

export function placeControls(V) {
  /**
   * A player's place (owner, 2026-10-20): his row steps aside and every choice for his card deals out beside him on
   * the turf in rank order, one way (placeOrder, slotsBeside: best nearest, the Roll last; a row-mate steps out where
   * one takes his slot), each a pitch card (pitch.pitchCard: this week's fixture and points; a tap its Why sheet)
   * under its number and its + (takeFrom), over what else it does (noteOf); his own card stays, under "Keep" (keeps
   * him that GW: no suggestion sells him) or "Yours +0.4" on your buy. The rest of the pitch is under a shade, nothing
   * drawn on it (owner, 2026-10-26). A bar at the pitch's foot (its head for a bench place): ‹ › the places in order,
   * All N (the Week sheet), ✕, what its numbers are. Its order is held while open. Closed by ✕, Escape, a tap outside
   * it (on another place's edges: that place), a take, a new week or a pitch mounted anew.
   */
  function openPlace(a) {
    const { S, ctx, drawPlace, gwNow, pitchHost } = V;
    if (S.drag?.pitch?.lifted || !S.decks?.some((d) => d.a === a)) return;
    closePlace(false);
    S.place = { a, order: null };
    globalThis.addEventListener('keydown', placeKey);
    drawPlace(true);
    // his other buys, asked beside the week's choices (askPlace), dealt after those shown, before the take-backs
    if (S.drawn) askPlace(ctx, S.drawn, gwNow(S.drawn), a);
    const layer = pitchHost.querySelector(':scope > .pm > .ah-place');
    (
      [...(layer?.querySelectorAll('.ah-pgo') ?? [])].find((x) => !x.disabled) ??
      layer?.querySelector('.ah-walk button:not(:disabled)')
    )?.focus({ preventScroll: true });
  }
  const placeKey = (e) => {
    const { pitchHost } = V;
    if (e.key === 'Escape' && (e.target === document.body || pitchHost.contains(e.target))) {
      e.stopPropagation();
      closePlace();
    }
  };
  /** The open place closed (`back`: fading out, focus back on his card). */
  function closePlace(back = true) {
    const { S, cardIn, pitchHost } = V;
    if (!S.place) return;
    const { a } = S.place;
    S.place = null;
    globalThis.removeEventListener('keydown', placeKey);
    const root = pitchHost.querySelector(':scope > .pm'),
      layer = root?.querySelector(':scope > .ah-place');
    for (const n of root?.querySelectorAll('.ah-stepout') ?? []) {
      n.classList.remove('ah-stepout');
      n.inert = false;
    }
    if (back) cardIn(root, a)?.focus({ preventScroll: true });
    if (!layer) return;
    if (!back || reduceMotion() || !layer.animate) {
      layer.remove();
      return;
    }
    layer.style.pointerEvents = 'none';
    layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' }).onfinish = () =>
      layer.remove();
  }
  return { openPlace, placeKey, closePlace };
}
