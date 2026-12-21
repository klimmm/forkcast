// Choose and build the Ahead ticket’s state, including its actions and diagnostics.

import { chipName, fmt, h, plural } from '../../ui.js';
import { COPY, shownDelta } from '../calls.js';
import { placedAt, placedDone, purchaseOffer, stopChoosing, suggestPurchase } from './buys.js';
import { importedMoves, solverWeeks, viewOfRoadWeek, weekOf } from './core.js';
import { showDiagnostics } from './diagnostics.js';
import { veto } from './edits.js';
import { chipGain, squadWeek } from './pieces.js';
import { forkRead } from './plans/forks.js';
import { planBack } from './plans/lit.js';
import {
  cardGain,
  extraWeek,
  forecastGain,
  owedAt,
  owedRoad,
  presolveSwap,
  refusalRoads,
  sameWindow,
  showSuggestion,
  showTransfer,
  swapForecast,
  tookOf,
  tookSaid,
} from './presolve.js';
import {
  cardGainNumber,
  comparePick,
  lineRow,
  moveLine,
  movesTitle,
  movesWords,
  objectiveScore,
} from './screen-ticket-content.js';

/** GW w's team with transfers `ms` made, each buy in his seller's place: the pitch while their solve is out (owner,
 *  2026-11-08: "suggestions not highlighting on pitch"), and a bring-in landing (placedAt). */
