// Fit and position the Ahead corner tokens and ticket band.

import { h, svg, fill, plural } from '../../ui.js';
import { COPY } from '../calls.js';
import { pinOf, veto } from './edits.js';
import { NAME_LEAST, ST_TRIMS, boxesMeet, fitNum } from './pitch-layout.js';

/** The band's least height, two lines of ticket and its gap, a move of one line too, so the pitch never moves between
 *  weeks (m-ahead.css .ah-pitch.band --ah-band; owner, 2026-11-04, design_1104a B). */
const BAND_LEAST = 60;

/** The lock's glyph, shut or open (cardMarks). */
export const lockGlyph = (shut) =>
  svg(
    'svg',
    { viewBox: '0 0 12 14', 'aria-hidden': 'true' },
    svg('path', {
      d: shut ? 'M3.5 6V4.2a2.5 2.5 0 0 1 5 0V6' : 'M3.5 6V4.2a2.5 2.5 0 0 1 4.9-.7',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.6,
    }),
    svg('rect', { x: 1.5, y: 6, width: 9, height: 7, rx: 1.5, fill: 'currentColor' }),
  );

// (the ×, drawn as two 1.6 px strokes, the lock's weight, not a 13 px bold type ×)
export const crossGlyph = () =>
  svg(
    'svg',
    { viewBox: '0 0 10 10', 'aria-hidden': 'true' },
    svg('path', {
      d: 'M2 2l6 6M8 2l-6 6',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.8,
      'stroke-linecap': 'round',
    }),
  );

