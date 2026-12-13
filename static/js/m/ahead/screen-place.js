// screen.js mount: a place's cards and navigation

import { solverWeeks, weekOf } from './core.js';
import {
  PLACE_SLOTS,
  failedWords,
  noteOf,
  placeBuys,
  placeOrder,
  placePages,
  placeSplit,
  slotsBeside,
  takesBack,
} from './plans.js';
import { h } from '../../ui.js';
import { pinOfMove, removeMove } from './presolve.js';
import { COPY } from '../calls.js';
import { benchedBuys, keep } from './edits.js';
import { plPays } from './pieces.js';
import { whole } from './pitch-layout.js';
import { animatePlace, fitBlocks, fitLine, fitPlace, renderPlanLine, scaleHeads } from './screen-place-layout.js';

export function placePart(V) {
  const planLine = (P, g, d, e) => renderPlanLine(V, P, g, d, e);

  /** The open place drawn (openPlace), its choices dealt out from behind him (`deal`: 180 ms, 18 ms apart; Reduce
   *  Motion: a fade) or redrawn in place (a solve landed, a resize). */
  function drawPlace(deal) {
    const {
      S,
      cardBoxes,
      closePlace,
      ctx,
      entryKey,
      frozenAt,
      gwNow,
      numParts,
      openPlanWhy,
      pitchHost,
      plNumSaid,
      planKey,
      planSaid,
      plansVs,
      plateOf,
      spend,
      takeFrom,
    } = V;
    const root = pitchHost.querySelector(':scope > .pm');
    const P = S.drawn,
      w = P && weekOf(P, gwNow(P)),
      d = w && S.decks?.find((x) => x.a === S.place?.a);
    // the control focused in it (keyboard, VoiceOver) is refocused after a redraw
    const was = document.activeElement?.closest?.('.ah-place') ? document.activeElement : null;
    const focusKeyOf = (n) =>
      n &&
      (n.dataset.key
        ? `[data-key="${CSS.escape(n.dataset.key)}"]`
        : n.dataset.add
          ? `[data-add="${CSS.escape(n.dataset.add)}"]`
          : n.getAttribute('aria-label')
            ? `[aria-label="${CSS.escape(n.getAttribute('aria-label'))}"]`
            : null);
    const again = focusKeyOf(was);
    root?.querySelector(':scope > .ah-place')?.remove();
    for (const n of root?.querySelectorAll('.ah-stepout') ?? []) {
      n.classList.remove('ah-stepout');
      n.inert = false;
    }
    const boxes = root && d ? cardBoxes(root) : [],
      c = boxes.find((x) => x.id === d?.a);
    if (!c) {
      closePlace(false);
      return;
    }
    const g = w.gw,
      nm = P.L.name,
      W = root.clientWidth,
      data = ctx.data;
    const px = (x, y) => ({ left: `${x}px`, top: `${y}px`, width: `${c.w}px` });
    // its order is held while open: a solve landing fills a number in place, nothing moves under a finger (one listed
    // after it opened, his other buys from askPlace, goes in placeOrder's order after those held, the take-backs still
    // last)
    S.place.order ??= placeOrder(d.entries).map((e) => entryKey(g, e));
    const rank = new Map(
      [...S.place.order, ...placeOrder(d.entries).map((e) => entryKey(g, e))]
        .map(/** @returns {[string, number]} */ (k, i) => [k, i])
        .reverse(),
    );
    const at = (e) => [takesBack(e) ? 1 : 0, rank.get(entryKey(g, e))];
    const entries = d.entries.slice().sort((x, y) => {
      const [p, i] = at(x),
        [q, j] = at(y);
      return p - q || i - j;
    });
    const row = c.n.closest('.pm-row, .pm-bench');
    const mates = boxes.filter((q) => q !== c && q.n.closest('.pm-row, .pm-bench') === row);
    const xs = [c, ...mates].map((q) => q.x).sort((p, q) => p - q);
    const step =
      c.bench && xs.length > 1
        ? Math.min(...xs.slice(1).map((x, i) => x - xs[i]))
        : c.w + Math.max(4, (W - 5 * c.w) / 6);
    const room = slotsBeside(c.x, step, PLACE_SLOTS, W, c.w);
    // his own single moves are the cards, at most one line for a plan he is part of (placeSplit): no "or …" line under
    // a card, no "also …" note (owner, 2026-10-26)
    const { singles, line: pline } = placeSplit(entries, d.a);
    // its last slot a tile (placePages): "Other…", Bring in… on this week at his position, any player the cards don't
    // offer (owner, 2026-10-27), under "⋯ N more" where his choices take more than a page (its next page dealt)
    const other = P.editable && !frozenAt(P, g);
    const pages = placePages(singles, room.length, other),
      pg = (S.place.page ?? 0) % pages.length;
    const over = pages.length > 1;
    const shown = pages[pg];
    const tileAt = over ? room.at(-1) : other ? (room[shown.length] ?? null) : null;
    // his row steps aside only where a dealt card (or the tile) takes a row-mate's slot; the rest stay, under the shade
    // (owner, 2026-10-21)
    const used = room.slice(0, shown.length + (tileAt != null ? 1 : 0));
    const out = mates.filter((q) => used.some((x) => Math.abs(q.x - x) < q.w));
    for (const q of out) {
      q.n.classList.add('ah-stepout');
      q.n.inert = true;
    }
    const tab = (_x) => `calc(${c.y}px - var(--pm-tab))`;
    const P2 = plateOf().second;
    const shade = h('div.ah-pshade', { onClick: (e) => shadeTap(e, boxes) });
    // his own card, bright, under what he is now
    const own = c.n.cloneNode(true);
    own.removeAttribute('data-id');
    own.classList.remove('ah-landed');
    own.classList.add('ah-pown');
    Object.assign(own.style, px(c.x, c.y));
    // (his real card focused first: the sheet it opens gives focus back to it)
    own.addEventListener('click', (e) => {
      e.stopPropagation();
      c.n.focus({ preventScroll: true });
      closePlace(false);
      c.n.click();
    });
    // "Yours" over a transfer of yours, with no number: the choices beside it count against your plan, which yours is
    // (decision K; its own number vs rolling stays on the week line); "Now" over a player or a buy Forkcast made (a
    // week it re-picks: no rule of yours)
    const myMove = d.mine ? w.moves.find((m) => Number(m.in) === d.a) : null;
    const yours = !!myMove && !!pinOfMove(P, { ...myMove, gw: g });
    // a player the choices would sell (not a buy of yours): "Keep", his slot's no-transfer as the Roll is a buy's: a
    // GW-g Keep of him (keep), every choice selling him gone, at once with Undo (owner, 2026-10-21)
    const keeps = !d.mine && P.editable && !frozenAt(P, g);
    const nowHead = keeps
      ? h(
          'button.ah-phead.now.ah-pkeep.outl',
          {
            type: 'button',
            dataset: { key: 'keep' },
            'aria-label': COPY.placeKeepSaid(nm(d.a), g),
            style: { ...px(c.x, 0), top: tab() },
            onClick: () => {
              closePlace(false);
              keep(ctx, d.a, { gw: g, scope: 'gw' });
            },
          },
          COPY.placeKeep,
        )
      : h(
          'div.ah-phead.now',
          { 'aria-hidden': 'true', style: { ...px(c.x, 0), top: tab() } },
          // (your number blue with "xP": xpGain)
          // (in a span fitNum fits, as a dealt card's number)
          yours ? h('span.ah-pv.m-num', null, COPY.placeYours) : COPY.placeNow,
        );
    const dealt = [];
    shown.forEach((e, i) => {
      const x = room[i],
        pl = e.pl,
        s = pl ? planSaid(P, g, pl) : null;
      const ready = !pl || pl.state === 'ready';
      // a buy Forkcast made (no rule of yours): its × keeps the player it sold (removeMove), as the Week sheet's row says
      const fk = !!e.remove && !pinOfMove(P, e.remove);
      const said = e.remove
        ? fk
          ? COPY.keepIn(nm(e.remove.out), g)
          : COPY.placeRemoveSaid(nm(e.remove.out), nm(e.remove.in))
        : s.label;
      const card = ctx.pitch.pitchCard(e.inId, {
        players: data.byId,
        gw: g,
        horizon: data.xpGws,
        second: P2,
        first: g === P.A,
        onPlayer: () => (pl && ready ? openPlanWhy(P, g, pl) : ctx.openSheet('player', e.inId, { gw: g })),
      });
      card.removeAttribute('data-id');
      card.classList.add('ah-pcard');
      card.dataset.deal = i;
      card.dataset.key = entryKey(g, e);
      card.setAttribute('aria-label', `${said}${pl && ready ? '; shows why' : ''}. ${card.getAttribute('aria-label')}`);
      Object.assign(card.style, px(x, c.y));
      const num = e.remove
        ? fk
          ? COPY.placeKeep
          : COPY.placeRemove
        : pl.refRow
          ? COPY.planRoll(null)
          : !ready
            ? pl.state === 'failed'
              ? failedWords(P, pl).head
              : COPY.waitShort
            : null;
      // its take in words where the + was (owner, 2026-10-23; design_marks/design.md §3): "Swap" (a pair's card swaps
      // all its moves: its note names the others), a take-back its own word ("Remove", "Roll"), the number beside it;
      // handler and fly-in as before (takeFrom)
      // (the Roll of a week of yours, a choice counted against your plan: its word and number, decision K)
      const rollBack = !!pl && !pl.refRow && !pl.choice.moves.length && !Object.keys(pl.choice.chips).length;
      const word = e.remove || pl.refRow ? num : rollBack && ready ? COPY.planRoll(null) : null;
      const swaps = e.remove ? [] : [[nm(d.a), nm(e.inId)], ...e.pair.map((q) => [nm(q.out), nm(q.in)])];
      const go = h(
        'button.ah-pgo',
        {
          type: 'button',
          disabled: !ready || frozenAt(P, g),
          dataset: { add: pl ? `plan:${planKey(g, pl)}` : `rm:${e.remove.out}>${e.remove.in}` },
          'aria-label': e.remove
            ? said
            : pl.refRow
              ? COPY.planTake(s.head)
              : rollBack && ready
                ? `${COPY.planTake(s.head)}, ${plNumSaid(P, pl)}`
                : COPY.swapSaid(swaps, ready ? plNumSaid(P, pl) : null),
          onClick: (ev) =>
            takeFrom(ev, P, g, pl, card, d.a, e.inId, e.remove ? () => removeMove(ctx, e.remove) : undefined),
        },
        word ?? COPY.placeSwap,
      );
      // white where it beats rolling past the noise (plPays: every such choice of the place, not only the one its plate
      // names; design_marks/design.md §3), ink where it is the week's best (weekBest, as the pitch's plate), dark with
      // an outlined Swap where it doesn't: the zero line seen without moving his card (the best move's is ink beside a
      // chip's ink token too, as its plate: litOf `move`; owner, 2026-10-25)
      const top1 = !!pl && S.M?.lit?.move === pl,
        pays = !top1 && !!pl && ready && plPays(pl);
      // (its take is the one mark, .m-swap, its look the header's verdict)
      go.classList.add('m-swap', ...(top1 ? ['best'] : pays ? [] : ['quiet']));
      const head = h(
        'div.ah-phead',
        { class: { best: top1, pays, lo: !top1 && !pays }, dataset: { deal: i }, style: { ...px(x, 0), top: tab() } },
        word && !(rollBack && ready)
          ? null
          : h('span.ah-pv.m-num', { 'aria-hidden': 'true', class: { wait: !ready } }, num ?? numParts(g, pl)),
        go,
      );
      // (a card's one line is its header: a take-back alone says what it undoes under it, a single only its own state —
      // "removed by you", "as good in GW10", why it can't be checked — never another move)
      const text = takesBack(e)
        ? noteOf(P, w, e, d.a)
        : [pl?.removed ? COPY.removedByYou : null, pl?.state === 'failed' ? failedWords(P, pl).note : null]
            .filter(Boolean)
            .join(' · ') || null;
      // one block on top of its card, read down: its header, its note, its line, then his name and fixture (owner,
      // 2026-10-26): the note and the line in his card's own column, flush under its header over his shirt (his card's
      // tile), never in a gap a neighbour's header or card shares (fitBlocks); a failed check's in the warning colour,
      // never a pair's move that needs its other sale (checked: it can't alone)
      const note = text
        ? h(
            'div.ah-pnote',
            {
              class: { warn: pl?.state === 'failed' && !pl.needs },
              style: { left: `${x}px`, top: `${c.y}px`, width: `${c.w}px` },
            },
            h('span.ah-pnt', { 'aria-hidden': 'true' }, whole(text)),
          )
        : null;
      // (his flag, "⚠ 75%", is drawn over the band at its top-right as on his tile, never hidden by it; last, so its
      // line can be the band's first: m-ahead.css)
      const flagged = note && card.querySelector('.pm-flag');
      if (flagged) note.append(flagged);
      dealt.push([card, head, note, x]);
    });
    // All N: the Week sheet at its plans, his card focused first (the sheet gives focus back to it)
    const toWeek = (plan = null) => {
      c.n.focus({ preventScroll: true });
      closePlace(false);
      V.weekSheet(g, 'plans', plan);
    };
    // ⋯ N more: his choices on the place's other pages, the next page dealt in his cards (placePages; owner,
    // 2026-10-27); "Other…" under it, the two then taking the slot from its header's top, each a 44 pt target
    const unseen = placeBuys(singles).length - shown.length;
    const both = over && other;
    const tile =
      tileAt == null
        ? null
        : h(
            'div.ah-ptile',
            {
              style: {
                ...px(tileAt, 0),
                top: both ? tab() : `${c.y}px`,
                height: both ? `calc(${c.h}px + var(--pm-tab))` : `${c.h}px`,
              },
            },
            over
              ? h(
                  'button.ah-pmore',
                  {
                    type: 'button',
                    dataset: { key: 'more' },
                    onClick: () => {
                      S.place.page = pg + 1;
                      drawPlace(true);
                    },
                  },
                  COPY.placeMore(unseen),
                )
              : null,
            other
              ? h(
                  'button.ah-pmore.ah-pother',
                  {
                    type: 'button',
                    'aria-haspopup': 'dialog',
                    'aria-label': COPY.placeOtherSaid(nm(d.a), g),
                    dataset: { key: 'other' },
                    onClick: () => {
                      c.n.focus({ preventScroll: true });
                      closePlace(false);
                      ctx.openSheet('wish', null, { gw: g, pos: P.L.pos(d.a), out: d.a });
                    },
                  },
                  COPY.placeOther,
                )
              : null,
          );
    const i = S.decks.indexOf(d),
      n = S.decks.length,
      place = COPY.placeOf(nm(d.a));
    // its buys your saved lineup leaves on your bench, said under its numbers (benchedBuys; owner, 2026-10-22): a sub's
    // "Palmer 0.0" explained, the number as computed
    const benched = [...new Set(entries.flatMap((e) => (e.pl ? benchedBuys(P, g, e.pl) : [])))].map(nm);
    const onBench = benched.length ? COPY.onYourBench(benched) : null;
    const walk = h(
      'div.ah-walk',
      {
        class: { top: c.bench },
        role: 'group',
        'aria-label': `${place}, ${COPY.placeAt(i + 1, n)}${onBench ? `. ${onBench}` : ''}`,
      },
      // (no pager over one place: no "1 of 1", no ‹ ›; owner, 2026-11-03, design_1103b "Place header": Saffer, Birman,
      // Johnson, Podmajersky)
      n > 1
        ? h(
            'button',
            { type: 'button', 'aria-label': 'Previous place', dataset: { key: 'prev' }, onClick: () => stepPlace(-1) },
            '‹',
          )
        : null,
      h(
        'span.ah-wl',
        { 'aria-hidden': 'true' },
        h('span.ah-wl1', null, n > 1 ? `${place} · ${COPY.placeAt(i + 1, n)}` : place),
        h('span.ah-wl2', null, COPY.placeNumbers(plansVs(P, g), solverWeeks(P, g, P.gws))),
        onBench ? h('span.ah-wl2.ah-wl3', null, onBench) : null,
      ),
      n > 1
        ? h(
            'button',
            { type: 'button', 'aria-label': 'Next place', dataset: { key: 'next' }, onClick: () => stepPlace(1) },
            '›',
          )
        : null,
      h(
        'button',
        { type: 'button', 'aria-haspopup': 'dialog', dataset: { key: 'all' }, onClick: () => toWeek() },
        COPY.placeAll(S.M.plans.filter((x) => !x.needs).length),
      ),
      h(
        'button.m-xbtn',
        { type: 'button', 'aria-label': 'Close', dataset: { key: 'close' }, onClick: () => closePlace() },
        '✕',
      ),
      pline ? planLine(P, g, d, pline) : null,
    );
    const layer = h(
      'div.ah-place',
      { role: 'group', 'aria-label': `${place}, ${COPY.placeAt(i + 1, n)}` },
      // (read in the block's order, a header's Swap, its note's line, then his card: VoiceOver too)
      shade,
      own,
      nowHead,
      dealt.map(([card, head, note]) => [head, note, card]),
      tile,
      walk,
    );
    root.append(layer);
    fitPlace({ pitch: ctx.pitch, root, boxes, c, dealt, layer, nowHead, tile, both });
    // a sideways swipe only closes it (never a week: the pitch's swipe starts nowhere in it), its click then swallowed
    let from = null;
    layer.addEventListener('pointerdown', (e) => {
      from = [e.clientX, e.clientY];
    });
    layer.addEventListener('pointercancel', () => {
      from = null;
    });
    layer.addEventListener('pointerup', (e) => {
      if (!from) return;
      const dx = e.clientX - from[0],
        dy = e.clientY - from[1];
      from = null;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        spend(e);
        closePlace();
      }
    });
    if (again)
      (layer.querySelector(again) ?? layer.querySelector('.ah-walk button:not(:disabled)'))?.focus({
        preventScroll: true,
      });
    if (!deal || !layer.animate) return;
    animatePlace(shade, dealt, c);
  }
  /** ‹ › in a place's bar: the place before or after it in their order (yours first, then best first), dealt out. */
  function stepPlace(dir) {
    const { S, openPlace, pitchHost } = V;
    const D = S.decks ?? [],
      i = D.findIndex((x) => x.a === S.place?.a);
    if (i < 0 || D.length < 2) return;
    // a keyboard or VoiceOver walking the places stays on the bar's ‹ / ›
    const focused = document.activeElement;
    const bar = focused instanceof HTMLElement && focused.closest('.ah-walk') ? focused.dataset.key : null;
    openPlace(D[(i + dir + D.length) % D.length].a);
    if (bar)
      pitchHost.querySelector(`:scope > .pm > .ah-place .ah-walk [data-key="${bar}"]`)?.focus({ preventScroll: true });
  }
  /** A tap on an open place's shade: on another place's edges or tab (its card's gap over him), that place in one tap;
   *  elsewhere, closes it. */
  function shadeTap(e, boxes) {
    const { S, closePlace, openPlace, pitchHost } = V;
    const b = pitchHost.querySelector(':scope > .pm')?.getBoundingClientRect();
    const x = e.clientX - (b?.left ?? 0),
      y = e.clientY - (b?.top ?? 0);
    // (never a row-mate stepped out for the dealt cards: he isn't there to tap)
    const to = (S.decks ?? []).find((d) => {
      const q = d.a !== S.place?.a && boxes.find((c) => c.id === d.a);
      return (
        q &&
        !q.n.classList.contains('ah-stepout') &&
        x >= q.x - 4 &&
        x <= q.x + q.w + 4 &&
        y >= q.y - 44 &&
        y <= q.y + 16
      );
    });
    if (to) openPlace(to.a);
    else closePlace();
  }
  return { drawPlace, planLine, fitLine, scaleHeads, fitBlocks, stepPlace, shadeTap };
}
