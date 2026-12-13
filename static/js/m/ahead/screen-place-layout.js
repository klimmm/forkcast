// Render and fit the player place's plan line, cards, and deal animation.

import { h, reduceMotion } from '../../ui.js';
import { COPY } from '../calls.js';
import { FLY_EASE } from './core.js';
import { lineMoves } from './plans.js';
import { HEAD_LEAST, HEAD_NUM, HEAD_TRIMS, fitNum, headScale, oneLook } from './pitch-layout.js';

/** A place's line (planLine) on one line: its "xP" off, then its words' type a step smaller (--pl-k) to LINE_LEAST of
 *  it; still over (two long names at 320 wide), its take gives way (.nogo: the words, "›", open its Why sheet, whose
 *  one button takes it, as the pitch's sentence does) and the type is tried again; a sentence still wider (three
 *  moves at 320) wraps between its moves, never a name cut. */
const LINE_LEAST = 0.8;

/** A place's one line (placeSplit): the plan he is part of as one sentence, its moves in its road's order with its
 *  one number, "Cunha → Palmer, Neto → Tavernier +3.8", a take-back's words after them (lineMoves), on the place's
 *  bar under its title, never on a card. Its words open its Why sheet (openPlanWhy); its take, "Swap both", takes the
 *  plan whole (takeFrom: toast with Undo). Ink where it is the week's best. */
export function renderPlanLine(V, P, g, d, e) {
  const { S, frozenAt, numParts, openPlanWhy, plNumSaid, planKey, planSaid, takeFrom } = V;
  const pl = e.pl,
    nm = P.L.name,
    ready = pl.state === 'ready',
    s = planSaid(P, g, pl),
    ms = lineMoves(P, e);
  const swaps = e.adds.map((m) => [nm(m.out), nm(m.in)]);
  const why = () => openPlanWhy(P, g, pl);
  return h(
    'div.ah-pline',
    { class: { best: S.M?.lit?.move === pl }, dataset: { plan: planKey(g, pl) } },
    h(
      'button.ah-plw',
      {
        type: 'button',
        'aria-haspopup': 'dialog',
        disabled: !ready,
        dataset: { key: `line:${planKey(g, pl)}` },
        'aria-label': `${s.label}; shows why`,
        onClick: why,
      },
      // (each move unbroken, the line wrapping only between them)
      ms.map((x, i) => [h('span.ah-tmv', null, x, i < ms.length - 1 ? ',' : null), ' ']),
      ms.back ? [h('span.ah-tmv', null, ms.back), ' '] : null,
      h(
        'span.ah-tmv.m-num',
        { class: { wait: !ready } },
        ready ? numParts(g, pl) : pl.state === 'failed' ? COPY.placeCantPlan : COPY.waitShort,
      ),
      // (its take gives way for room, fitLine: the words then open the sheet that takes it)
      h('span.ah-plm', { 'aria-hidden': 'true' }, ' ›'),
    ),
    h(
      'button.ah-plgo.m-swap',
      {
        type: 'button',
        class: { best: S.M?.lit?.move === pl },
        disabled: !ready || frozenAt(P, g),
        dataset: { add: `plan:${planKey(g, pl)}` },
        'aria-label': swaps.length
          ? COPY.swapSaid(swaps, ready ? plNumSaid(P, pl) : null)
          : `${COPY.planTake(s.head)}${ready ? `, ${plNumSaid(P, pl)}` : ''}`,
        onClick: (ev) => takeFrom(ev, P, g, pl, ev.currentTarget, d.a, e.inId),
      },
      swaps.length ? COPY.swapGo(swaps.length) : COPY.planRoll(null),
    ),
  );
}
export function fitLine(line) {
  const w = line?.querySelector('.ah-plw');
  if (!w) return;
  const over = () => w.scrollWidth > w.clientWidth + 0.5;
  const smaller = () => {
    for (let k = 1; over() && k > LINE_LEAST; ) {
      k = Math.max(LINE_LEAST, k - 0.03);
      line.style.setProperty('--pl-k', k.toFixed(3));
    }
  };
  if (!over()) return;
  line.classList.add('noxp');
  smaller();
  if (!over()) return;
  line.classList.add('nogo');
  line.style.removeProperty('--pl-k');
  smaller();
  if (over()) line.classList.add('wrap');
}
/** Headers `heads` of a place, each still over its card after fitNum (its number or take's word cut), at one scale of
 *  their type (headScale: --ph-k), the least they need, never one under HEAD_LEAST in its smallest type (its number
 *  at .tight's .85em, the take's word at its .56 of the tab); one still over there is left at its least. */
