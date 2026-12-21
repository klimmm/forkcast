// screen.js mount: the week's ticket: one decision, one line, two buttons (owner, 2026-11-05: "either i transfer, or refuse
// and see another suggestion"; "stop wasting space on useless crap"; design_1105f prototype/ticket.html)

import { HIT_COST } from '../../plan/engine.js';
import { fill, fmt, h, plural, xpNum } from '../../ui.js';
import { CHIPS_OFF, COPY } from '../calls.js';
import { choosing, previousChoice } from './buys.js';
import { freeTransfersLeft, MINUS } from './core.js';
import { cardUndo, removeRule, takingBack, tickWas } from './edits.js';
import { pinOfMove, undoLastTransfer, showingAt, showSuggestion, showTransfer, tappedSuggestion } from './presolve.js';
import { fitNum } from './pitch-layout.js';
import { MOVE_KINDS } from './rule-views.js';
import { cardRows, lineRow, movesWords } from './screen-ticket-content.js';
import { bindTicketStack } from './screen-ticket-stack.js';
import { ticketState } from './screen-ticket-state.js';

export function ticketPart(V) {
  /** What a week's tab says: your transfers alone. Each card's offer is worked out as if no week before it moves, so GW11's
   *  named beside GW10's read as a second transfer (owner, 2026-11-05: "why it shows gvardiol-hill on gw11"). One transfer
   *  by name, more as their count ("2 transfers"; owner, 2026-11-11: three names ran out of room). */
  const adviceOf = (P, w) =>
    w.moves.length > 1 ? plural(w.moves.length, 'transfer') : w.moves.length ? movesWords(P, w.moves) : '';
  /** A card's title at its size: over its one line the smaller one. */
  /** A card's header row with a struck number (your transfers changed the week's points) where it has no room for it on one
   *  line beside the week and its deadline (a 375 pt screen at a larger text size): the struck number goes, as on the
   *  rail's tabs (fitRail, owner 2026-10-27), never a second line pushing the card past the screen (fit QA, qa-tk147: the
   *  made card's row on two lines, the screen 14 px past one). Again on a resize or a new text size (refitPitch). */
  const fitRows = (root) => {
    for (const row of root?.querySelectorAll('.ah-tkrow:has(.ah-was)') ?? []) {
      const lh = 1.5 * parseFloat(getComputedStyle(row).fontSize) * 1.2;
      fitNum(row, () => [...row.children].some((c) => c.getBoundingClientRect().height > lh), ['nowas']);
    }
  };
  const sizeTitle = (block) => {
    const head = block.querySelector('.ah-tkhead');
    head.classList.toggle('long', head.offsetHeight > 1.6 * parseFloat(getComputedStyle(head).fontSize));
  };
  /** The card while the first plan solves: the ticket as it will stand, GW g and its deadline, `title`, the wait line on
   *  its bar (paintWait), `action` its one button, `rest` under its words; the plan lands in place, nothing moves (owner,
   *  2026-11-05, "why card not displayed correctly at loading"). */
  function firstCard(g, title, action, rest) {
    const { barNode, dlEl } = V;
    return h(
      'section.ah-block.ah-ticket',
      { 'aria-label': 'Your plan' },
      h(
        'div.ah-tkbody',
        null,
        h('div.ah-tkrow', null, h('span.ah-tkg', null, `GW${g}`), dlEl, h('span.ah-tkx.m-num', null, h('span.m-skel'))),
        h('div.ah-tktitle', null, h('h2.ah-tkhead', null, title)),
      ),
      barNode({ cls: '.ah-pbake' }),
      rest,
      h('div.ah-tkacts', null, action),
      h('div.ah-tklinks'),
    );
  }
  function paintTicket(P, w, M, tk = []) {
    const { S, ctx, dlEl, bringDoor, chipsDoor, inkAt, openWeek, rsBtn, setGw, strip } = V;
    const block = strip.querySelector(':scope > .ah-ticket'),
      waited = S.cardWait;
    S.cardWait = null;
    block?.classList.remove('ah-chip-ready', 'ah-suggestion-failed');
    if (!block || !w) {
      if (waited != null) V.paintWait();
      return;
    }
    const g = w.gw,
      next = P.gws[P.gws.indexOf(g) + 1] ?? null,
      off = !P.editable;
    // (its handler a property, so a repaint drawing the same button keeps the one on screen with the new handler: keptActs)
    const btn = (kind, text, row, onClick) => {
      const b = h(`button.ah-${kind}`, { type: 'button', disabled: off, dataset: { row } }, text);
      b.onclick = onClick ?? null;
      return b;
    };
    // (the last week none: its Set in FPL opened GW A's Week sheet, the header flag's own tap; card audit 2026-11-10)
    // Going on means continuing the recommendation flow, not merely opening another empty week card.
    const onward = next
      ? btn('go', COPY.onToWeek(next), 'tk:next', () => {
          showSuggestion(P, next);
          setGw(next);
        })
      : null;
    // the card's take-back, whatever it offers: the latest transfer this week, your last Show another
    // ("Previous"), else your last edit of any kind, a chip, a lineup, Hits ("Undo"), each exactly as the black tab's Undo
    // did; the left button where the card has nothing else there, a word beside Reset all weeks where it does (owner,
    // 2026-11-05, "why no undo button")
    const who = choosing(ctx, P, g);
    const asked = tappedSuggestion(P, g);
    const refused = P.pins.findLast((p) => Number(p.gw) === g && (p.kind === 'notfor' || (asked && p.fromSuggestion)));
    const swaps = M?.sq ? 0 : w.moves.filter((m) => pinOfMove(P, { ...m, gw: g })).length,
      last = cardUndo(ctx, g);
    // (a transfer Show a transfer drew: its Previous back to the plan's card)
    const best = tk.find((t) => t.matches('.mv.lead')),
      ans = tk.find((t) => t.matches('.ah-ans'));
    // (Show a transfer with none to show, every row gone: the plan's card, no wait and no button that does nothing)
    const none = !best && !!ans && showingAt(P, g) && !!M?.settled && !M.shownOut;
    // (…only where it drew a transfer worse than saving: every Show another turns Show a transfer on, so on a week the plan
    // makes a transfer in, all refusals taken back, the plan's own card kept a Previous that changed nothing; qa-tk80
    // j-card-another GW13)
    const showing = !swaps && !refused && showingAt(P, g) && !none && (!best || !!best.move?.pl?.forced),
      shown = showing && !last;
    // (…and with an older edit's Undo waiting on the week, its Previous beside that Undo: the Undo took Previous's place and
    // the card had no way back to the plan's; owner, 2026-11-09, "why not reset displayed", "fix")
    /** @param {string} row @param {() => unknown} run @param {string} [words] */
    const backButton = (row, run, words = COPY.previous, back = true) =>
      h(
        'button.ah-rsbtn.undo',
        {
          type: 'button',
          disabled: off,
          class: { back },
          dataset: { row },
          onClick: run,
        },
        words,
      );
    const prev =
      showing && last
        ? backButton(`tk:prev:${g}`, () => {
            showTransfer(P, g, false);
            V.schedule();
          })
        : null;
    // (the week's transfers take back their own: "Undo swap" ran a newer edit's Undo where one of the same week stood, a
    // captain's or a lineup's, under the transfer's words; card audit 2026-11-10)
    // (…but a Show another on top of them, a refusal newer than the week's transfers of yours: its Previous first, one
    // suggestion back, then Undo transfer once back at yours; still one button. Owner, 2026-11-12, "how to see previous
    // suggestion")
    const onTop =
      swaps &&
      refused &&
      refused.at >=
        Math.max(
          -Infinity,
          ...P.pins.filter((p) => MOVE_KINDS.has(p.kind) && Number(p.gw) === g).map((p) => p.at ?? 0),
        );
    const undo = onTop
      ? takingBack(() => removeRule(ctx, refused.id))
      : swaps
        ? takingBack(() => undoLastTransfer(ctx, g))
        : (last ??
          (refused
            ? takingBack(() => removeRule(ctx, refused.id))
            : shown
              ? () => {
                  showTransfer(P, g, false);
                  V.schedule();
                }
              : null));
    const undoWords = onTop
      ? COPY.previous
      : swaps
        ? COPY.undoSwaps(swaps)
        : refused || shown
          ? COPY.previous
          : COPY.undoLast;
    // (the solver's answer you asked for with Show suggestion: its Previous back to the week's choice, where no Previous
    // of a refusal or of Show another stands; owner, 2026-11-09, "why no undo button"; beside an edit's Undo, as `prev`:
    // the armband you moved after the tap had no Undo, qa-tk137 pitch-drag)
    const toChoice =
      !swaps && !refused && !prev && !(undo && undoWords === COPY.previous) && asked
        ? backButton(`tk:choice:${g}`, () => {
            showSuggestion(P, g, false);
            showTransfer(P, g, false);
            V.schedule();
          })
        : null;
    const { title, line, left, right, awaitingSuggestion, suggestionFailed, after, offerState } = ticketState(
      V,
      P,
      w,
      M,
      {
        g,
        next,
        off,
        block,
        btn,
        onward,
        who,
        asked,
        refused,
        best,
        ans,
        showing,
      },
    );
    // Keep the week's buttons through repaints so a solve landing cannot take their taps.
    if (S.doors?.g !== g || S.doors.editable !== P.editable) {
      const bring = bringDoor(P, g),
        chips = CHIPS_OFF ? null : chipsDoor(P, g);
      bring.textContent = COPY.bringInPlayer;
      if (chips) chips.textContent = COPY.playAChip;
      S.doors = { g, editable: P.editable, bring, chips };
    }
    const doors = (who && !offerState.current) || inkAt(ctx, P, g) ? null : S.doors;
    const bring = doors?.bring ?? null,
      chips = doors?.chips ?? null;
    if (chips) chips.setAttribute('aria-label', COPY.chipsSaid(g, w.chip ?? null));
    // the week's points with no transfers of yours, struck before its own, as on its tab (renderRail)
    const was = P.bare?.has(g) ? tickWas(w, P.bare.get(g)) : null;
    const held = rsBtn === document.activeElement;
    const sheetHas =
      w.moves.length > 1 ||
      !!M?.sq ||
      !!M?.live ||
      !!M?.notices?.length ||
      !!M?.plans?.some((pl) => !pl.refRow) ||
      !!V.asksHost?.firstChild;
    fill(
      block.querySelector(':scope > .ah-tkbody'),
      // (its tap the Week sheet where that holds what the card doesn't: each of two or more transfers to take back, the
      // week's suggested plans, its notices, your rules, a chip's or a live week's; else no tap: the sheet was its facts
      // line, the header's, over "Roll 0.0", the one thing it counts against (owner 2026-11-10, boards-full 383130 #004))
      h(
        sheetHas ? 'button.ah-tkrow' : 'div.ah-tkrow',
        sheetHas
          ? {
              type: 'button',
              'aria-haspopup': 'dialog',
              'aria-label': COPY.weekTitle(g),
              dataset: { row: 'week', moves: w.moves.map((m) => `${m.out}>${m.in}`).join(' ') },
              onClick: (ev) => openWeek(ev, g),
            }
          : { dataset: { moves: w.moves.map((m) => `${m.out}>${m.in}`).join(' ') } },
        h('span.ah-tkg', null, `GW${g}`),
        dlEl,
        h(
          'span.ah-tkx.m-num',
          null,
          w.hits
            ? h('span.ah-tkf', { title: 'Transfer points deducted' }, `${MINUS}${HIT_COST * w.hits}`)
            : w.ft == null
              ? null
              : h('span.ah-tkf', { title: 'Free transfers left' }, `${freeTransfersLeft(w)}FT`),
          w.bank == null ? null : h('span.ah-tkb', { class: { neg: w.bank < -1e-9 } }, fmt.money(w.bank)),
          was ? h('s.ah-was', { 'aria-hidden': 'true' }, was) : null,
          xpNum(fmt.pts(w.points, 1)),
        ),
      ),
      // (the names whole at full size, as many lines as they take, never cut nor smaller;
      // owner, 2026-11-09, "fix so players font not made smaller", "fix bug so names are displayed")
      h('div.ah-tktitle', null, h('h2.ah-tkhead', null, title)),
      cardRows(line == null ? null : line instanceof Node ? line : lineRow(line)),
    );
    // (Bring in a player beside Compare players where the card has it, the two ways to look at players in one row; else
    // in the row under the buttons; owner, 2026-11-11, "move 'bring in a player' next to 'compare players'")
    fitRows(block);
    const sug = block.querySelector(':scope > .ah-tkbody .ah-tksug');
    block.classList.toggle('ah-awaiting-suggestion', awaitingSuggestion);
    block.classList.toggle('ah-suggestion-failed', suggestionFailed);
    if (bring) bring.disabled = awaitingSuggestion || !P.editable;
    const bringBy = sug ? bring : null;
    if (bringBy) sug.append(bringBy);
    // (…that row under the buttons on every card, the buttons up in its place; owner, 2026-11-11, "raise the button to
    // where compare players was and compare players to the button's place")
    // (a card's one action the whole row, two side by side, the green at the right; none, the row's place kept empty
    // (.ah-tkpad, m-ahead.css) so the card is one height: a half-width button beside an empty half read as broken,
    // owner 2026-11-10, boards-full 383130 #001)
    const both = [left, right].filter(Boolean);
    const acts = block.querySelector(':scope > .ah-tkacts'),
      kids = keptActs(g, both.length ? both : [h('span.ah-tkpad', { 'aria-hidden': 'true' })]);
    if (kids.length !== acts.children.length || kids.some((k, i) => k !== acts.children[i])) fill(acts, ...kids);
    for (const old of block.querySelectorAll(':scope > .ah-tksug')) if (old !== sug) old.remove();
    if (sug) acts.after(sug);
    // every other thing the card does, one row under its two buttons (design_1109a slip): the take-back, Reset all weeks,
    // Bring in a player and Play a chip.
    // (one take-back: a Previous where the card has one, the older edit's Undo then on the card it goes back to; owner,
    // 2026-11-09, "fix bug with multiple buttons of 'previous / undo / reset'")
    // (one take-back, first in the row: where transfers of yours stand on the card, theirs, "Undo transfer", in one tap on
    // every card they stand on (the made card, the wait after it, a suggestion or a save on top of them); the Previous on
    // top of them only took the ask off, to a made card never shown (dynamics D4), with Undo transfer beside it the row
    // ran to two lines and the card grew; owner 2026-11-10)
    const bringLink = !bringBy ? bring : null;
    const previousSuggestion = who?.previous && (() => previousChoice(ctx, who));
    fill(
      block.querySelector(':scope > .ah-tklinks'),
      h(
        'span.ah-tkback',
        null,
        previousSuggestion
          ? backButton(`tk:prev:${g}`, previousSuggestion)
          : who
            ? null
            : [
                toChoice,
                undo && (!toChoice || last) && !prev
                  ? backButton(`tk:undo:${g}`, undo, undoWords, !!onTop || (!swaps && (!!refused || shown)))
                  : null,
                prev,
              ],
        rsBtn,
      ),
      bringLink || chips ? h('span.ah-tkor', null, bringLink, chips) : null,
    );
    if (held) rsBtn.focus({ preventScroll: true });
    V.paintBoard(P, w, after, offerState.current?.candidate.e.adds);
    // (the pitch fitted again to the card as now drawn (fitPitch: keyed by its height, nothing when it is the same): a card
    // that grew with no render after it, a wait card, ran 35 px past the screen; owner, 2026-11-11, "why not fit the screen")
    V.fitPitch();
    // (and the wait's bar placed again, under the "planning…" line this draw made: left where the last draw's line was, it
    // sat at the card's foot; owner, 2026-11-12, "why progress bar not at same place where 'planning..' is")
    V.paintWait();
  }
  return { adviceOf, bindStack: () => bindTicketStack(V), firstCard, fitRows, paintTicket, sizeTitle };
}

/** The card's two buttons as a repaint draws them, each the button this card drew before for the same thing (its row,
 *  class and words), its handler and greyed state the new one's: a tap across a repaint lands on the button it went
 *  down on, a wait card between the two paints too (qa-tk116/117 ticket: Bring in a player rebuilt by a landing solve;
 *  fold tk48, f15-onetap tk49). The buttons drawn kept per week (the card's own element may be drawn anew), the last
 *  few. → the nodes to show */
const ACTS_KEPT = 8,
  ACTS = new Map();
function keptActs(g, kids) {
  if (!ACTS.has(g)) ACTS.set(g, new Map());
  const kept = ACTS.get(g),
    keyOf = (b) => `${b.tagName}|${b.className}|${b.dataset.row ?? ''}|${b.textContent}`;
  return kids.filter(Boolean).map((k) => {
    const key = keyOf(k),
      old = kept.get(key);
    kept.delete(key);
    const use = old ?? k;
    if (old) {
      old.disabled = k.disabled;
      old.onclick = k.onclick;
    }
    kept.set(key, use);
    while (kept.size > ACTS_KEPT) kept.delete(kept.keys().next().value);
    return use;
  });
}
