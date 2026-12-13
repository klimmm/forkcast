// ahead.js: the screen: mount

import { h, icon, svg } from '../../ui.js';
import { COPY } from '../calls.js';
import { inkAt, isLive } from './buys.js';
import { LEARN_KEY, memOf, plan, waitView } from './core.js';
import { mountDiagnostics } from './diagnostics.js';
import { approxAt } from './plans.js';
import { wireScreenRenderers } from './screen-renderers.js';
import { AHEAD } from './presolve.js';
import { LIFT_MS, bindScreenInput } from './screen-input.js';
import { observeScreen } from './screen-observers.js';
import { weekPicker } from './screen-picker.js';
import { playerDataPart } from './screen-player-data.js';

export {
  EDGE_MIN,
  HEAD_LEAST,
  HEAD_NUM,
  HEAD_TRIMS,
  NAME_LEAST,
  PLATE_MIN,
  PLATE_TRIMS,
  ST_TRIMS,
  TAB_MIN,
  boxesMeet,
  cssPx,
  fitNum,
  headScale,
  oneLook,
  pitchLeast,
  reachOf,
  whole,
} from './pitch-layout.js';

// ================================================================ THE SCREEN (§5.5)

/** The mounted screen's own week switch (mount's setGw), for an Undo that shows where it changed the plan (undoOf);
 *  null with no screen (the node tests: the address alone). */
export let GO_GW = null;
/** …and its tap on a player of GW g (mount's tapIn: his transfer's Why sheet if a buy, else his card), for a take's
 *  toast's Why (whyAct). */
export let TAP_IN = null;

export { MOVE_KINDS, chipPins, listedRules, rulesOf } from './rule-views.js';

/** The round controls' glyphs (× remove, + add): drawn, never text (no font of their own). */
export const glyph = (k) =>
  svg(
    'svg',
    { viewBox: '0 0 12 12', width: 12, height: 12, 'aria-hidden': 'true', class: 'ah-glyph' },
    svg('path', {
      d: k === '+' ? 'M6 1.5v9M1.5 6h9' : 'M2.5 2.5l7 7M9.5 2.5l-7 7',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': k === '+' ? 1.8 : 1.6,
      'stroke-linecap': 'round',
    }),
  );

/** A GW's deadline (epoch seconds): the bundle's per-GW meta.deadlines, else GW A's meta.deadline_epoch. */
export const deadlineOf = (b, A, g) => b?.meta?.deadlines?.[g] ?? (g === A ? b?.meta?.deadline_epoch : null) ?? null;
/** The countdown, only under 7 days (DESIGN_V2 §3.2; the header line puts it after a " · "). */
const countdown = (info) => (info.left > 0 && info.left < 7 * 86400e3 ? info.text : '');
/** …its parts (the GW line's .ah-dl): the abbreviation shown, its words spoken after a comma (the " · " is CSS, so
 *  VoiceOver would run "Sat 13:00" into "5d 17h"). */
export const countdownParts = (info) =>
  countdown(info)
    ? [h('span', { 'aria-hidden': 'true' }, countdown(info)), h('span.sr-only', null, `, ${info.said}`)]
    : [];