export function scaleHeads(heads) {
  const px = (e, k) => parseFloat(getComputedStyle(e)[k]) || 0;
  // (the smallest type drawn in it, at --ph-k 1: every part scales with it)
  const type = (x) =>
    Math.min(px(x, 'fontSize'), ...[...x.querySelectorAll('.ah-pv, .ah-pgo')].map((e) => px(e, 'fontSize')));
  const over = () =>
    heads.some((x) => [x, x.querySelector(HEAD_NUM)].some((e) => !!e && e.scrollWidth > e.clientWidth + 0.5));
  for (const x of heads) x.style.removeProperty('--ph-k');
  if (!heads.length || !over()) return;
  // each header's type (its children's widths less padding) against its room (its width less padding and gaps)
  const k = Math.min(
    ...heads.map((x) => {
      const kids = [...x.children],
        pad = (e) => px(e, 'paddingLeft') + px(e, 'paddingRight');
      // (a "planning…" needs none: it gives way, HEAD_NUM)
      const need = kids.length
        ? kids.reduce((a, e) => a + (e.matches('.ah-pv.wait') ? 0 : e.scrollWidth - pad(e)), 0)
        : x.scrollWidth - pad(x);
      const room =
        x.clientWidth -
        pad(x) -
        px(x, 'columnGap') * Math.max(0, kids.length - 1) -
        kids.reduce((a, e) => a + pad(e), 0);
      return headScale(need, room, type(x));
    }),
  );
  // (for its marks' margins and the rounding: a step smaller while one is still over, down to its least)
  const least = Math.min(1, Math.max(...heads.map((x) => HEAD_LEAST / type(x))));
  for (let j = Math.max(k, least); ; j = Math.max(least, j - 0.04)) {
    for (const x of heads) x.style.setProperty('--ph-k', j.toFixed(3));
    if (!over() || j <= least) return;
  }
}
/** A place's blocks (drawPlace) each in its card's column, its note and line flush under its header over his shirt
 *  (his card's tile, its height `room`: from his card's top to his name plate), never over his name or fixture nor
 *  outside the column. Measured as drawn, one look per place: taller than his tile, its block (header with it) goes
 *  up into the free turf over its row (to the plates of the row over it, 2 px clear), then the dealt cards, all of
 *  them (one row), down into the turf under it (to the plates of the row under it, 2 px clear); still over, or a word
 *  wider than its card (a name never breaks: owner, 2026-10-22), the notes' type a step smaller (--pn-k, to
 *  HEAD_LEAST as its headers': one floor per place), then the blocks up past the turf (data-rise "over", for QA); a
 *  word still wider, the note that wide, centred on it. Each line's target then up to 44 px where its band allows
 *  (design.md §6), never over its note's words or his flag nor onto his name plate. → the dealt cards' drop, px */
