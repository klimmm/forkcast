// Card-level removal and Keep controls for the Ahead pitch.

import { h, toast } from '../../ui.js';
import { COPY } from '../calls.js';
import { keep, pinOf, removeRule } from './edits.js';
import { askPlace } from './plans.js';
import { crossGlyph, lockGlyph } from './screen-deck-tokens.js';

export function cardMarkControls(V, { openPlace, renderDecks }) {
  /** Each card's two marks (owner, 2026-11-02, FPL's transfers pitch; design_1102a: A's light marks, the × where the C / V
   *  was): × at his tile's top-left opens his place (openPlace: his choices; one no choice sells has his best sale and
   *  its other buys asked first, askPlace); the lock at its bottom-left his Keep in GW g, shut where one holds him then
   *  (a tap on a shut lock takes a Keep of this week alone off, a wider one's sheet opens: ruleSheet). The C / V sits on
   *  his name plate (m-ahead.css), so a captain moved on a GW switch moves no mark. A kept player has no × (no transfer
   *  sells him). Never on a week you can't change (renderDecks). */
  /** Player a's lock in GW g, on his card or the best token's seller: his Keep of this week alone, taken off again; a
   *  wider one's sheet opens (ruleSheet). */
  function lockTap(P, g, a) {
    const { ctx, ruleSheet } = V;
    const pin = pinOf(P, 'keep', a, g);
    if (!pin) keep(ctx, a, { gw: g, scope: 'gw' });
    else if (pin.must?.length === 1 && pin.must[0][1] === g && pin.must[0][2] === g) removeRule(ctx, pin.id);
    else ruleSheet(pin);
  }
  function cardMarks(P, g) {
    const { S, boxOf, cardBoxes, ctx, decks, pitchHost } = V;
    const root = pitchHost.querySelector(':scope > .pm');
    if (!P.editable || !root) return;
    const nm = P.L.name,
      b = root.getBoundingClientRect();
    // (the mark's size: m-ahead.css .ah-cm, 12 px; its target's reach past each side, --hit)
    const M = 12,
      HIT = 16;
    for (const c of cardBoxes(root)) {
      const a = c.id,
        pin = pinOf(P, 'keep', a, g);
      const badge = c.n.querySelector('.pm-keep');
      const kept = badge ? Number(badge.dataset.player) : pin ? a : null;
      const tile = c.n.querySelector('.pm-kit'),
        t = tile ? boxOf(tile, b) : c;
      // (a tile too short for both, at large text: the lock right of the ×, their 24 px targets apart)
      const tall = t.h >= 2 * M + 8;
      // (each a 44 px target, m-ahead.css .ah-cm::before, split halfway where the two marks' would meet: review 7 B13;
      // the lock's ends at the tile's foot: under it the name plate's C / V tag, the armband's drag handle)
      const half = `${Math.max(0, Math.min(HIT, ((tall ? t.h - 6 : 3 * M) - 2 * M) / 2))}px`;
      const xAt = { left: `${t.x + 3}px`, top: `${t.y + 3}px`, [tall ? '--hb' : '--hr']: half };
      const lAt = tall
        ? { left: `${t.x + 3}px`, top: `${t.y + t.h - 3 - M}px`, '--ht': half, '--hb': '3px' }
        : { left: `${t.x + 3 + 2 * M}px`, top: `${t.y + 3}px`, '--hl': half };
      if (!pin)
        decks.append(
          h(
            'button.ah-cm.out',
            {
              type: 'button',
              'aria-haspopup': 'dialog',
              'aria-label': COPY.cardOutSaid(nm(a), g),
              dataset: { row: `out:${a}` },
              style: xAt,
              onClick: () => {
                if (S.decks?.some((d) => d.a === a)) {
                  openPlace(a);
                  return;
                }
                S.placeWant = { a, g };
                if (!askPlace(ctx, P, g, a)) renderDecks();
              },
            },
            crossGlyph(),
          ),
        );
      // (the lock only on a player you locked, its tap unlocking him: owner, 2026-11-02, "remove locks for player plates
      // unless players are locked"; a lock is set from the band's ✕ on the seller or his card's sheet)
      if (kept != null) {
        const mark = badge ? boxOf(badge, b) : null;
        decks.append(
          h(
            'button.ah-cm.lock',
            {
              type: 'button',
              class: { on: true, 'ah-unkeep': !!mark },
              'aria-pressed': 'true',
              'aria-label': COPY.cardLockSaid(nm(kept), g, true),
              dataset: { row: `lock:${kept}` },
              style: mark
                ? { left: `${mark.x}px`, top: `${mark.y}px`, width: `${mark.w}px`, height: `${mark.h}px` }
                : lAt,
              onClick: () => lockTap(P, g, kept),
            },
            mark ? null : lockGlyph(true),
          ),
        );
      }
    }
  }
  function followRequestedPlace(P, g, M) {
    const { S, drawPlace } = V;
    // a × tapped on a card no choice sold: his place once his asked buys are listed (askPlace), or why none comes
    const want = S.placeWant?.g === g ? S.placeWant : null;
    if (!want) S.placeWant = null;
    if (S.place) drawPlace(false);
    else if (want && M.decks.some((d) => d.a === want.a)) {
      S.placeWant = null;
      openPlace(want.a);
    } else if (want && M.settled) {
      S.placeWant = null;
      toast(COPY.cardNoBuy(P.L.name(want.a), g), 'info');
    }
  }
  return { lockTap, cardMarks, followRequestedPlace };
}
