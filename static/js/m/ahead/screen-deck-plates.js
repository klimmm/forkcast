// Render Ahead choice plates and corner tokens.

import { MINUS, WHY_SHEET, solverWeeks } from './core.js';
import { h, xpGain, shownGain } from '../../ui.js';
import { SQUAD_CHIPS, failedWords, litShown, placeOrder, planBack, planWeeks, rollOnly, takesBack } from './plans.js';
import { COPY, shownDelta } from '../calls.js';
import { nextFts, plPays } from './pieces.js';
import * as E from '../../plan/engine.js';
import { extraWeek, rollingAt } from './presolve.js';
import { PLATE_MIN } from './pitch-layout.js';

/** The best's ticket names (renderDecks' marks after each .x): one move its sale and buy in one .ah-tn; more, its
 *  sellers' .ah-tn ("A, B, C →") and its buys' ("X, Y, Z"), in the moves' order, on one line where they fit, the buys
 *  on the next where they don't (m-ahead.css .multi; owner, 2026-11-03, "why these on different lines"). */
function ticketNames(adds, nm) {
  const list = (ms, part) =>
    ms.flatMap((m, i) => [
      h(
        `span.${part}.x`,
        { dataset: part === 'i' ? { id: m.in, out: m.out } : { id: m.out } },
        nm(part === 'i' ? m.in : m.out),
      ),
      i < ms.length - 1 ? h('span.c', null, ',') : null,
    ]);
  if (adds.length === 1) return [h('span.ah-tn', null, ...list(adds, 'o'), ' → ', ...list(adds, 'i'))];
  return [h('span.ah-tn', null, ...list(adds, 'o'), ' →'), h('span.ah-tn', null, ...list(adds, 'i'))];
}

