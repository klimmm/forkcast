// Gameweek navigation, historical tiles and the selected-week indicator.

import * as E from '../../plan/engine.js';
import { chipName, fill, fmt, h, icon, plural, roving, xpNum } from '../../ui.js';
import { COPY, gwFlags } from '../calls.js';
import { freeTransfersLeft, MINUS, span } from './core.js';
import { tickWas } from './edits.js';
import { squadWeek } from './pieces.js';
import { fitNum, oneLook } from './pitch-layout.js';

export function weekPicker(V) {
  const { ctx, setGw } = V;
  // To assistive tech a radio group "Gameweek", each GW a radio named by its full label (renderRail); keys the radio
  // group's (ui.roving: one Tab stop, the viewed GW; arrows wrap, Home / End), a key moving the week as a tap on its
  // tile does
  const ticks = roving(
    h('div.ah-ticks', { role: 'radiogroup', 'aria-label': 'Gameweek', 'aria-orientation': 'horizontal' }),
    {
      pick: (b) => setGw(Number(b.dataset.gw)),
    },
  );
  const thumb = h('span.ah-thumb', { 'aria-hidden': 'true' });
  const rail = h('div.ah-rail', null, ticks);
  const totalEl = h('span.ah-total.sr-only'); // the window's total, the switcher's accessible summary
  // the total's change as it shows (renderTotal), said politely: the line drawing it is hidden from assistive tech, and
  // an edit that lands at once says no number in its toast (B24)
  const totSaid = h('span.sr-only', { 'aria-live': 'polite' });
  // the wait line's start and end said politely ("busy" that simply vanishes reads as done to the eye alone;
  // paintWait), never its every second
  const waitSaid = h('span.sr-only', { role: 'status' });
  const historyTiles = h('div.ah-history');
  const railWrap = h(
    'nav.ah-railwrap',
    { 'aria-label': 'Gameweeks', dataset: { nopull: '' } },
    thumb,
    historyTiles,
    rail,
    totalEl,
    totSaid,
    waitSaid,
  );

  let historyRows, historyStart, historyEntry, visibleWeek;
  function renderHistory() {
    const { entry } = ctx.bundle;
    const start = ctx.data?.gw;
    if (historyRows === entry.history && historyStart === start && historyEntry === entry.id) return;
    if (historyStart !== start || historyEntry !== entry.id || !historyTiles.childElementCount) visibleWeek = null;
    historyRows = entry.history;
    historyStart = start;
    historyEntry = entry.id;
    fill(
      historyTiles,
      (entry.history ?? [])
        .filter((week) => week.gw < start)
        .map((week) =>
          h(
            'button.ah-tick',
            {
              dataset: { gw: week.gw },
              type: 'button',
              onClick: () => setGw(week.gw),
              'aria-label': `GW${week.gw}, ${week.points == null ? 'score pending' : `${week.points} points`}. View lineup`,
            },
            h('span.g', null, `GW${week.gw}`),
            h('span.p.m-num', null, week.points == null ? 'Pending' : `${week.points} pts`),
          ),
        ),
    );
  }
  const pageWeeks = (direction) => {
    railWrap.scrollLeft +=
      direction * Math.max(1, railWrap.clientWidth - (railWrap.querySelector('.ah-tick')?.offsetWidth ?? 0));
  };
  const pageButton = (direction, label) =>
    h(
      'button.ah-pageweeks',
      {
        type: 'button',
        'aria-label': label,
        onClick: () => pageWeeks(direction),
      },
      icon('chevron'),
    );
  const earlier = pageButton(-1, 'Show earlier gameweeks');
  const later = pageButton(1, 'Show later gameweeks');
  function updateWeekArrows() {
    earlier.disabled = railWrap.scrollLeft <= 1;
    later.disabled = railWrap.scrollLeft + railWrap.clientWidth >= railWrap.scrollWidth - 1;
  }
  railWrap.addEventListener('scroll', updateWeekArrows);
  function revealWeek(g) {
    if (!railWrap.clientWidth) return;
    const tile = railWrap.querySelector(`.ah-tick[data-gw="${g}"]`);
    if (!tile) return;
    const box = tile.getBoundingClientRect();
    const view = railWrap.getBoundingClientRect();
    thumb.style.width = `${box.width}px`;
    thumb.style.transform = `translateX(${box.left - view.left + railWrap.scrollLeft}px)`;
    updateWeekArrows();
    if (visibleWeek === g) return;
    const earlierSlots = Math.max(0, Math.floor((view.width / box.width - 1) / 2));
    railWrap.scrollLeft += box.left - view.left - earlierSlots * box.width;
    updateWeekArrows();
    visibleWeek = g;
  }
  const picker = h('div.ah-weekpicker', null, earlier, railWrap, later);
  /**
   * The GW switcher (FPL's segmented control): per GW "GW6" (its chip's code, a hit) over what the week does (the
   * buy's name or "2 in"; nothing for a week with no transfer; a Free Hit or Wildcard week its chip's code alone, its
   * "8 changes" spoken only); weeks after GW A in pencil ink (re-planned each week); GW A short at FPL's prices its
   * bank in coral. The week's points are on it and in its spoken label. A chip shows on a tile only when your plan
   * plays it there ("BB" on its token colour). "DGW" / "BGW" for a GW of the window where a club plays twice / doesn't
   * play (meta.dgw_bgw.window, calls.gwFlags), in muted ink. The viewed GW sits on the thumb; the window's total is
   * the switcher's accessible summary and the line under it.
   */
  /** Week x's tab in the stack beside the viewed week g: its place and depth (m-ahead.css .ah-stack), under the card or
   *  above it, the viewed week's own the card. The plan's tabs and the first plan's alike, so none moves when it lands. */
  const tabAt = (x, g) => ({ style: { order: -x, '--d': Math.abs(x - g) }, down: x < g, sel: x === g });
  let railPlan;
  function renderRail(P, g) {
    const reuse = railPlan === P && ticks.firstElementChild?.getAttribute('role') === 'radio';
    railPlan = P;
    const past = reuse ? [] : edgeTicks(P, g);
    if (!reuse) rail.style.setProperty('--n', P.weeks.length + past.length);
    const win = P.b?.meta?.dgw_bgw?.window;
    // the fill replaces a focused tile (an arrow key moved the week): the one now checked takes the focus
    const had = ticks.contains(document.activeElement);
    if (reuse) {
      for (const tile of ticks.children) {
        const x = Number(tile.dataset.gw);
        const { style, down, sel } = tabAt(x, g);
        tile.style.setProperty('--d', style['--d']);
        if (tile.classList.contains('edge')) continue;
        tile.classList.toggle('down', down);
        tile.classList.toggle('sel', sel);
        tile.setAttribute('aria-checked', String(sel));
      }
    } else
      fill(
        ticks,
        P.weeks.map((w) => {
          const sq = squadWeek(w);
          const n = w.moves.length;
          // the tile says what the week does (the buy's name, "2 in", a Wildcard or Free Hit week's chip token alone) and
          // its points; the incoming name only when the week has a transfer (no "Roll" on every tile)
          const change = sq || !n ? '' : n === 1 ? P.L.name(w.moves[0].in) : `${n} in`;
          const shown = fmt.pts(w.points, 1);
          const flags = gwFlags(win, w.gw);
          // GW A short at FPL's prices shows in coral in place of its change (FPL can't make the moves as they are); a
          // later week's is price drift (the solver keeps it in budget at its prices), and never a ≈ week's (the estimate
          // keeps the moves an edit leaves unfunded, the solve re-funds them)
          const over = w.gw === P.A && w.bank != null && w.bank < -1e-9 && !P.approx.has(w.gw);
          // the week's points with no transfers of yours, struck before its own ("~~60.0~~ 61.8 xP": the week's own
          // forecast, no sign, so never read as a choice's number: tickWas), on every week your plan changes, the one on
          // screen too, while your plan has them (P.bare, bareRef; owner, 2026-10-26); spoken "60.0 points without your
          // transfers"; where the tile has no room it goes before the "xP" (fitNum below)
          const was = P.bare?.has(w.gw) ? tickWas(w, P.bare.get(w.gw)) : null;
          const chg = !!was;
          const chgMark = was ? h('s.ah-was', { 'aria-hidden': 'true' }, was) : null;
          const { style, ...at } = tabAt(w.gw, g);
          return h(
            'button.ah-tick',
            {
              type: 'button',
              role: 'radio',
              'aria-checked': String(w.gw === g),
              dataset: { gw: w.gw },
              style,
              class: { ...at, heal: (P.mark ?? P.approx).has(w.gw), lu: !!w.lineup, pencil: w.gw > P.A, chg },
              // VoiceOver and Switch Control activate with a click and no pointer (detail 0); a touch is the bar's own
              onClick: () => setGw(w.gw),
              'aria-label': `Gameweek ${w.gw}, ${shown} points, ${w.gw > P.A ? 'provisional, ' : ''}${sq ? plural(n, 'change') : !n ? 'roll' : `${w.moves.map((m) => P.L.name(m.in)).join(', ')} in`}${w.hits ? `, ${MINUS}${E.HIT_COST * w.hits}` : ''}${w.chip ? `, ${chipName(w.chip)}` : ''}${flags.length ? `, ${flags.map((f) => (f === 'DGW' ? 'a double gameweek' : 'a blank gameweek')).join(' and ')}` : ''}${w.bank != null && !over ? `, ${fmt.money(w.bank)} in the bank` : ''}${w.lineup ? ', your lineup' : ''}${was ? `, ${COPY.tileWas(was)}` : ''}`,
            },
            // two lines, every week the same height: "GW6" with its marks and what the week does (the buy's name, "2 in";
            // it ellipsises first, GW6 never), then the points
            h(
              'span.g',
              null,
              h('span.gn', null, `GW${w.gw}`),
              w.chip || w.hits || flags.length
                ? h(
                    'span.m.dots',
                    { 'aria-hidden': 'true' },
                    flags.map((f) => h('span.gwk', null, f)),
                    w.chip ? h('em', { dataset: { chip: w.chip } }, w.chip.toUpperCase()) : null,
                    w.hits ? h('i.hit', null, ` ${MINUS}${E.HIT_COST * w.hits}`) : null,
                  )
                : null,
              change ? h('span.c', null, change) : null,
            ),
            h('span.a', null, V.adviceOf(P, w)),
            // (the week's bank after its transfers, before its points; owner, 2026-11-11, "add to the headers what the bank is in
            // each week"; short, its minus in coral, "why missing / zero though minus"; GW A short at FPL's prices shows it in
            // coral in the points' place, so none here)
            // Show the free transfers remaining after the week's moves, as on its card.
            h(
              'span.b.m-num',
              { class: { neg: w.bank != null && w.bank < -1e-9 } },
              w.ft == null ? null : h('span.f', { title: 'Free transfers left' }, `${freeTransfersLeft(w)}FT`),
              w.bank == null || over ? null : fmt.money(w.bank),
            ),
            // the points never recoloured for the window's lowest week (GW A short at FPL's prices stays coral: a fact);
            // the week's forecast in its blue with "xP" (xpNum), a change's mark before it
            h('span.p.m-num', { class: { 'g-loss': over } }, over ? fmt.money(w.bank) : [chgMark, xpNum(shown)]),
          );
        }),
        past,
      );
    revealWeek(g);
    V.strip.style.order = -g;
    fitRail();
    roving(ticks);
    if (had) ticks.querySelector('[aria-checked="true"]')?.focus({ preventScroll: true });
    fill(totalEl, `${span(P.gws)} total, `, V.totalNum(P), ' points');
  }
  /** A changed week's mark (renderRail) where its tile has no room for it whole beside the points and their "xP",
   *  inside the tile's padding (a 320 pt screen, a larger text size): closer first, then the points' "xP" goes, the
   *  struck number last (owner, 2026-10-27); one look across the rail's marked tiles, as the pitch's plates (oneLook).
   *  Again on a resize or a new text size (refitPitch). */
  function fitRail() {
    // (the tabs on screen: the viewed week's is the card, no size of its own, and its "no room" went to every tab, its struck
    // number with it; owner, 2026-11-05: "why crosed points only this week")
    const marked = [...ticks.querySelectorAll('.ah-tick:has(.ah-was)')].filter((t) => t.offsetWidth);
    for (const t of marked) {
      const p = t.querySelector('.p'),
        cs = getComputedStyle(t);
      fitNum(
        t,
        () =>
          p.getBoundingClientRect().width >
          t.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) + 0.5,
        ['close', 'noxp', 'nowas'],
      );
    }
    oneLook(marked, ['close', 'noxp', 'nowas']);
  }
  /** The GW switcher's GWs past the plan (owner, 2026-10-14): the longest plan's GWs (reach) the plan doesn't cover
   *  (Settings → Plan ahead), each a tile with a lock and no points (.edge); a tap, a scrub's end or a key says how to
   *  plan it, or that it is locked (setGw). I: info(ctx), a plan view, or {reach, gws} while the first week is planned
   *  (renderBaking). */
  const edgeTicks = (I, g) => {
    return I.reach
      .filter((x) => !I.gws.includes(x))
      .map((x) =>
        h(
          'button.ah-tick.edge.pencil',
          {
            type: 'button',
            role: 'radio',
            'aria-checked': 'false',
            'aria-disabled': 'true',
            style: tabAt(x, g).style,
            dataset: { gw: x },
            onClick: () => setGw(x),
            'aria-label': `Gameweek ${x}, locked: past your plan`,
          },
          h('span.g', null, h('span.gn', null, `GW${x}`)),
          h('span.p', null, h('span.ah-tlock', { 'aria-hidden': 'true' }, icon('lock', { size: 13 }))),
        ),
      );
  };
  return {
    picker,
    historyTiles,
    rail,
    railWrap,
    ticks,
    totalEl,
    totSaid,
    waitSaid,
    renderHistory,
    revealWeek,
    renderRail,
    fitRail,
    edgeTicks,
    tabAt,
  };
}
