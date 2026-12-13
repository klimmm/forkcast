// screen.js mount: the pitch, the GW rail, the total and Player data

import { fill, fmt, h, xpGain, xpNum } from '../../ui.js';
import { CHIPS_OFF, COPY } from '../calls.js';
import {
  choiceCanReset,
  choosable,
  chooseSub,
  choosing,
  fplOf,
  inkAt,
  pitchChoice,
  planHasYours,
  replaceWith,
} from './buys.js';
import { boardMarks, boughtIn, FLASH, inFor, plan, span } from './core.js';
import { pinOf, totalShift } from './edits.js';
import { chipsAvail } from './pieces.js';
import { showingAt, tappedSuggestion } from './presolve.js';

import { fixtureRating } from './screen-player-data.js';

/**
 * The window's total at the end of the header's GW line where it fits (keepGwLine): "GW6–9 218.9" (shimmering while
 * the full plan checks an edit). A plan landing with another total than the last one shown (an edit, a lineup
 * change, Undo, new data) shows the change for a few seconds, "229.0 (+10.1)", then fades back (TOTAL_MS); on a line
 * that is there anyway, so nothing moves. An Undo back to the total its edit started from shows none (totalShift).
 * The seconds count from when no page toast lies over the header's row (m.css #toasts: an edit's toast stands until
 * the next touch), so it is seen once.
 */
const TOTAL_MS = 6000;