export function deckPlates(V, { openPlace, takeFrom }) {
  /** The weeks a choice's number counts. */
  const spanOf = (P, g, pl) => pl.cmp?.gws.length || solverWeeks(P, g, P.gws).length;
  /** A named plate (litOf, placeFirst; m-ahead.css .ah-sp; design_marks/design.md §1): one flat line in the row gap
   *  over the player it would replace (`c` his card's box, a plan's span of its sellers in one row; a sub's under his
   *  label: labelWalls), `tabH` tall at the most (less where the turf over him, `up`, holds less: never under PLATE_MIN
   *  but for its number alone, `o.only`), its target the free turf over it. It names who comes in (never a shirt,
   *  shortened only as the cards' are: owner, 2026-10-25) and his gain vs rolling (blue with "xP": numParts), or its
   *  number alone where its name has no room; a quiet one that gains nothing is a small chip (.loss, owner,
   *  2026-10-26). The best (`L.best`) is ink (a plan's one plate names its row's buys, `o.buys`, in its sellers' order,
   *  and "Rice & 2 more", `o.shown`); a plan's other seller in another row gets his buy's name alone (`o.tag`); any
   *  other is a quiet green plate: litOf's, or his place's first choice (`L.first`: "planning…" in its number's place
   *  while the week checks, never a clock); your own buy's is his take-back (`back`), "Gabriel +0.8", a Remove his name
   *  alone (.bare). No take on any plate (owner, 2026-10-25): its body opens his place, whose headers take. → its
   *  element */
  function swapPlate(P, g, d, { e, best, first }, c, up, tabH, o = {}) {
    const { S, openPlanWhy, plNumSaid, planKey, planSaid, plansVs } = V;
    const nm = P.L.name,
      pl = e.pl,
      s = pl ? planSaid(P, g, pl) : null;
    // (a Remove of yours, its name and no number, never its number alone: as short as the turf too)
    const th = Math.max(o.only || !pl ? Math.min(up, PLATE_MIN) : PLATE_MIN, Math.min(c.bench ? tabH - 2 : tabH, up));
    // (a sentence's plate opens its plan's own sheet, its why and its one take: its first move isn't this place's)
    const open = () => (o.line && pl ? openPlanWhy(P, g, pl) : openPlace(d.a));
    const buys = o.buys ?? (o.tag != null ? [e.inId] : [e.inId, ...e.pair.map((q) => q.in)]),
      sellers = o.sellers ?? [d.a, ...e.pair.map((q) => q.out)],
      shown = o.shown ?? [e.inId];
    // (a first choice: its number once the week settles, else "planning…", or why it can't be checked: as his place's
    // header; a Remove of yours: its name alone once the week settles)
    const ready = !!pl && pl.state === 'ready' && (!first || !!S.M?.settled);
    const v = ready
      ? numParts(g, pl)
      : !pl
        ? S.M?.settled
          ? null
          : COPY.waitShort
        : pl.state === 'failed'
          ? failedWords(P, pl).head
          : COPY.waitShort;
    // (your own buy's plate: his take-back, naming the player you sold (owner, 2026-10-26); ink where it is the week's
    // best, weekBest: owner, 2026-10-28)
    const back = d.mine && takesBack(e);
    // a quiet plate whose number gains nothing as shown (a loss, or 0.0: shownGain) is its number alone, a small chip,
    // whatever its room, so its shape tells it from a gain's named plate (owner, 2026-10-26; DECISION.md H): never the
    // best, a tag, your own buy's take-back or one still checking; VoiceOver still says who and what (`said`)
    const loss = !best && o.tag == null && !back && ready && !shownGain(pl.cmp.delta);
    const num = ready ? plNumSaid(P, pl) : v,
      places = COPY.placeSaid(nm(d.a), d.entries.length, null);
    const moves = back
      ? [COPY.keepSoldSaid(nm(e.inId), nm(d.a))]
      : sellers.map((a, i) => COPY.moveSaid(nm(a), nm(buys[i])));
    // (beside a chip's token, the week's best: "Best move this week", litOf `chip`)
    const move = !!S.M?.lit?.chip;
    // (a first choice says what his place holds: "none better than rolling" (in a week of yours "than your plan":
    // plansVs) where none gains; a move you removed or one the 2026-10-18 bars hold back says so, as its note)
    const none =
      !!first &&
      !back &&
      ready &&
      !d.entries.some((x) => x.pl?.state === 'ready' && (plPays(x.pl) || x.pl.cmp.delta > 0.05));
    const why = first && ready && pl.removed ? `, ${COPY.removedByYou}` : '';
    const said =
      o.tag != null
        ? `${COPY.partSaid(
            moves[0],
            e.adds.filter((m) => Number(m.in) !== e.inId).map((m) => COPY.moveSaid(nm(m.out), nm(m.in))),
            move,
          )}. ${places}`
        : back && !best
          ? `${moves[0]}${v == null ? '' : `, ${num}`}${why}. ${places}`
          : best
            ? `${COPY.bestSaid(moves, num, move)}. ${o.line && WHY_SHEET ? COPY.showsWhy : places}`
            : `${moves.join('; ')}, ${num}${why}. ${!first ? places : !ready ? placeLabel(P, d) : none ? COPY.placeNoneSaid(nm(d.a), d.entries.length, plansVs(P, g)) : places}`;
    const body = h(
      'button.ah-spb',
      {
        type: 'button',
        'aria-haspopup': 'dialog',
        'aria-label': `${said}${o.line?.back ? `, ${o.line.back}` : ''}`,
        onClick: open,
      },
      // (a multi-move best's sentence, every move named in its road's order)
      o.line
        ? [
            ...o.line.map((x, i) => h('span.ah-spn', { 'aria-hidden': 'true' }, x, i < o.line.length - 1 ? ',' : null)),
            o.line.back ? h('span.ah-spn', { 'aria-hidden': 'true' }, o.line.back) : null,
          ]
        : shown.map((id, i) => [
            i ? h('span.ah-spj', { 'aria-hidden': 'true' }, ' + ') : null,
            h('span.ah-spn', { 'aria-hidden': 'true' }, nm(id)),
          ]),
      !o.line && shown.length < buys.length
        ? h('span.ah-spm', { 'aria-hidden': 'true' }, COPY.planMore(buys.length - shown.length))
        : null,
      // (a tag shows his plan's number only where his name has no room: .only)
      v == null ? null : h('span.ah-spv.m-num', { 'aria-hidden': 'true', class: { wait: !ready } }, v),
    );
    const plate = h(
      'div.ah-sp',
      {
        // (a sub's by data-bench, never a class: app.css .bench is the desktop bench's panel)
        class: {
          best,
          alt: !best,
          first: !!first,
          part: o.tag != null,
          line: !!o.line,
          pays: ready && s.pays,
          only: !!o.only || loss,
          loss,
          back,
          bare: v == null,
        },
        dataset: {
          row: `deck:${d.a}`,
          deck: d.a,
          ...(pl ? { plan: planKey(g, pl) } : {}),
          in: e.inId,
          ...(c.bench ? { bench: '' } : {}),
        },
        // (a number alone in less than a plate's least height: its type no taller than the turf, never onto his card)
        style: {
          left: `${c.x}px`,
          top: `${c.y - th}px`,
          height: `${th}px`,
          '--up': `${Math.max(0, up - th)}px`,
          ...(th < PLATE_MIN ? { fontSize: `${th - 1}px` } : {}),
        },
        // the free turf over it (its ::before) opens his place too
        onClick: (ev) => {
          if (ev.target === plate) open();
        },
      },
      body,
    );
    return plate;
  }
  /** What a player's place holds, said (a first choice's plate while the week checks: COPY.placeSaid), its best never a
   *  move you took off this session (as litOf). */
  const placeLabel = (P, d) => {
    const { plNumSaid } = V;
    // (in the order his place deals them: placeOrder)
    const nm = P.L.name,
      best = placeOrder(d.entries).find((x) => !x.back && x.pl?.state === 'ready');
    return COPY.placeSaid(nm(d.a), d.entries.length, best && `${nm(best.inId)}, ${plNumSaid(P, best.pl)}`);
  };
  /** The week's status beside the goal (owner, 2026-10-26: the strip): what the week line's first line says, said once,
   *  on the pitch: "Rolling" (emptyHead: "Rolling is best" once settled with nothing better, "Rolling ✓" under your
   *  Roll), "2 transfers −4 +3.8", "Free Hit +4.3", GW A's lineup notice under the words of any (renderLine); yours
   *  green. Its number is the week line's (vs rolling everywhere), "planning…" under its words while it solves (never a
   *  clock: waitClock), a number kept on its word where the words wrap. A tap opens the Week sheet, as the strip does
   *  (under your Roll at Your rules, where its Remove is). Its words are said here alone, the strip's label its facts
   *  (VoiceOver hears the week once). Never given way for room (renderDecks), though the lineup notice under its words
   *  gives way first. renderLine's words (S.status). → node | null */
  // The status is the bar's first line, inside its one door, never a label on the pitch of its own (owner, 2026-10-29):
  // one door to the Week sheet, one look; the pitch's left corner keeps the black best alone, so nothing there moves on
  // a GW switch. "Rolling is best" is the corner's (tokensOf, 2026-10-30), the bar says "Rolling"
  function statusLine(st) {
    const { gainOf, hitTag } = V;
    if (!st) return null;
    return h(
      'span.ah-bt.ah-bst',
      { class: { done: st.mine }, 'aria-hidden': 'true', dataset: { row: `tok:week:${st.g}` } },
      // (dashed while an edit is checked: m-pending)
      h(
        'span.ah-tl',
        { class: { 'm-pending': st.ap } },
        typeof st.one === 'string' ? st.one.replace(/(\d) /g, '$1\u00a0') : st.one,
      ),
      st.wait ? h('small.ah-tw', null, COPY.waitShort) : null,
      // (the week's number: gainOf, blue with "xP", shimmering while an edit is checked; −4 before it)
      st.hits || (st.gain && !st.wait)
        ? h('span.ah-tnum', null, hitTag(st.hits), st.gain && !st.wait ? gainOf(st.gain, st.ap) : null)
        : null,
    );
  }
  /** The week's own choices beside the goal (top-left; m-ahead.css .ah-tok): the week's status (statusTok), a Bench
   *  Boost or Triple Captain alone with its number (owner, 2026-10-23; no Wildcard or Free Hit pill: owner, 2026-10-27,
   *  decksOf), a Roll that takes yours back ("instead of Free Hit"): each its body alone, its Why sheet, whose Play or
   *  Take takes it, never ink (owner, 2026-10-26); while one solves, "planning…" under its words and no number (never a
   *  clock: waitClock).
   *  First, above them all, the week's best move while one beats your plan or rolling (litOf `move`; `lead` its places
   *  in its plate's top-most row: topRow), ink, its plate's first buy and its number, "Evanilson +1.6", a plan's too,
   *  "Tavernier +3.8" (its ink says it is the best, its plate names the plan whole; owner, 2026-10-26), VoiceOver the
   *  move whole. A tap takes it, as its place's Swap does (takeFrom: toast with Undo, the buy flying in from the
   *  token), his place skipped (owner, 2026-10-26); a week you can't change or a move still checked opens his place. */
  function tokensOf(
    P,
    w,
    toks,
    lit = /** @type {Map<number, unknown> & {move?: {state: string}}} */ (new Map()),
    lead = null,
    M = null,
  ) {
    const { frozenAt, openPlanWhy, openWeek, plNumSaid, planKey, planSaid } = V;
    const g = w.gw,
      out = [];
    // (a plan's too, its buys and number on one line, "Tavernier, Evanilson +1.0 Swap", the names shortened before
    // anything else gives way, its word off where even that leaves no room: renderDecks' fits; owner, 2026-10-30: the
    // sentence never fits whole in the 149 px beside the goal)
    const mv = lit.move,
      top = mv && lead?.[0]?.L.e.pl === mv ? lead : null;
    /** A move's token: its place `a`'s entry e of choice pl, the best's ink (.mv) or the runner-up's white (.nx). */
    // a press on a token's "Swap" (.ah-tgo): a key's or a screen reader's too (no point: detail 0); a tap at or right of
    // the word's left edge
    const onSwap = (ev) => {
      const go = ev.currentTarget.querySelector('.ah-tgo');
      if (!go || !ev.detail) return true;
      const r = go.getBoundingClientRect();
      return ev.clientX >= r.left - 4;
    };
    const moveTok = (e, a, pl, best) => {
      const nm = P.L.name;
      // (the take-back of a transfer of yours "Keep Gabriel, not Hill": weekBest)
      const moves = takesBack(e)
        ? [COPY.keepSoldSaid(nm(e.inId), nm(a))]
        : e.adds.map((m) => COPY.moveSaid(nm(m.out), nm(m.in)));
      const swap = pl.state === 'ready' && !frozenAt(P, g),
        said = (best ? COPY.bestSaid : COPY.nextSaid)(moves, plNumSaid(P, pl), true);
      // (the best's first buy, its ✕ refusing it: renderDecks' notBadge; of several moves the first, the one refused
      // ahead: presolve.refusalRoads' lead)
      const one = best && swap && e.adds.length && !takesBack(e) ? e.adds[0] : null;
      const close = pl.cmp?.label === 'coin',
        span = spanOf(P, g, pl);
      return h(
        best ? 'button.ah-tok.mv' : 'button.ah-tok.nx',
        {
          type: 'button',
          class: { lead: best, tix: !!one, multi: !!one && e.adds.length > 1, close: !!one && close },
          'aria-haspopup': swap ? null : 'dialog',
          dataset: {
            row: `tok:${best ? 'best' : 'next'}:${g}`,
            deck: a,
            ...(best ? { best: planKey(g, pl) } : {}),
            ...(one ? { notOut: one.out, notIn: one.in } : {}),
            ...(swap ? { add: `plan:${planKey(g, pl)}` } : {}),
            ...(!takesBack(e) && e.adds.length === 1 ? { buy: nm(e.adds[0].in) } : {}),
          },
          // (its verb first where it takes, as drawn: "Swap. Best move this week: …")
          'aria-label': swap ? COPY.bestSwapSaid(said) : `${said}, ${COPY.showsChoices}`,
          // (its "Swap" takes; a tap on its words opens his place, the move among his choices: review 7, 2026-11-02,
          // feedforward, reversing the owner's 2026-10-26 whole-token take. By where the tap lands, the token's whole
          // box its target (::before); a key or a screen reader's press, no point, takes, as its label says)
          onClick: (ev) => (swap && onSwap(ev) ? takeFrom(ev, P, g, pl, ev.currentTarget, a, e.inId) : openPlace(a)),
        },
        // (one move its sale and buy, "Murillo → Hill": review 7, 2026-11-02, the net result, not one leg; reversing the
        // owner's 2026-10-26 buy alone; several their buys. The best's, in the band over the pitch, each name with its ✕:
        // renderDecks)
        // (the best's, in the band: one move "Gabriel → N.Williams"; more, its sellers first, then its buys, each
        // comma-separated, on one line where they fit, else "Ajer, Van Hecke, Havertz →" over "N.Williams, Murillo, Evanilson" (owner,
        // 2026-11-03, "sold players go first and comma-separated, then comma separated bought"); a mark after every
        // name: .x, renderDecks, a buy's naming its seller, data-out)
        best ? h('small.ah-tlead', { 'aria-hidden': 'true' }, COPY.answerMove) : null,
        h(
          'span.ah-tl',
          { 'aria-hidden': 'true' },
          one
            ? ticketNames(e.adds, nm)
            : (takesBack(e) || !e.adds.length
                ? [nm(e.inId)]
                : e.adds.length === 1
                  ? [`${nm(e.adds[0].out)} → ${nm(e.adds[0].in)}`]
                  : e.adds.map((m) => nm(m.in))
              ).map((t, i, all) => h('span.ah-tn', null, `${t}${i < all.length - 1 ? ',' : ''}`)),
        ),
        // (its number as its plate's: numParts)
        // (its number's scope, the window it counts, "+2.0 xP · 4 GW"; "Close call" where the solver's count of it is inside
        // the forecast's noise (counted's label 'coin'), its Swap outlined: owner, 2026-11-03, design_1103b "Number
        // scope + close call": Saffer, Johnson, Duke, Johnson's Elements of Choice; the lit move stays the solver's)
        h(
          'span.ah-tnum.m-num',
          { 'aria-hidden': 'true' },
          one && close ? h('small.ah-tclose', null, COPY.closeCall) : null,
          numParts(g, pl),
          one ? h('small.ah-tgw', null, COPY.overGws(span)) : null,
        ),
        // its take's word where its tap takes (owner, 2026-10-28: one act, one word, one look): "Swap" in the mint of
        // its place's best header, a keep-back "Keep"; none where it opens his place
        swap
          ? h(
              `span.ah-tgo.m-swap${best ? '.best' : ''}`,
              { 'aria-hidden': 'true' },
              takesBack(e) ? COPY.placeKeep : COPY.placeSwap,
            )
          : null,
      );
    };
    if (top) {
      // (the ticket's buttons act through it: screen-ticket.js)
      const t = moveTok(top[0].L.e, top[0].d.a, mv, true);
      t.move = { e: top[0].L.e, pl: mv };
      t.take = (ev) => takeFrom(ev, P, g, mv, ev.currentTarget, top[0].d.a, top[0].L.e.inId);
      out.push(t);
    }
    // (the strip answers in every week you can change, at one height: no move of Forkcast's there, it says to save the free
    // transfer and what that makes next week; your transfers with nothing to add, that there is nothing more; owner,
    // 2026-11-05, design_1105b A: "can't tell if thre any transfer suiggestions or suggestion is to roll")
    else if (M && !M.sq && !M.live && !V.S.wait && P.editable && !frozenAt(P, g) && !rollingAt(P, g)) {
      // (your transfers leaving free ones: the save of those left, as a week with none of yours says it; owner,
      // 2026-11-10, "when i buy player when one transfer left and i ask suggestion")
      const done = !!w.moves.length && extraWeek(P, g),
        nx = done ? null : nextFts(P, w);
      out.push(
        h(
          'button.ah-tok.st.best.ah-ans',
          { type: 'button', dataset: { row: `tok:ans:${g}` }, onClick: (ev) => openWeek(ev, g) },
          h('span.ah-tl', null, done ? COPY.answerDone : COPY.answerSave(Math.max(1, (w.ft ?? 1) - (w.used ?? 0)))),
          nx != null ? h('small.ah-tw', null, COPY.rollKeepsCard(nx, g + 1)) : null,
        ),
      );
    }
    // (none beside it: each is its place's plate already; owner, 2026-11-02, "stop dublicating black and other pills on
    // pich", reversing 2026-10-29's two moves in the corner)
    // (the week's status is on the bar's first line: statusLine)
    for (const pl of toks) {
      // what its take takes back of yours, under its words: never a transfer of yours taken back unsaid
      const s = planSaid(P, g, pl),
        key = planKey(g, pl),
        { lost } = planBack(P, g, pl);
      const said = lost && !pl.refRow;
      // the Roll of a week you roll (no take: rollOnly; owner, 2026-10-22): the week's status says it, "Rolling" or
      // "Rolling is best" once settled with no best (statusTok); its Why sheet is the Week sheet's row's
      if (rollOnly(pl)) continue;
      // no take on any token, a chip the week's best too, never ink: its body opens its Why sheet, whose Play or Take
      // takes it (owner, 2026-10-26; as the plates: a tap opens, the take is inside)
      const what =
        planWeeks(P, { ...pl.choice, moves: [], hits: {} }, g, false).find(([x]) => x === g)?.[1] ??
        COPY.planRoll(null);
      out.push(
        h(
          'span.ah-tok.two',
          { class: { pays: s.pays, wait: !!s.wait }, dataset: { plan: key } },
          h(
            'button.ah-tbody',
            {
              type: 'button',
              disabled: !!s.wait,
              dataset: { row: `tok:${key}` },
              'aria-label': `${s.label}; ${WHY_SHEET ? 'shows why' : COPY.showsWeek}`,
              onClick: () => openPlanWhy(P, g, pl),
            },
            // its words and number on one line (number blue with "xP": ui.js xpGain), what it takes back or "planning…"
            // under both across the token's whole width (owner, 2026-10-26: not three lines); never a clock in its
            // number's slot: waitClock
            h('span', null, what),
            s.wait || pl.refRow ? null : xpGain(shownDelta(pl.cmp), 'span.ah-tnum.m-num'),
            said ? h('small.ah-tw', null, COPY.planInsteadOf(lost)) : null,
            pl.state === 'solving' ? h('small.ah-tw', null, COPY.waitShort) : null,
          ),
        ),
      );
    }
    return out;
  }
  /** A choice's number on the pitch (a plate's, a place's header): a Bench Boost or Triple Captain it plays too ("BB":
   *  its one tap plays it) and the −4 it takes, each a small mark before the number; the number is forecast points,
   *  blue with "xP" (ui.js xpGain; owner, 2026-10-22: sign = direction, never green). */
  const numParts = (g, pl) => {
    const chip = SQUAD_CHIPS.has(pl.choice.chips?.[g]) ? null : pl.choice.chips?.[g],
      hit = pl.hits?.[g] ?? 0;
    return [
      chip ? h('small.ah-dchip', null, chip.toUpperCase()) : null,
      hit ? h('small.ah-dhit.m-hit', null, `${MINUS}${E.HIT_COST * hit}`) : null,
      xpGain(shownDelta(pl.cmp)),
    ];
  };
  /** The Week sheet's green follows the pitch as just drawn (owner, 2026-10-25: "Follow the pitch"): the week's `shown`
   *  is recomputed from the places drawn (litShown: `D.drawn`) and, where that changed it, the open sheet of that week
   *  redrawn. */
  function sheetFollows(P, w, M) {
    const { S, drawWeek } = V;
    const shown = litShown(P, w, M, M.decks, M.toks, M.lit);
    if (shown.size === M.shown.size && [...shown].every((pl) => M.shown.has(pl))) return;
    M.shown = shown;
    if (S.week?.g === w.gw) drawWeek(P, w, M);
  }
  return { sheetFollows, spanOf, swapPlate, placeLabel, statusLine, tokensOf, numParts };
}