export function layoutDeckTokens(V, { P, g, root, b, boxes, tk, lockTap }) {
  const { boxOf, ctx, decks, fitPitch, pitchHost, tapIn } = V;
  const meetsCard = (el, down = 0, side = 0) => {
    const q = boxOf(el, b);
    return boxes.some((c) => boxesMeet(c, { ...q, w: q.w + side }, down));
  };
  // each whole in its room beside the goal, a name never broken mid-word (owner, 2026-10-22): its "xP", then a
  // smaller number give its words room, as a plate's number (fitNum); then it is as much wider as they still want,
  // measured as drawn (scaleHeads), while it and its side target (6 px: m-ahead.css .ah-tok::before) clear the cards;
  // else it is the Week sheet's. Its name too (shortened like the plates', never a chip's: owner, 2026-10-25): the
  // words' line (.ah-tbody's first span) whole, a status's words and body too
  const wordsOf = (t) => [
    ...t.querySelectorAll('.ah-tw, .ah-tbody > span:first-child, :scope > .ah-tl, .ah-tbody, .ah-tn'),
  ];
  // (a status's number wraps under its words where it lacks room: "2 transfers −4 −3.3 xP" over "Set in FPL: 2
  // changes" is two lines, not three, where a trim gives it room; owner, 2026-10-28)
  const wrapOf = (t) => {
    const words = t.querySelector(':scope > .ah-tl'),
      num = t.querySelector(':scope > .ah-tnum');
    return words && num && num.offsetTop >= words.offsetTop + words.offsetHeight - 1
      ? num.offsetWidth + (parseFloat(getComputedStyle(t).columnGap) || 0)
      : 0;
  };
  const overOf =
    (t, tw = wordsOf(t)) =>
    () =>
      tw.some((x) => x.scrollWidth > x.clientWidth + 0.5) || wrapOf(t) > 0;
  // (a status's own spacing first, m-ahead.css .ah-tok.st.snug: no word or number changes)
  const trimsOf = (t) => (t.matches('.st') ? ST_TRIMS : undefined);
  const fits = (t) => {
    const tw = wordsOf(t);
    if (fitNum(t, overOf(t, tw), trimsOf(t))) return true;
    t.style.maxWidth = `${t.offsetWidth + Math.ceil(Math.max(wrapOf(t), ...tw.map((x) => x.scrollWidth - x.clientWidth)))}px`;
    if (fitNum(t, overOf(t, tw), trimsOf(t)) && !meetsCard(t, 9, 6)) return true;
    // the best move's token (.mv): its name shortened as the plates' are (m-ahead.css .ah-tok.mv.cut), never its
    // number, in the room it has (its CSS max-width), each name NAME_LEAST at least, before anything else in the
    // stack gives way (owner, 2026-10-26); else it gives way as the others
    if (!t.matches('.mv')) return false;
    t.style.removeProperty('max-width');
    const least = NAME_LEAST * parseFloat(getComputedStyle(t).fontSize),
      ns = [...t.querySelectorAll('.ah-tn')];
    // (its take's word first, its name shortened for it; where that leaves the name under NAME_LEAST, the word off
    // and the name whole again)
    const fitsWith = (steps) => {
      t.classList.remove('gol', 'nogo');
      return (
        fitNum(
          t,
          tw.filter((x) => !x.matches('.ah-tn')),
          steps,
        ) &&
        ns.every((x) => x.scrollWidth <= x.clientWidth + 0.5 || x.clientWidth >= least) &&
        !meetsCard(t, 9, 6)
      );
    };
    // (one move "Mbeumo → Rice" only whole, on one line with its number and word, nothing shortened; else his buy
    // alone, "Rice", as before: review 7, 2026-11-02, the move's sale where it has room)
    const one = t.dataset.buy && ns.length === 1 ? ns[0] : null;
    if (one) {
      if (fitsWith(['noxp', 'nomark', 'tight'])) return true;
      if (!t.matches('.tix')) one.textContent = t.dataset.buy;
    }
    // (its verb is kept at 320 too, the screen's one primary act: where the name would go under NAME_LEAST beside it,
    // "Swap" takes a line of its own under the name and number (.gol), off only where even that leaves no room)
    // (a plan's, two names or more, always one line: its word goes before a second line; where even names cut to
    // NAME_LEAST have no room, "2 transfers" replaces them; owner, 2026-10-30)
    if (
      fitsWith(['noxp', 'nomark', 'tight', 'cut']) ||
      (ns.length < 2 && fitsWith(['noxp', 'nomark', 'tight', 'gol', 'cut'])) ||
      fitsWith(['noxp', 'nomark', 'tight', 'nogo', 'cut'])
    )
      return true;
    if (ns.length < 2) return false;
    const tl = t.querySelector(':scope > .ah-tl'),
      was = [...tl.childNodes];
    fill(tl, h('span.ah-tn', null, plural(ns.length, 'transfer')));
    ns.splice(0, ns.length, ...tl.querySelectorAll('.ah-tn'));
    if (fitsWith(['noxp', 'nomark', 'tight', 'cut']) || fitsWith(['noxp', 'nomark', 'tight', 'nogo', 'cut']))
      return true;
    fill(tl, ...was);
    return false;
  };
  // the week's own choices stacked beside the goal, each under the one before, only while they and their targets (9
  // px under each: m-ahead.css .ah-tok) clear the cards (a short pitch, three of them: the rest are the Week
  // sheet's); the status never gives way (statusTok): the best move's token shortens first (fits), then the tokens
  // under the status, then the best's over it; the status then leads the stack, kept whether or not it clears the
  // cards
  const st = tk.find((t) => t.matches('.st'));
  // (the best move's token, or "Rolling is best", in the band over the pitch, the whole width: m-ahead.css .band;
  // owner, 2026-11-02, "Full-width strip" picked: the move whole on one line, each name its ✕, never given way)
  const inBand = (t) => t.matches('.mv, .st.best');
  const stack = () => {
    let top = 6;
    for (const t of tk)
      if (t.isConnected && !inBand(t)) {
        t.style.top = `${top}px`;
        top += t.offsetHeight + 8;
      }
  };
  // (an empty band its own height again)
  if (!tk.some(inBand) && pitchHost.style.getPropertyValue('--ah-band')) {
    pitchHost.style.removeProperty('--ah-band');
    fitPitch();
    return false;
  }
  let top = 6;
  for (const t of tk) {
    // (its height the band's, two lines for a plan's moves: the pitch fitted under it again where that changed; its
    // names shortened by its CSS alone, the sellers' first, the corner's trims never: the whole width is its room)
    if (inBand(t)) {
      // (a name cut: "Close call" off first (the outlined Swap still says it), then its scope, the words saying what the
      // number covers, never a name: design_1103b, reordered by design_1104a's larger "Close call".
      // His name read off a Range: scrollWidth never sees the first 28 px, .x's ✕ padding)
      const nameCut = (x) => {
        const r = document.createRange();
        r.selectNode(x.firstChild);
        return r.getBoundingClientRect().width > x.clientWidth - parseFloat(getComputedStyle(x).paddingRight) + 0.5;
      };
      const cut = () => [...t.querySelectorAll('.ah-tn > .x')].some(nameCut);
      for (const sel of ['.ah-tclose', '.ah-tgw']) {
        const x = t.querySelector(sel);
        if (x && cut()) x.hidden = true;
      }
      const bh = `${Math.max(t.offsetHeight + 8, BAND_LEAST)}px`;
      // (drawn again on the pitch as fitted: every box here was measured on the pitch before)
      if (pitchHost.style.getPropertyValue('--ah-band') !== bh) {
        pitchHost.style.setProperty('--ah-band', bh);
        fitPitch();
        return false;
      }
      continue;
    }
    t.style.top = `${top}px`;
    // (a status that can't fit wider stays in its own room, trimmed as there, words wrapping, never over the keeper's
    // card; trims kept only where they fit, so its "xP" never goes for nothing: oneLook)
    if (fits(t)) top += t.offsetHeight + 8;
    else if (t === st) {
      t.style.removeProperty('max-width');
      if (!fitNum(t, overOf(t), ST_TRIMS)) t.classList.remove(...ST_TRIMS);
      top += t.offsetHeight + 8;
    } else t.remove();
  }
  for (;;) {
    const tkIn = tk.filter((t) => t.isConnected),
      cut = tkIn.findIndex((t) => meetsCard(t, 9));
    if (cut < 0) break;
    const gone = tkIn.slice(cut).filter((t) => t !== st && !inBand(t));
    if (gone.length) for (const t of gone) t.remove();
    else if (tkIn[0] !== st) tkIn[0].remove();
    // (then the status's lineup notice under it goes, to the Week sheet's row: at a large text size it would cover
    // the defenders' cards)
    else if (st.querySelector(':scope > .ah-tw:not([hidden])')) st.querySelector(':scope > .ah-tw').hidden = true;
    else break;
    stack();
  }
  // the best move's token's ✕ on its right (no row, no width of its own; owner, 2026-11-02: "must have fast button
  // 'not hill'"): its buy refused in this week alone (veto, scope 'gw'), the refusal solved ahead (refusalRoads) so the
  // next best is there at once. On a ticket, a mark after each name (owner, 2026-11-02, "Full-width strip" picked):
  // the buy's ✕ refuses him, the seller's lock keeps him, his card lock's act and glyph (lockTap: the next best at
  // once, refusalRoads' Keep; owner, 2026-11-03, design_1103b "One meaning for ×")
  const bestTok = tk.find((t) => t.isConnected && t.matches('.mv') && t.dataset.notIn);
  // (the band's sellers' cards in its ink, so the move reads on the pitch where he stands; owner, 2026-11-02,
  // "highlight in same black style or similiar player it suggesting to sell")
  const sold = new Set(bestTok ? [...bestTok.querySelectorAll('.ah-tn > .o')].map((x) => Number(x.dataset.id)) : []);
  for (const c of root.querySelectorAll('.pm-card[data-id]'))
    c.classList.toggle('ah-sold', sold.has(Number(c.dataset.id)));
  if (bestTok) {
    const q = boxOf(bestTok, b),
      m = { gw: g, out: Number(bestTok.dataset.notOut), in: Number(bestTok.dataset.notIn) },
      tix = bestTok.matches('.tix');
    // (each ✕ at the end of its name's room, .x, every name of a plan's too, each solved ahead (refusalRoads `also`):
    // a buy's refuses him, a seller's keeps him; owner, 2026-11-02, "why only 1 out of four players have cross sign")
    const after = (el) => {
      const r = boxOf(el, b);
      return { left: `${r.x + r.w - 25}px`, top: `${r.y + r.h / 2 - 12}px` };
    };
    // (each name a door to his card, as his card on the pitch is (tapIn), from just before his letters to his mark, so
    // "Rice" is no 27 px target: the ticket's height for one move, his row's for a plan's; the rest of the ticket his
    // place, as before: owner, 2026-11-04, "make players clickable in tickets so they can be opened")
    const door = (el) => {
      const r = boxOf(el, b),
        y = bestTok.matches('.multi') ? r : q;
      return { left: `${r.x - 6}px`, top: `${y.y}px`, width: `${r.w - 22}px`, height: `${y.h}px` };
    };
    const xs = tix ? [...bestTok.querySelectorAll('.ah-tn > .x')] : [];
    if (!xs.length)
      decks.append(
        h(
          'button.ah-cm.out.tno',
          {
            type: 'button',
            'aria-label': COPY.notBuySaid(P.L.name(m.in), g),
            dataset: { row: `tok:not:${g}` },
            class: { in: true },
            style: { left: `${q.x + q.w - 28}px`, top: `${q.y + q.h / 2 - 12}px` },
            onClick: () => veto(ctx, m, { scope: 'gw' }),
          },
          crossGlyph(),
        ),
      );
    for (const x of xs) {
      const id = Number(x.dataset.id),
        nm = P.L.name(id);
      decks.append(
        h('button.ah-tcard', {
          type: 'button',
          'aria-haspopup': 'dialog',
          'aria-label': COPY.cardOf(nm),
          dataset: { row: `tok:card:${g}:${id}` },
          style: door(x),
          onClick: () => tapIn(g, id),
        }),
      );
      if (x.matches('.i')) {
        const mi = { gw: g, out: Number(x.dataset.out), in: id };
        decks.append(
          h(
            'button.ah-cm.out.tno.in.tx',
            {
              type: 'button',
              'aria-label': COPY.notBuySaid(nm, g),
              dataset: { row: `tok:not:${g}:${id}` },
              style: after(x),
              onClick: () => veto(ctx, mi, { scope: 'gw' }),
            },
            crossGlyph(),
          ),
        );
      } else {
        const pk = pinOf(P, 'keep', id, g);
        decks.append(
          h(
            'button.ah-cm.tlk.tx',
            {
              type: 'button',
              class: { on: !!pk },
              'aria-pressed': String(!!pk),
              'aria-label': pk ? COPY.cardLockSaid(nm, g, true) : COPY.placeKeepSaid(nm, g),
              dataset: { row: `tok:keep:${g}:${id}` },
              style: after(x),
              onClick: () => lockTap(P, g, id),
            },
            lockGlyph(!!pk),
          ),
        );
      }
    }
  }
  // (the best move's token gave way for room, its plate stays on the pitch: flag for the QA)
  decks.toggleAttribute(
    'data-mv-out',
    tk.some((t) => t.matches('.mv') && !t.isConnected),
  );
  // (and the plan keys of choices whose tokens gave way, for the QA: e.g. the Roll that takes your Free Hit off at
  // 320 × 568 is the Week sheet's row then)
  const gone = tk
    .filter((t) => !t.isConnected && t.dataset.plan)
    .map((t) => t.dataset.plan)
    .join(' ');
  if (gone) decks.dataset.tokOut = gone;
  else delete decks.dataset.tokOut;
  return true;
}