export function fitBlocks(root, boxes, c, dealt) {
  const blocks = dealt.filter(([, , note]) => note);
  if (!blocks.length) return 0;
  const W = root.clientWidth,
    tab = blocks[0][1].offsetHeight;
  const room = (card) =>
    (card.querySelector('.pm-plate')?.getBoundingClientRect().top ?? 0) - card.getBoundingClientRect().top;
  const rooms = blocks.map(([card]) => Math.max(0, room(card)));
  // (its words and line; his flag is his tile's: drawPlace)
  const words = (note) => [note, ...note.querySelectorAll(':scope > :not(.pm-flag)')];
  const wide = (note) => words(note).some((e) => e.scrollWidth > e.clientWidth + 0.5);
  const need = () => Math.max(...blocks.map(([, , note], i) => note.scrollHeight - rooms[i]));
  for (const [, , note] of blocks) note.style.removeProperty('--pn-k');
  for (const [i, [, , note]] of blocks.entries()) note.style.minHeight = `${rooms[i]}px`;
  // (turf over his row to the row over it's plates; under it, over the row under it's shirts to its plates, never
  // covering the shaded row's names and points: the keeper's to the pitch's top, the bench's to its foot)
  const top = root.getBoundingClientRect().top,
    plateY = (q) => (q.n.querySelector('.pm-plate')?.getBoundingClientRect().top ?? top + q.y) - top;
  const above = boxes.filter((q) => q.y + q.h <= c.y - 1).reduce((m, q) => Math.max(m, q.y + q.h), 0);
  // (a field place's bar at the pitch's foot, over the bench)
  const rb = (e) => e.getBoundingClientRect().top - top;
  const below = [
    ...boxes.filter((q) => q.y >= c.y + c.h + 1).map(plateY),
    ...(c.bench ? [] : [...root.querySelectorAll('.ah-place .ah-walk')]).map(rb).filter((y) => y >= c.y + c.h + 1),
  ].reduce((m, y) => Math.min(m, y), root.clientHeight);
  const up = Math.max(0, c.y - tab - above - 2),
    down = Math.max(0, below - c.y - c.h - 2);
  const least = Math.min(1, HEAD_LEAST / parseFloat(getComputedStyle(blocks[0][2]).fontSize));
  for (let k = 1; (need() > up + down + 0.5 || blocks.some(([, , note]) => wide(note))) && k > least; ) {
    k = Math.max(least, k - 0.04);
    for (const [, , note] of blocks) note.style.setProperty('--pn-k', k.toFixed(3));
  }
  // (each block as tall as its own words: the least it covers; the cards one row, dropped as the tallest needs)
  const ns = blocks.map(([, , note], i) => Math.max(0, Math.ceil(note.scrollHeight - rooms[i])));
  const n = Math.max(...ns),
    drop = Math.min(down, Math.max(0, n - up));
  if (drop) {
    for (const [card, head] of dealt) {
      card.style.top = `${c.y + drop}px`;
      head.style.top = `${c.y + drop - tab}px`;
    }
  }
  for (const [i, [, head, note]] of blocks.entries()) {
    note.style.top = `${c.y + drop - ns[i]}px`;
    note.style.minHeight = `${rooms[i] + ns[i]}px`;
    head.style.top = `${c.y + drop - ns[i] - tab}px`;
  }
  if (n > up + down + 0.5) root.querySelector(':scope > .ah-place').dataset.rise = 'over';
  for (const [, , note, x] of blocks) {
    if (!wide(note)) continue;
    const w = Math.min(W - 6, Math.max(...words(note).map((e) => e.scrollWidth)) + 2);
    note.style.width = `${w}px`;
    note.style.left = `${Math.min(W - 3 - w, Math.max(3, x + (c.w - w) / 2))}px`;
  }
  // (its line's target, m-ahead.css .ah-por::before: the free band over it up to its note's words or his flag, under
  // it down to his name plate's top; 44 px where they allow)
  for (const [, , note] of blocks) {
    const line = note.querySelector(':scope > .ah-por');
    if (!line) continue;
    const r = line.getBoundingClientRect(),
      nb = note.getBoundingClientRect();
    const roof = Math.max(
      nb.top,
      ...[...note.children].filter((e) => e !== line).map((e) => e.getBoundingClientRect().bottom),
    );
    const want = Math.max(0, 44 - r.height),
      under = Math.max(0, Math.min(nb.bottom - r.bottom, want / 2)),
      over = Math.max(0, Math.min(r.top - roof, want - under));
    line.style.setProperty('--por-t', `${over}px`);
    line.style.setProperty('--por-b', `${Math.max(0, Math.min(nb.bottom - r.bottom, want - over))}px`);
  }
  return drop;
}

export function fitPlace({ pitch, root, boxes, c, dealt, layer, nowHead, tile, both }) {
  // the dealt cards' fixtures fitted as the pitch's are (a two-line one shortens his tile; fitBlocks measures it);
  // each header's number never cut, as a tab's (fitNum)
  pitch.fitFixtures(layer);
  // (one look per place: "xP" off every header together, then a smaller number for all, then their spacing;
  // design_marks/design.md §3)
  for (const head of [nowHead, ...dealt.map(([, x]) => x)]) fitNum(head, head.querySelector(HEAD_NUM), HEAD_TRIMS);
  oneLook(
    dealt.map(([, x]) => x),
    ['noxp', 'tight', 'snug'],
  );
  // then, still over, the header's whole type smaller (headScale), the dealt ones by one scale
  scaleHeads([nowHead]);
  scaleHeads(dealt.map(([, x]) => x));
  // its one line on one line, its "xP" off first, then a smaller type
  fitLine(layer.querySelector('.ah-pline'));
  // (dropped into the turf under his row: its tile with them)
  const drop = fitBlocks(root, boxes, c, dealt);
  if (drop && tile) tile.style.top = both ? `calc(${c.y + drop}px - var(--pm-tab))` : `${c.y + drop}px`;
}

export function animatePlace(shade, dealt, c) {
  // the deal: his choices come out from behind him into his row; Reduce Motion: they fade in
  shade.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150 });
  dealt.forEach(([card, head, note, x], k) => {
    const kf = reduceMotion()
      ? [{ opacity: 0 }, { opacity: 1 }]
      : [
          { transform: `translateX(${c.x - x}px) scale(.94)`, opacity: 0 },
          { transform: 'none', opacity: 1 },
        ];
    const o = {
      duration: reduceMotion() ? 150 : 180,
      delay: reduceMotion() ? 0 : k * 18,
      easing: FLY_EASE,
      fill: 'backwards',
    };
    for (const n2 of [card, head, note]) n2?.animate(kf, o);
  });
}