export function pitchPart(V) {
  /** Bring in's second step on the pitch, or a sub's: who he can replace or swap with in green, the rest quiet but the
   *  sub chosen (choosing). */
  function paintChoosing(P, w) {
    const { ctx, pitchHost } = V;
    const who = pitchChoice(ctx, P, w.gw),
      can = new Set(who ? choosable(ctx, who) : []);
    pitchHost.classList.toggle('ah-choosing', !!who);
    for (const c of pitchHost.querySelectorAll('.pm-card[data-id]')) {
      const id = Number(c.dataset.id);
      c.classList.toggle('ah-can', can.has(id));
      c.classList.toggle('ah-cant', !!who && !can.has(id) && id !== who.id);
    }
  }
  /** The card's swap on the pitch before its tap, a substitution board (design_1105h; owner, 2026-11-05: "Yes, build it"): the
   *  team you would have, in its own formation ("why the fuck rice is fwd": a slot of the team as it is put a midfielder up
   *  front), each player you buy in the go colour over the struck name of the one you sell, as the card's title says it, a
   *  player only changing places between pitch and bench under an arrow, his card otherwise as it was (owner, 2026-11-06, "it
   *  looks like i replacing de cuper by transfer even when it is just bench swap"), a moved armband in the go colour. `after`:
   *  GW w's team with the swap made (swapWeek), null none; a transfer the plan would not make ("too small") drawn just as one
   *  it would (owner, 2026-11-06, "transfer model will make and that it consider small look just same"; 2026-11-08, "why van
   *  heck not highlighted"). Each card keeps the id of the
   *  place it stands for, the team as it is, for the card's tokens (renderDecks). */
  function paintBoard(P, w, after, moves = []) {
    const { S, pitchHost } = V;
    // (never under an open place: a pitch drawn anew shuts it; drawn once it is shut)
    if (S.place) return;
    const key = after ? JSON.stringify([w.gw, after.xi, after.bench, after.captain, after.vice, moves]) : null;
    if (key === (S.board?.key ?? null) && (!key || S.board.pitch === S.pitch)) return;
    if (S.board?.key) {
      S.pitch = null;
      renderPitch(P, w);
      paintChoosing(P, w);
    }
    S.board = { key, pitch: S.pitch };
    if (!after) return;
    const nm = P.L.name,
      marks = boardMarks(w, after, P.L.pos, moves);
    // (its bench labels no buttons: a sub list is the plan's week, not the one drawn)
    mountHere({
      ...pitchProps(P, w),
      xi: after.xi,
      bench: after.bench,
      captain: after.captain,
      vice: after.vice,
      onBench: null,
    });
    const marked = marks
      .map((m) => ({ ...m, c: pitchHost.querySelector(`.pm-card[data-id="${m.id}"]`) }))
      .filter((m) => m.c);
    for (const { place, id, sold, kind, c } of marked) {
      if (kind === 'in') {
        c.querySelector('.pm-pf')?.remove();
        c.querySelector('.pm-pn').after(
          h('span.pm-pf.sb-off', { 'aria-hidden': 'true' }, h('span.pm-fx', null, nm(sold))),
        );
      }
      c.classList.add('sb-card', `sb-${kind}`);
      c.setAttribute(
        'aria-label',
        kind === 'down' ? COPY.boardBench(nm(id)) : COPY.boardSaid(nm(id), nm(sold ?? place)),
      );
      c.dataset.id = place;
    }
    for (const [k, was, now] of [
      ['c', w.captain, after.captain],
      ['v', w.vice, after.vice],
    ]) {
      if (was !== now) pitchHost.querySelector(`.pm-badge[data-badge="${k}"]`)?.classList.add('sb-arm');
    }
  }
  /** The pitch's props for week w of plan view P (renderPitch's): its lineup, buys, plate and taps. */
  function pitchProps(P, w, plate = V.plateOf()) {
    const { armbandSheet, ctx, tapIn, whyMove } = V;
    const d = ctx.data;
    return {
      xi: w.xi,
      bench: w.bench,
      kept: w.squad.filter((id) => pinOf(P, 'keep', id, w.gw)),
      captain: w.captain,
      vice: w.vice,
      chip: w.chip,
      players: d.byId,
      gw: w.gw,
      horizon: d.xpGws,
      first: w.gw === P.A,
      bought: boughtIn(P, w.gw),
      inFor: inFor(P, w),
      second: plate.second,
      fixtureRating: fixtureRating(V.ctx),
      approx: w.approx,
      why: w.moves.filter((m) => whyMove(P, w, m.in)).map((m) => Number(m.in)),
      benchRow: true,
      gapRows: true,
      label: `Your plan at GW${w.gw}`,
      // GW A's differences from your FPL team marked (pitch.js fplMarks); a later GW has no FPL team to set it against
      // (fplOf). d's own, so S.pitch.data keys it
      fpl: fplOf(ctx, P, w),
      // a tap on the C or the V: the armband's list (armbandSheet); on a player the week buys (tagged IN), his
      // transfer's Why sheet; anywhere else on a card, his sheet (tapIn). The plan as it is at the tap: a pitch drawn
      // the same is not mounted again (renderPitch)
      onPlayer: (id, e) => {
        if (pitchChoice(ctx, plan(ctx), w.gw)) {
          replaceWith(ctx, id);
          return;
        }
        const b = e?.target?.closest?.('.pm-badge[data-badge="c"], .pm-badge[data-badge="v"]');
        if (b) {
          armbandSheet(b.dataset.badge, w.gw);
          return;
        }
        tapIn(w.gw, id);
      },
      // a tap on a sub's label on the bench ("1", his order; the keeper's none: m-ahead.css .pm-blp): the starters he can replace lit (chooseSub)
      onBench: (id) => {
        if (pitchChoice(ctx, plan(ctx), w.gw)) replaceWith(ctx, id);
        else chooseSub(ctx, id, w.gw);
      },
    };
  }
  function renderPitch(P, w) {
    const { S, ctx, pitchHost, rsBtn } = V;
    const d = ctx.data;
    // the one Reset (rsBtn): what of yours it takes back here, its words and name for that (where it fits: placePills,
    // once the pitch is drawn)
    // (…and Show a transfer on in any week: Reset all weeks takes it off too (buys.resetPlan), every card the plan's own;
    // with nothing of yours a Show a transfer card had no Reset at all; owner, 2026-11-09, "fix bug with missing reset
    // button")
    // (…or a suggestion shown in any week: Reset all weeks takes every week back to its choice; the viewed week's own ask
    // alone not: its card's Previous takes it back, and Reset beside it did the same; card audit 2026-11-10)
    // Previous goes back one choice, Reset discards the whole search.
    const lu = !!w.lineup,
      mine =
        choiceCanReset(choosing(ctx, P)) ||
        planHasYours(P) ||
        P.gws.some((g) => g !== w.gw && (showingAt(P, g) || tappedSuggestion(P, g)));
    S.reset = lu || mine ? { lu, plan: mine, gw: w.gw } : null;
    rsBtn.hidden = !S.reset;
    rsBtn.disabled = !P.editable;
    rsBtn.classList.toggle('lu', lu);
    rsBtn.classList.toggle('rp', mine);
    if (S.reset) {
      const both = lu && mine;
      fill(
        rsBtn,
        h('span.ah-pdl', null, both ? 'Reset' : lu ? 'Reset lineup' : COPY.resetAll),
        both ? h('span.ah-chev', { 'aria-hidden': 'true' }) : null,
      );
      rsBtn.setAttribute(
        'aria-label',
        both ? COPY.resetSaid(w.gw) : lu ? `Reset GW${w.gw} lineup to the plan's best` : COPY.planResetSaid,
      );
      if (both) rsBtn.setAttribute('aria-haspopup', 'dialog');
      else rsBtn.removeAttribute('aria-haspopup');
    }
    const plate = V.plateOf();
    const props = pitchProps(P, w, plate);
    // the same pitch as drawn (a re-draw for a chip, a rule or the week line): nothing to mount again; the same but its
    // chip (a Bench Boost planned or taken off): only the bench's label changes (pitch.setPitchChip)
    const key = JSON.stringify([
      ...['xi', 'bench', 'captain', 'vice', 'gw', 'first', 'bought', 'inFor', 'why', 'approx', 'kept'].map(
        (k) => props[k] ?? null,
      ),
      plate.key,
      props.fixtureRating,
    ]);
    const same = S.pitch?.key === key && S.pitch.data === d && pitchHost.isConnected && pitchHost.firstChild;
    if (same && S.pitch.chip === (props.chip ?? null)) return;
    if (same && ctx.pitch.setPitchChip(pitchHost, props.chip)) {
      S.pitch.chip = props.chip ?? null;
      return;
    }
    S.pitch = { key, data: d, chip: props.chip ?? null };
    mountHere(props);
  }
  /** The pitch on Ahead (pitch.mountPitch), Player data, Reset lineup, Reset plan and the choices on it first
   *  (m-ahead.css: its top-right corner, beside the goal, then the layer the choices are drawn in: renderDecks; read
   *  before the eleven). An open place closes: its cards were the pitch's. */
  function mountHere(props) {
    const { S, cardBoxes, cardIn, chipsHint, closePlace, ctx, decks, pdControls, pitchHost, settle } = V;
    const focused = document.activeElement;
    const pill = focused instanceof HTMLElement && pdControls.contains(focused) ? focused : null;
    // a place open with the focus in it: on his card once the pitch is mounted anew (a keyboard's, VoiceOver's)
    const inPlace =
      S.place && pitchHost.querySelector(':scope > .pm > .ah-place')?.contains(document.activeElement)
        ? S.place.a
        : null;
    closePlace(false);
    // the cards as they stand, for a landing's motion on the pitch mounted now (landMotion)
    const old = pitchHost.querySelector(':scope > .pm');
    S.snap = old
      ? new Map(cardBoxes(old).map((c) => [c.id, { rect: c.n.getBoundingClientRect(), node: c.n.cloneNode(true) }]))
      : null;
    ctx.pitch.mountPitch(pitchHost, props);
    if (inPlace) cardIn(pitchHost.querySelector(':scope > .pm'), inPlace)?.focus({ preventScroll: true });
    pitchHost.querySelector(':scope > .pm')?.prepend(pdControls, decks);
    if (pill) pill.focus({ preventScroll: true }); // a corner pill keeps focus over a pitch drawn anew
    pitchHost.querySelector(':scope > .pm > .pm-field')?.append(chipsHint);
    // a swipe's new week comes in from the side the finger went (pitchEnd: S.slide)
    if (S.slide != null) {
      settle(S.slide);
      S.slide = null;
    }
  }

  /** The pitch's hint (HINTS) while still to learn on a plan you can change (P, w: the drawn plan view and week; none:
   *  as last drawn, a resize): the chips' while the week can still play a Bench Boost or a Triple Captain, only where it
   *  covers no card and no corner pill. */
  function placeHint(P = V.S.hintAt?.P, w = V.S.hintAt?.w) {
    const { HINTS, S, pitchHost } = V;
    S.hintAt = { P, w };
    for (const [n, k] of HINTS) {
      n.hidden =
        CHIPS_OFF ||
        !P?.editable ||
        !w ||
        S.learnt.has(k) ||
        !chipsAvail(P, w.gw).some((c) => c === 'bb' || c === 'tc');
      if (n.hidden || !n.isConnected) continue;
      // a line wider than its room (each kept whole: m-ahead.css) is no hint there either
      if (n.scrollWidth > n.clientWidth + 1) {
        n.hidden = true;
        continue;
      }
      const hits = () => {
        const r = n.getBoundingClientRect();
        const meets = (b) => b.left < r.right && r.left < b.right && b.top < r.bottom && r.top < b.bottom;
        return [...pitchHost.querySelectorAll('.pm-pl, .pm-bs, .ah-pp:not([hidden]), .ah-sp, .ah-tok')]
          .map((x) => [x, x.getBoundingClientRect()])
          .filter(([, b]) => meets(b));
      };
      n.style.removeProperty('--ph-lift');
      let over = hits();
      // the chips' hint lifts over a sub's card behind in the field's foot; over anything else, or still over it
      // lifted, it hides
      if (k === 'chips' && over.length && over.every(([x]) => x.matches('.ah-sp'))) {
        const top = Math.min(...over.map(([, b]) => b.top));
        n.style.setProperty('--ph-lift', `${Math.ceil(n.getBoundingClientRect().bottom - top + 4)}px`);
        over = hits();
      }
      if (over.length) n.hidden = true;
    }
  }

  /** No change can be made in GW g: a plan not yours, or GW A under way (inkAt). */
  const frozenAt = (P, g) => {
    const { ctx } = V;
    return !P.editable || inkAt(ctx, P, g);
  };

  function renderTotal(P) {
    const { S, ctx, el, totLine, totSaid } = V;
    // (its window too: a horizon changed in Settings counts another window, never a change of yours, horizon QA:
    // "(total −169.7)" one week against four)
    const key = `${P.entry}|${P.A}|${P.gws.join(',')}`;
    if (!P.healing) {
      // a change an Undo brought (FLASH.undo, the first total drawn since it) in plain ink: no gain or loss of yours;
      // none when it is back where the change it takes back started (totalShift)
      const undo = !!FLASH?.undo && FLASH.at !== S.tot?.flash;
      const was = S.tot?.key === key ? S.tot : null;
      const t = totalShift(was, P.total, undo);
      if (t.shift === 'back') {
        S.totDelta = null;
        fill(totSaid);
      } else if (t.shift != null) {
        S.totDelta = { from: was.v, to: P.total, at: Date.now(), undo };
        fill(totSaid, `${span(P.gws)} total ${fmt.pts(P.total)}, ${fmt.signed(t.shift)} points`);
      }
      S.tot = { key, v: P.total, flash: FLASH?.at, before: t.before };
    }
    const d = S.totDelta?.at != null && !P.healing && Date.now() - S.totDelta.at < TOTAL_MS ? S.totDelta : null;
    fill(
      totLine,
      h('span.k', null, `${span(P.gws)} `),
      totalNum(P),
      // the change blue with "xP" as the total, an Undo's too (xpGain; owner, 2026-10-22: no green or red number, its
      // sign its direction), named what it is beside a week's "vs rolling" (review 7, 2026-11-02: one baseline each)
      d
        ? h(
            'span.ah-tdelta',
            { style: { '--left': `${TOTAL_MS - (Date.now() - d.at)}ms` } },
            ` (${COPY.totalChange} `,
            xpGain(d.to - d.from),
            ')',
          )
        : null,
    );
    clearTimeout(S.totTimer);
    if (d)
      S.totTimer = setTimeout(
        () => {
          S.totDelta = null;
          fill(totSaid);
          const Q = plan(ctx);
          if (Q && el.isConnected) renderTotal(Q);
        },
        TOTAL_MS - (Date.now() - d.at),
      );
    keepGwLine();
  }
  /** The window's total as drawn, the solver's plan's: shimmering while an edit is checked or a re-plan runs
   *  (replanning), the plan before it, never an edit's ≈ (owner, 2026-10-26), a forecast in its blue with "xP" (xpNum):
   *  the switcher's summary and the total line under it. */
  const totalNum = (P) => {
    const { replanning } = V;
    return h(
      'span.v.m-num',
      { class: { 'm-pending': P.healing || replanning() } },
      xpNum(fmt.pts(P.total), 'span.ah-tnum'),
    );
  };
  /** The GW line on one line under the team's name (the header is sized for it: fitHead; owner, 2026-10-22: never cut
   *  the countdown): where the total with its passing extras (an edit's change "(+10.1 xP)") would take it to another
   *  line or past its column, drop in order: the change's "xP", the window's label ("GW6–9"), the change, the total
   *  (the switcher's summary still says it: totalEl); the deadline alone wraps only where it can't hold one line (a
   *  larger text size). The total never wraps past the screen's side (m-ahead.css .ah-tot). While it re-plans the
   *  status words ellipsise first (paintPlanStatus), the total's parts going only where the countdown would be cut or
   *  the words left under 2 em. */
  function keepGwLine() {
    const { dlEl, gwline, totLine } = V;
    gwline.classList.remove('ah-tight', 'ah-nomark', 'ah-nototal');
    const one = parseFloat(getComputedStyle(gwline).lineHeight) * 1.5,
      words = gwline.classList.contains('ah-planning') ? dlEl.querySelector('.ah-plw') : null;
    const keeps = () =>
      gwline.getBoundingClientRect().height <= one &&
      gwline.scrollWidth <= gwline.clientWidth + 0.5 &&
      (!words ||
        (dlEl.scrollWidth <= dlEl.clientWidth + 0.5 &&
          words.clientWidth + 0.5 >= Math.min(words.scrollWidth, 2 * parseFloat(getComputedStyle(words).fontSize))));
    if (keeps()) return;
    // the change's "xP" goes first, the total beside it saying it, then the label
    for (const c of ['ah-nomark', 'ah-tight']) {
      gwline.classList.add(c);
      if (keeps()) return;
    }
    const d = totLine.querySelector('.ah-tdelta');
    if (d) {
      d.remove();
      gwline.classList.remove('ah-tight');
      if (keeps()) return;
      gwline.classList.add('ah-tight');
      if (keeps()) return;
    }
    gwline.classList.add('ah-nototal');
  }

  return {
    paintBoard,
    paintChoosing,
    pitchProps,
    renderPitch,
    mountHere,
    placeHint,
    frozenAt,
    renderTotal,
    totalNum,
    keepGwLine,
  };
}