const inPlaces = (w, ms) => {
  const swap = (x) => ms.find((m) => Number(m.out) === Number(x))?.in ?? x;
  return { ...w, xi: w.xi.map(swap), bench: w.bench.map(swap) };
};
export function ticketState(V, P, w, M, { g, next, off, block, btn, onward, who, asked, refused, best, ans, showing }) {
  const { S, ctx, inkAt } = V;
  let after = null;
  let title,
    line = null,
    left = null,
    right = null,
    awaitingSuggestion = false,
    suggestionFailed = false,
    diagnosticComparison = null;
  // The card is one of a few states, each drawn one way on every team and week (owner, 2026-11-10, "make sure that
  // transfer cards have a few unified states"; design_1109b review.md):
  //   opening   nothing of yours, not asked: "No transfer made"; Show suggestion | –
  //   wait      asked, its answer not in: your green line, "planning…"; no buttons (their places kept)
  //   offer     asked, the solver's one transfer with its number: your green line, "Out → In"; Show another | Transfer
  //   no move   asked, the solver adds no transfer: one shared "No [additional] transfer suggested" card
  //   made      a transfer of yours, nothing asked: your green line, its number; Show suggestion first, then
  //             On to GW<next> once that request finds no additional transfer
  //   choosing  Bring in a player: choose a sale on the pitch or request a preview with the buy fixed
  // plus a chip's week and a week under way. Two button places on every card, the green one at the right, an empty
  // place kept (the card one height); Compare players under the line where the card has one out and one in; the
  // take-backs, Reset all weeks and Bring in a player in the links row; nothing of the week bar inside the card (the
  // free transfers and bank are the header's alone; card audit 2026-11-10).
  const placed = P.healing && !w.moves.length ? placedAt(g) : null;
  if (!placed) placedDone();
  const yours = M?.sq ? [] : placed ? [placed] : w.moves;
  const imported = importedMoves(P, g);
  const displayedMoves = [...imported, ...yours];
  const chipSquad = squadWeek(w);
  // (your transfers of the week, one look on every card of it: a small green line above the title, names alone; owner,
  // 2026-11-09, "whe de cyper-uskovic designed differerntly on different cardss", "remove this 'made' crap")
  const withMine = (t) =>
    displayedMoves.length
      ? [
          h('span.ah-tkmine', null, displayedMoves.map((m) => `${P.L.name(m.out)} → ${P.L.name(m.in)}`).join(', ')),
          h('span.ah-tkdecision', null, t),
        ]
      : t;
  // (any two players compared, the one look in the body under the line: the card's one transfer's two, else any two
  // you pick (comparePick); owner, 2026-11-09, "fix so show suggestion and compare players switch places", "fix missing
  // compare player"; 2026-11-10: kept on the opening, wait and save cards, where it compares any two)
  const withCompare = (row, one = null) =>
    h(
      'div',
      null,
      row == null ? null : row instanceof Node ? row : lineRow(row),
      h(
        'div.ah-tksug',
        null,
        one
          ? h(
              'button.ah-rsbtn',
              {
                type: 'button',
                dataset: { row: `tk:vs:${g}` },
                onClick: () => ctx.openSheet('player', Number(one.out), { gw: g, vs: one.in }),
              },
              COPY.comparePlayers,
            )
          : h(
              'button.ah-rsbtn',
              { type: 'button', dataset: { row: `tk:compare:${g}` }, onClick: () => comparePick(ctx, P, g) },
              COPY.comparePlayers,
            ),
      ),
    );
  const askLeft = (
    row = `tok:suggest:${g}`,
    ask = () => {
      showSuggestion(P, g);
      V.schedule();
    },
  ) => btn('alt', COPY.showSuggestion, row, ask);
  // (a week your transfers leave short of money, owedAt; and the solver's next move on top of yours: one transfer, none
  // of yours taken back, no chip; owner, 2026-11-09)
  const short = !M?.sq && !placed && owedAt(P, w);
  const moreAvail =
    !!best &&
    !M?.sq &&
    !!w.moves.length &&
    best.move.e.adds.length >= 1 &&
    !best.move.e.taken.length &&
    !best.move.e.chipNow;
  const owes = !!best && short && asked;
  // (your transfers leave free ones (extraWeek): Show suggestion stays yours to tap, its answer the save of those left
  // where the solver adds none; owner, 2026-11-10, "when i buy player when one transfer left and i ask suggestion")
  const freeLeft = !M?.sq && !placed && !!w.moves.length && !extraWeek(P, g);
  // A refusal can open the suggestion before a transfer is made. Once a transfer is accepted,
  // the retained refusal still constrains future suggestions, but only a new request opens the card.
  const wanted = asked || showing || (!!refused && !w.moves.length);
  const offerable = !!best && !placed && (!w.moves.length ? wanted : owes || (moreAvail && asked));
  // (its answer still on its way: a solve of the week out, its choices not settled, its next row or its pay-back to come)
  // (…and the solver's answer to your ask not in yet: the week's own road (refusalRoads' root, or a short week's way to
  // pay it back, owedRoad), read only: a Save card drawn from before the ask flashed up live before the suggestion
  // landed; review 1c, design_1109b capture: 41 and 43 GW12)
  // (…or come back without one: a solve that failed or found no plan (forkRead 'error' | 'infeasible') answers the ask
  // too; else the card waited on "planning…" for good; card-audit 1110 load repro, 383130 GW13 after a Reset)
  const answerRoad = () =>
    short ? owedRoad(ctx, P, g, { peek: true }) : refusalRoads(ctx, P, g, { peek: true, depth: 0 })[0];
  const answer = wanted && !best ? answerRoad() : null;
  const result = answer?.key && answer.road == null ? forkRead(answer.key) : null;
  const failed = result === 'error' || result === 'infeasible' ? result : null;
  const unanswered = asked && !best && answer?.road == null && !failed;
  const solving = !failed && (!!S.wait || (!!M && !M.settled) || !!M?.shownOut || !!M?.all?.owedOut || unanswered);
  // The deck can omit its answer marker for a week the user has rolled.
  const saveAnswered = !!ans || (asked && !best && !solving && !short && answer?.road != null);

  const wait = () => {
    // (the strip's wait line and the greyed pitch follow it: paintWait's waitNow; at once only while your ask's answer
    // isn't in, a tap's landing (its swap solved ahead, the later weeks filling ~0.4 s) after the usual second: owner,
    // 2026-11-12, "why when i press transfer it greys out and plan if it already solved this")
    S.cardWait = g;
    S.cardAsk = !!(who?.pending || unanswered);
    title = withMine('');
    // (no buttons while it plans, their places kept: the greyed Show another | Swap promised a suggestion where a made or
    // a save card came; card audit 2026-11-10)
    line = withCompare(COPY.waitShort);
    awaitingSuggestion = true;
  };
  const opening = () => {
    title = imported.length ? withMine('') : COPY.noTransferMade;
    line = withCompare(null);
    left = askLeft();
  };
  // Keep an accepted offer's displayed decision value stable. Older in-memory takes only have `before`, so retain
  // their forecast-difference fallback until the page is reloaded.
  const yoursLine = () => {
    if (placed) return null;
    const took = tookOf(P, w),
      from = solverWeeks(P, g, P.gws),
      r = V.weekRoll(P, w);
    if (took?.said) {
      const pts = took.said.pts ?? forecastGain(from, took.said.before, P.weeks);
      const rounds = took.said.rounds ?? from.length;
      return pts == null
        ? null
        : moveLine(ctx, pts, !!took.forced, rounds, took.said.vs, true, took.said.displayPts ?? pts, null, {
            objective: objectiveScore(took.cmp),
          });
    }
    const tabs =
      !from.some((x) => x > g && weekOf(P, x)?.moves.length) && P.bare
        ? forecastGain(from, [...P.bare.values()], P.weeks)
        : null;
    if (tabs != null) return moveLine(ctx, tabs, !!took?.forced, from.length, COPY.planVs(false), true, tabs);
    const win = r?.shown != null && r.counted ? sameWindow(...r.counted, g) : 0;
    const forecast = r?.pts ?? r;
    const pts = win ? r.shown : forecast?.delta;
    return pts == null
      ? null
      : moveLine(ctx, pts, !!took?.forced, win || forecast.gws.length, COPY.planVsRoll, true, pts, null, {
          objective: win ? objectiveScore(r) : null,
        });
  };
  const noTransferAnswer = () => {
    title = withMine(COPY.noTransferSuggested(yours.length));
    const mine = yours.length ? yoursLine() : null;
    line = withCompare(
      mine ?? ans?.querySelector('.ah-tw')?.textContent ?? null,
      mine && yours.length === 1 ? yours[0] : null,
    );
    right = onward;
  };
  const made = () => {
    if (asked) noTransferAnswer();
    else {
      title = withMine('');
      line = withCompare(yoursLine(), yours.length === 1 ? yours[0] : null);
      if (P.editable) left = askLeft();
    }
    if (placed) after = inPlaces(w, [placed]);
  };
  const showFailure = (reason) => {
    suggestionFailed = true;
    const inf = reason === 'infeasible';
    if (yours.length) made();
    else {
      title = withMine(inf ? COPY.noPlan(g) : '');
      right = onward;
    }
    line = withCompare(
      inf ? (yours.length ? COPY.infeasible(g) : COPY.unchanged) : COPY.unfinished,
      yours.length === 1 ? yours[0] : null,
    );
  };
  const constrained = purchaseOffer(ctx, P, who);
  const offerState = { current: null };
  const offer = (result) => {
    offerState.current = result;
    const {
      candidate: { e, pl },
      pts,
      displayPts,
      rounds,
      vs,
      fallback,
      notice,
      another,
      take,
      exhausted,
    } = result;
    const moves = e.adds,
      own = pl.road?.weeks?.find((x) => Number(x.gw) === g);
    after = result.preview ?? (own ? viewOfRoadWeek(own, P.L) : null) ?? (moves.length ? inPlaces(w, moves) : null);
    diagnosticComparison = { gain: pts, rounds, vs };
    const alternatives =
      moves.length < 2 || who
        ? null
        : () =>
            (M?.plans ?? []).flatMap((single) => {
              if (single.state !== 'ready' || single.refRow || Object.keys(single.choice.chips ?? {}).length) return [];
              const { adds, taken } = planBack(P, g, single);
              const [move] = adds;
              if (adds.length !== 1 || taken.length || !moves.some((m) => m.out === move.out && m.in === move.in))
                return [];
              return [
                h(
                  'p',
                  null,
                  h(
                    'button.ah-rsbtn',
                    {
                      type: 'button',
                      onClick: () => V.weekSheet(g, move.out, V.planKey(g, single)),
                    },
                    `${movesWords(P, adds)} only`,
                  ),
                  ' ',
                  cardGainNumber(shownDelta(single.cmp)),
                ),
              ];
            });
    const points = result.decision ? displayPts : pts;
    const besideTransfer = moves.length > 0 && pts != null && points != null;
    const gain =
      pts == null
        ? lineRow(COPY.vsNext(rounds, vs), '…')
        : moveLine(ctx, pts, pl.forced || pts < 0, rounds, vs, !!result.decision, points, alternatives, {
            objective: objectiveScore(pl.cmp),
            besideTransfer,
          });
    title = withMine(
      moves.length ? movesTitle(ctx, P, g, moves, !off && !inkAt(ctx, P, g), besideTransfer ? gain : null) : fallback,
    );
    const status = notice ? h('p.ah-tkline', { role: 'status' }, h('span.ah-tkl', null, notice)) : null;
    line = withCompare(besideTransfer ? status : gain, moves.length === 1 ? moves[0] : null);
    if (!besideTransfer && status) gain.after(status);
    left = another ? btn('alt', COPY.showAnother, `tok:not:${g}`, another) : null;
    if (left && exhausted) left.disabled = true;
    right = btn('go', COPY.swap, `tok:best:${g}`, take);
  };
  const weekOffer = () => {
    const { e, pl } = best.move;
    clearTimeout(S.swapAsk);
    // (asked the moment the card is drawn, never after the week's other solves: the refusal walk's asks ahead spent your
    // tap's 6 first and the card had no number; its move is the lit one, which the week settled on; design_1109b)
    S.swapAsk = setTimeout(() => presolveSwap(ctx, P, g, pl));
    const { preview } = swapForecast(ctx, P, g, pl);
    const pts = cardGain(ctx, P, g, pl),
      rounds = pl.cmp?.gws.length || solverWeeks(P, g, P.gws).length;
    const displayPts = shownDelta(pl.cmp);
    const ms = e.adds,
      vs = COPY.planVs(true);
    const not = best.dataset.notIn
      ? { gw: g, moves: ms, out: Number(best.dataset.notOut), in: Number(best.dataset.notIn) }
      : null;
    return {
      candidate: best.move,
      preview,
      pts,
      displayPts,
      rounds,
      vs,
      decision: true,
      fallback: best.querySelector('.ah-tl').textContent,
      another:
        not &&
        (() => {
          showTransfer(P, g);
          veto(ctx, not, { scope: 'pair' });
        }),
      take: (ev) => {
        // The accepted answer is complete. The made card starts a fresh choice so Show suggestion asks what to do
        // next in this GW instead of inheriting the request that produced this transfer.
        showSuggestion(P, g, false);
        showTransfer(P, g, false);
        const result = best.querySelector('.ah-tgo') ? best.take(ev) : best.click();
        tookSaid(g, { pts, displayPts, rounds, vs, decision: true });
        return result;
      },
    };
  };

  if (who?.kind === 'sub') {
    title = COPY.subWho(P.L.name(who.id), w.bench.includes(who.id));
    line = lineRow(COPY.subTap);
    left = btn('alt', COPY.bringCancel, 'tk:cancel', () => stopChoosing(ctx));
  } else if (who?.pending) {
    wait();
  } else if (who && !constrained) {
    const pr = P.L.price(who.id);
    title = COPY.bringWho(P.L.name(who.id));
    line = h(
      'div',
      null,
      who.error ? lineRow(who.error) : lineRow(COPY.bringTap, pr == null ? null : fmt.money(pr)),
      h(
        'div.ah-tksug',
        null,
        h(
          'button.ah-rsbtn',
          { type: 'button', dataset: { row: 'tk:cancel' }, onClick: () => stopChoosing(ctx) },
          COPY.bringCancel,
        ),
      ),
    );
    left = askLeft('tk:buy-suggest', () => suggestPurchase(ctx, who));
  } else if (constrained) {
    offer(constrained);
  } else if (w.chip && (chipSquad ? w.moves.length : !asked && !showing)) {
    // Bench Boost and Triple Captain leave the same week's transfers available. Once asked, use the regular
    // transfer suggestion flow.
    const cmp = chipGain(ctx, P, g);
    block.classList.toggle('ah-chip-ready', !!cmp);
    const changes = chipSquad ? lineRow(plural(w.moves.length, 'change')) : null;
    const gain = cmp
      ? moveLine(ctx, cmp.delta, false, cmp.gws.length, COPY.planVs(true), true, shownDelta(cmp), null, {
          explanation:
            `Projected points gained or lost by playing ${chipName(w.chip)} in GW${g}, compared over ${COPY.span(cmp.gws)}. Transfer costs are included.` +
            (cmp.gws.at(-1) > P.end ? ` After GW${P.end}, both plans keep their permanent squads.` : ''),
        })
      : null;
    title = withMine(chipName(w.chip));
    line = withCompare(changes && gain ? h('div', null, changes, gain) : (changes ?? gain));
    if (!chipSquad && P.editable && !inkAt(ctx, P, g)) left = askLeft();
    right = onward;
  } else if (M?.live) {
    title = M.liveText;
    right = next ? onward : null;
  } else if (offerable) {
    offer(weekOffer());
  } else if (placed) {
    // (a bring-in tapped on the pitch, its solve out: the wait card with its green line, never the made card on the bank
    // before it; review 1, 12)
    wait();
  } else if (failed) {
    // (the ask came back without a plan: said so, never a Save the solver didn't give; your transfers' card under it)
    showFailure(failed);
  } else if (freeLeft && asked && saveAnswered && !short && !solving) {
    // (asked on top of yours, the solver adding none: the save of the free transfers left)
    noTransferAnswer();
  } else if (yours.length && !(wanted && solving)) {
    made();
  } else if ((wanted && solving) || (P.healing && !yours.length && !short)) {
    // (…and your edit's solve out: the Transfer that answered your ask (answeredAsk) drew the opening card for 1.4 s,
    // till the swap landed; qa-tk137 j-card-swap)
    wait();
  } else if (wanted && saveAnswered) {
    noTransferAnswer();
  } else if (!yours.length && !short) {
    opening();
  } else {
    title = S.status?.one ?? '';
    right = next ? onward : null;
  }
  showDiagnostics(ctx, P, w, {
    asked,
    wanted,
    offerable: !!offerState.current,
    solving: who ? !!who.pending : solving,
    failed,
    short: !!short,
    freeLeft,
    refused,
    comparison: diagnosticComparison,
    candidate: offerState.current?.candidate,
    playerChoice: !!who,
    candidates: constrained
      ? [{ pl: constrained.candidate.pl, moves: constrained.candidate.e.adds }]
      : (M?.plans ?? [])
          .filter((pl) => pl.solver && !pl.refRow)
          .map((pl) => ({
            pl,
            moves: pl.choice.moves.filter((m) => !w.moves.some((y) => y.out === m.out && y.in === m.in)),
          })),
    status: offerState.current
      ? 'Suggestion'
      : who?.pending
        ? 'Calculating'
        : who
          ? 'Choosing a player'
          : M?.live
            ? 'Live week'
            : block.classList.contains('ah-chip-ready')
              ? chipName(w.chip)
              : failed
                ? 'Plan unavailable'
                : solving
                  ? 'Calculating'
                  : yours.length
                    ? 'Your transfers'
                    : wanted && saveAnswered
                      ? 'Save transfers'
                      : 'Suggestion not requested',
  });
  return { title, line, left, right, awaitingSuggestion, suggestionFailed, after, offerState };
}