/** The store listener that forgets the asks of a team left (mount), once for the page. */
let _FORGET_ASKS = null;
export function mount(el, ctx) {
  const closeDiagnostics = mountDiagnostics(ctx);
  // the parts' view of this function's scope (live getters) and the parts' functions, by their own names
  const V = {
    get HINTS() {
      return HINTS;
    },
    get LIFT_MS() {
      return LIFT_MS;
    },
    get S() {
      return S;
    },
    get ap0() {
      return ap0;
    },
    get asksHost() {
      return asksHost;
    },
    get avatar() {
      return avatar;
    },
    get cheerEl() {
      return cheerEl;
    },
    get chipsHint() {
      return chipsHint;
    },
    get ctl() {
      return ctl;
    },
    get renderHistory() {
      return renderHistory;
    },
    get revealWeek() {
      return revealWeek;
    },
    get ctx() {
      return ctx;
    },
    get decks() {
      return decks;
    },
    get dlEl() {
      return dlEl;
    },
    get edgeTicks() {
      return edgeTicks;
    },
    get tabAt() {
      return tabAt;
    },
    get el() {
      return el;
    },
    get fitDrawn() {
      return fitDrawn;
    },
    set fitDrawn(v) {
      fitDrawn = v;
    },
    get fitKey() {
      return fitKey;
    },
    set fitKey(v) {
      fitKey = v;
    },
    get gwline() {
      return gwline;
    },
    get head() {
      return head;
    },
    get hint() {
      return hint;
    },
    get noticeSaid() {
      return noticeSaid;
    },
    get pdControls() {
      return pdControls;
    },
    get pitchHost() {
      return pitchHost;
    },
    get plateOf() {
      return plateOf;
    },
    get rail() {
      return rail;
    },
    get remProbe() {
      return remProbe;
    },
    get renderPdBtn() {
      return renderPdBtn;
    },
    get renderRail() {
      return renderRail;
    },
    get rsBtn() {
      return rsBtn;
    },
    get setBtn() {
      return setBtn;
    },
    get stack() {
      return stack;
    },
    get inkAt() {
      return inkAt;
    },
    get shell() {
      return shell;
    },
    get slot() {
      return slot;
    },
    get spent() {
      return spent;
    },
    get strip() {
      return strip;
    },
    get ticks() {
      return ticks;
    },
    get totLine() {
      return totLine;
    },
    get totSaid() {
      return totSaid;
    },
    get totalEl() {
      return totalEl;
    },
    get uncovered() {
      return uncovered;
    },
    get waitSaid() {
      return waitSaid;
    },
    get waitV() {
      return waitV;
    },
  };
  const {
    resetTap,
    gwNow,
    setGw,
    schedule,
    tick,
    render,
    bindStack,
    fitRows,
    closePlace,
    tapIn,
    atEdge,
    tickAt,
    railEnd,
    unfill,
    benchBare,
    swipeGw,
    pitchEnd,
    dragBadge,
    dragTo,
    pitchChip,
    liftShirt,
    pressed,
    stray,
    lifted,
    spentUp,
    spentDown,
    spentClick,
  } = wireScreenRenderers(V);
  el.classList.add('ah');
  // the legacy suggestions' hide (v1.3.27 or earlier: one for every team), let go
  ctx.api?.local?.set?.('fc:ahead:sugg', null);
  // learnt: the first-use hints done (LEARN_KEY: learn)
  const learntNow = ctx.api?.local?.json?.(LEARN_KEY);
  const S = {
    drag: null,
    flashAt: 0,
    queued: false,
    live: isLive(ctx),
    down: new Set(),
    held: false,
    week: null,
    learnt: new Set(Array.isArray(learntNow) ? learntNow : []),
    // the wait now (waitNow): the plan's solve and the viewed week's checks as one, {t0: its first solve's start (ms),
    // plan: a plan solve in it, max: the most its bar showed}
    waitAll: null,
  };
  // the header is the team's name, centred, and the avatar; the page is named for assistive tech (a visually hidden h1,
  // the header's label) and the browser tab by the team and the app ("Raketa · Forkcast"): the one screen has no name
  // of its own (owner, 2026-10-07)
  const head = h('header.ah-head', { 'aria-label': 'Forkcast' });
  const avatar = h('button.ah-avatar', { type: 'button', onClick: () => ctx.openSheet('you') });
  // the header's left column, the avatar's mirror: the Settings gear, the plan's settings at once (owner, 2026-10-29;
  // Help is the You sheet's row). A toast stops short of it, as of the avatar (m.css #toasts)
  const setBtn = h(
    'button.ah-set',
    {
      type: 'button',
      'aria-haspopup': 'dialog',
      'aria-label': COPY.settingsTitle,
      onClick: () => ctx.openSheet('you', 'settings'),
    },
    icon('settings', { size: 22 }),
  );
  // (dev mode alone: a release's page never shows it, its place kept (the header's columns mirror); a page stamped as a
  // release (meta forkcast-release) hides it at once, the server's word (ctx.servedRelease, its first answer: null,
  // the tree's own) shows it again, none yet leaves it; owner, 2026-11-11, "disable the settings button in the release,
  // leave it only in dev mode")
  if (document.querySelector('meta[name="forkcast-release"]')) setBtn.style.visibility = 'hidden';
  Promise.resolve(ctx.servedRelease?.())
    .then((r) => {
      setBtn.style.visibility = r ? 'hidden' : '';
      setBtn.disabled = !!r;
    })
    .catch(() => {});
  // the header's second line, under the team's name (owner, 2026-10-22): two facts on one line: GW A's deadline,
  // whatever GW is viewed ("Deadline Sat 13:00 · 4d 17h": tick() runs the countdown), and the window's total where it
  // fits (keepGwLine; renderTotal: "GW6–9 218.9"; an edit's change for a few seconds, "229.0 (+10.1)"; shimmering while
  // the full plan checks it; totalEl says it to assistive tech)
  const dlEl = h('span.ah-dlpart');
  const totLine = h('span.ah-tot.m-num', { 'aria-hidden': 'true' });
  const gwline = h('p.ah-gwline.m-num', null, dlEl, totLine);
  const slot = h('div', { dataset: { bannerSlot: '' } });
  const hint = h('div.ah-hint', { 'aria-hidden': 'true' });
  const {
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
  } = weekPicker(V);
  const waitV = waitView();
  const { pdControls, plateOf, renderPdBtn } = playerDataPart(V);
  // "↺ Reset": the pitch's one take-back, in its top-left corner with the week's own choices (one corner for acts on
  // your plan, the other for what you see: owner, 2026-10-29), under the corner's tokens (placePills), only while
  // something of yours is there to take back (renderPitch, S.reset): the viewed GW's lineup ("Reset lineup":
  // resetLineup), your plan's transfers, chips and rules ("Reset plan": planHasYours, resetPlan; owner, 2026-10-21);
  // one tap where one applies (toast, Undo); where both do, "Reset ⌄" and its tap the choice (resetSheet; the wider
  // wipe never the one a tap lands on)
  const rsBtn = h('button.ah-rsbtn', {
    type: 'button',
    hidden: true,
    onClick: () => {
      resetTap();
    },
  });
  // the pitch's first-use hint (LEARN_KEY), two short lines on the turf (placeHint): the chips' holds in the field's
  // bottom-left corner ('chips'); the help's Swipes paragraph says the holds in full
  const chipsHint = h(
    'div.ah-ph.chips',
    { 'aria-hidden': 'true', hidden: true },
    ...COPY.hintChips.map((t) => h('span', null, t)),
  );
  // (no hint of the shirt's hold: owner, 2026-11-02, its "Hold a shirt: sub, sell" over the turf "remove")
  const HINTS = [[chipsHint, 'chips']];
  // the line every GW under the status bar, over the GW tiles' top (sayCheer: for as long as it plans, else once a GW)
  const cheerEl = h('div.ah-cheer.m-facts', { role: 'status', hidden: true });
  const ctl = h('div.ah-ctl', null, picker, hint, cheerEl);
  // the week line (renderWeek: the viewed GW's plan in one row, its Week sheet behind it); the preseason line takes its
  // place
  const strip = h('div.ah-blockhost');
  const pitchHost = h('div.ah-pitch', { dataset: { nopull: '' } });
  // the week's choices on the pitch (renderDecks: the card behind each player a choice would replace, the week's own
  // choices beside the goal), a layer over its cards put back on each mount (mountHere); a player's place opens over
  // them (openPlace). Its buttons are its own: the pitch's swipe and holds never start on them
  const decks = h('div.ah-decks', { role: 'group' });
  // a 1rem square, never seen: the root text size changing (Dynamic Type) resizes it (fitPitch)
  const remProbe = h('span.ah-remprobe', { 'aria-hidden': 'true' });
  // a notice that comes to the week line's second line, said once (the line is a button's, read only on focus)
  const noticeSaid = h('span.sr-only', { 'aria-live': 'polite' });
  // the screen top to bottom: the pitch, then the weeks as one stack, the front week's ticket among them (screen-ticket.js)
  // (nopull: a swipe down on it is the next week, never the page's refresh; owner, 2026-11-06, "what it loading")
  const stack = h('div.ah-stack', { dataset: { nopull: '' } }, ctl, strip);
  bindStack();
  el.append(head, slot, h('div.ah-pitchwrap', null, pitchHost), noticeSaid, stack, remProbe);
  // the node Ahead keeps drawing into, placed in the Week sheet: your rules (every GW's)
  const asksHost = h('div.ah-rules-host');
  GO_GW = setGw; // an Undo shows where it changed the plan (undoOf)
  /**
   * The pitch's height, the same every week (owner, 2026-10-08): sized from the screen alone, never from what the week
   * line holds: the height left under what is there as it renders, measured, never assumed (so the text size is in
   * it): the header with its GW line (fitHead), a banner that keeps a row (offline, with Retry; a re-plan's is a thin
   * line with no height), the switcher (tiles always two lines: renderRail) and the week line (fitBlock), so header →
   * bench is one screen in every week (nothing pushes the pitch down, no state scrolls; the choices are drawn in its
   * row gaps: renderDecks); never under --ah-pitch-min, nor its rows' least (--ah-pitch-least: pitchLeast), the CSS
   * taking the largest. Measured again only when the screen's size changes (.m-app is 100svh, so never Safari's
   * toolbars), the root text size does (remProbe) or a banner's row comes or goes (slot), all seen by one
   * ResizeObserver, and once the fonts have loaded; never on a GW switch. render() asks until the plan's own week line
   * is drawn and the pitch is mounted (drawn hidden before the switcher showed).
   */
  let fitKey = '',
    fitDrawn = false;
  const shell = el.closest('.m-app');
  const { uncovered, disconnect: disconnectObservers } = observeScreen(V, { fitRail, fitRows, shell });
  const clock = setInterval(tick, 1000);

  const ap0 = approxAt;

  TAP_IN = tapIn;

  /** The last gesture whose pointerup acted (spend: its point), while its click may still come: that click is swallowed
   *  (spentClick, below). */
  const spent = { on: false, x: 0, y: 0 };
  const unbindInput = bindScreenInput({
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
  });
  // (a team left forgets its shown transfers and its Show suggestion taps, listened for from the first mount on and never
  // let go: a sign-out comes with Ahead closed, and the recent chip's return drew Reset all weeks on a fresh plan; sign-out
  // forgets every choice, owner 2026-10-22; qa-tk138/140 team)
  _FORGET_ASKS ??= ctx.store.on('entry', () => {
    AHEAD.showing.clear();
    AHEAD.suggested.clear();
  });
  const offs = [
    ctx.store.on('gw', () => schedule()),
    ctx.store.on('memory', () => schedule('mem')),
    ctx.store.on('aheadRev', () => schedule()),
    ctx.store.on('bringing', () => schedule()),
    ctx.store.on('learnt', () => {
      S.learnt = new Set();
      schedule();
    }),
    ctx.store.on('aheadPair', () => schedule('pair')),
  ];
  // (plan memory at once: it asks the plan, renderBaking waits for it)
  memOf(ctx);
  render();
  return {
    // a bundle or connection change waits as any store change does (schedule: never under a finger or a large sheet)
    update() {
      schedule();
    },
    // (on show the screen as drawn, its plan and week still the ones on it: no draw; every change since came by schedule.
    // A #/player card closing routes back here, and redrew the whole screen under the next sheet: a comparison's pick
    // ~150 ms on a load test's phone; owner, 2026-11-12, "compare players ... must be instant")
    show() {
      if (!S.drawn || S.drawn !== plan(ctx) || S.drawnGw !== gwNow(S.drawn) || S.held) render();
    },
    hide() {},
    unmount() {
      closeDiagnostics();
      if (GO_GW === setGw) GO_GW = null;
      if (TAP_IN === tapIn) TAP_IN = null;
      offs.forEach((f) => {
        f();
      });
      unbindInput();
      clearInterval(clock);
      clearTimeout(S.totTimer);
      clearTimeout(S.chipWake);
      clearTimeout(S.dimTimer);
      closePlace(false);
      disconnectObservers();
    },
  };
}
