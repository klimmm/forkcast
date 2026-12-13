// Prepare the viewed week's display model and notices.

// screen.js mount: the head, the status, the bake's wait and the week line's model

import { clashLine } from './edits.js';
import { fplSets, inkAt, isLive, watchOf, watchView } from './buys.js';
import { CHIPS_OFF, COPY, liveCheck } from '../calls.js';
import { WAIT_KEY, solverWeeks } from './core.js';
import { squadWeek } from './pieces.js';
import { shownGain } from './presolve.js';
import {
  decksOf,
  listedOf,
  litOf,
  litShown,
  planBack,
  plansOf,
  shownWaits,
  weekKey,
  weekSettled,
  weekWait,
} from './plans.js';

export function viewedWeekModel(V) {
  /** A later week's bank below 0 on a solved plan by no more than FPL's sale prices explain: price drift, not an
   *  overspend (COPY.priceDrift; the solver prices a player you own at today's price, FPL pays the half-profit price:
   *  the room is that gap per player sold by then). More is short ("−£1.8m in bank"); GW A's short bank is real. */
  const driftRoom = (P, w) =>
    P.weeks
      .filter((x) => x.gw <= w.gw)
      .flatMap((x) => x.moves.map((m) => m.out))
      .reduce((s, p) => s + Math.max(0, (P.L.priceT(p) ?? 0) - (P.L.sellT(p) ?? P.L.priceT(p) ?? 0)), 0) / 10;
  // (never a week your transfers leave short: the hold's debts, memory.holdOf)
  const owes = (P, g) => P.pins.some((p) => p.id === 'hold' && (p.debts || []).includes(g));
  const priceDrift = (P, w) => {
    const { ap0 } = V;
    return (
      w.gw > P.A &&
      !ap0(P, w.gw) &&
      w.bank != null &&
      w.bank < -1e-9 &&
      -w.bank <= driftRoom(P, w) + 1e-9 &&
      !owes(P, w.gw)
    );
  };

  // ---------------------------------------------------------------- the week line, the choices on the pitch and the Week sheet

  /** While a plan of the week still checks, each keeps the slot it was first drawn in for the same plan view and GW (a
   *  thumb aimed at one + must not meet another as rows land): a landing changes its number and line in place, a new
   *  choice goes after. Once none checks, the list is best first (plansOf's order): that draw re-sorts once, and a +
   *  tapped within ADD_HOLD_MS of it is ignored (addOnce, S.addAt). Keyed by its GW-g choice. */
  function heldOrder(P, g, plans) {
    const { S } = V;
    const key = (pl) =>
      `${pl.choice.moves
        .map((m) => `${m.out}>${m.in}`)
        .sort()
        .join(',')}|${JSON.stringify(pl.choice.chips)}`;
    const busy = plans.some((x) => x.state === 'solving');
    const was = S.planAt?.P === P && S.planAt.g === g ? S.planAt : null;
    const at = new Map((busy && was ? was.keys : []).map((k, i) => [k, i]));
    const out = busy && was ? plans.slice().sort((a, b) => (at.get(key(a)) ?? 1e9) - (at.get(key(b)) ?? 1e9)) : plans;
    if (!busy && was?.busy && out.some((pl, i) => key(pl) !== was.keys[i])) S.addAt = Date.now();
    S.planAt = { P, g, busy, keys: out.map(key) };
    return out;
  }

  /**
   * The viewed week's model, once per draw: its choices (plansOf, in heldOrder, ten at most: every week you can
   * change, in both modes, a Wildcard or Free Hit week too; owner, 2026-10-11), the "instead of …" every listed
   * choice's + takes back (said once, on the Week sheet's plans heading), GW A under way (no choice; its live
   * sentence: liveCheck) and the notices that stand, in order: a re-plan that couldn't keep your choices (clashLine),
   * GW A's price watch (watchOf: amber when waiting puts a move out of reach, quiet when it only costs or gains money,
   * not drawn when it changes nothing), a new forecast that changed the suggested plan (forecastLine), GW A's lineup
   * where it differs from the one set in FPL (fplSets; last, so it never takes the line from the others; `quiet`: an
   * instruction, not a problem, so it gives the week line's second line to a short bank and the checks: renderLine).
   * The first notice is the week line's second line where shown, said once to VoiceOver (noticeSaid); each is a Week
   * sheet row in this order (`row`, drawn there only).
   */
  function weekModel(P, w) {
    const { S, clashRow, ctx, forecastLine, frozenAt, keepNight, noteRow, sayNight, waitSig, waitWatch, weekPending } =
      V;
    const g = w.gw,
      sq = squadWeek(w);
    const ink = inkAt(ctx, P, g);
    const all = plansOf(ctx, P, g);
    // (chips off: no chip to play from the card or the Week sheet, a row of yours kept; calls.js CHIPS_OFF)
    const plans = ink
      ? []
      : listedOf(heldOrder(P, g, all)).filter((pl) => !CHIPS_OFF || !pl.choice.chips?.[g] || pl.self || pl.refRow);
    // (Show a transfer's rows: each its number, the solver's own count (cardGain), the card's order; their swaps no longer
    // solved for it, the card's own Make the swap solved ahead (presolveSwap); owner, 2026-11-08)
    plans
      .filter((pl) => pl.forced && pl.state === 'ready')
      .forEach((pl) => {
        pl.gain = shownGain(ctx, P, g, pl);
      });
    const shownOut = !!all.forcedOut || shownWaits(plans) || (!!all.forcedFlying && !plans.some((pl) => pl.forced));
    // none lit on the pitch until none checks (weekSettled, litOf), each behind the card of the player it would replace
    // (decksOf), for the pitch (renderDecks) and the checking line. Lit while the first plan's other roads still bake
    // too: what is lit is the solver's own move (plansOf `solver`), which a bake road landing never changes (owner,
    // 2026-11-02, "new team cold start": the best waited 16 s on the bake's veto roads after the week was in)
    const settled = weekSettled(P, g, all),
      key = weekKey(P, g, all);
    const { decks, toks } = decksOf(P, w, { sq, plans });
    const lit = litOf(P, w, { sq, plans, settled, shownOut }, decks, toks);
    // what the pitch shows lit and green, the Week sheet's green too (litShown), as the pitch last drew this week's
    // places (renderDecks' `drawn`, redrawn after this: sheetFollows; owner, 2026-10-22 and -25)
    decks.drawn = S.decks?.gw === g ? S.decks.drawn : null;
    // (and the choices whose plates it drew, a sentence's sellers' singles among them)
    decks.drawnPl = S.decks?.gw === g ? S.decks.drawnPl : null;
    const shown = litShown(P, w, { sq, plans, settled }, decks, toks, lit);
    // how far the week's checks are (weekWait); the checks' clock runs from the first draw with a choice or transfer
    // number waiting until none waits (waitClock), from 0:00 again for checks of their own (weekKey)
    const wait = weekWait(all, lit.size);
    // (and while the solver's own week or what the rows count against still solves, plansOf's `pending`, a week with no
    // transfer of yours too: the pitch greys and the line says "Planning", never a blank corner; owner, 2026-11-02,
    // "why not greyed out when its solving ... and just show nothing instead")
    S.wait = wait || all.pending || weekPending(P, w) ? (S.wait?.key === key ? S.wait : { key, t0: Date.now() }) : null;
    // the "instead of …" that two or more rows take back, said once over them: the one most rows share
    const backs = new Map();
    for (const pl of plans) {
      const b = planBack(P, g, pl).back;
      if (b) backs.set(b, (backs.get(b) ?? 0) + 1);
    }
    const [top, many] = [...backs].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
    const sharedBack = many > 1 ? top : null;
    const live = g === P.A && isLive(ctx);
    sayNight(P);
    const watch = g === P.A && !sq && w.moves.length && !frozenAt(P, g) ? watchOf(ctx) : null;
    const said = watch?.at != null && watch.nights[watch.at].verdict !== 'free' ? watch : null;
    if (said) keepNight(P, said);
    const watching = said && ctx.api?.local?.get?.(WAIT_KEY) !== waitSig(P, said) ? said : null;
    const clash = clashLine(P),
      news = forecastLine(P),
      sets = fplSets(ctx, P, w);
    // (the price watch's row, with its Hide, in the week line's order; the lineup's last)
    const notices = [
      clash && { text: clash.text, warn: true, row: () => clashRow(P, clash) },
      watching && {
        text: watching.short,
        warn: watching.tone === 'act',
        row: () => watchView(watching, { cls: '.ah-pwatch', wait: () => waitWatch(P, watching) }),
      },
      news && { text: news, row: () => noteRow('.ah-news', news) },
      sets && { text: COPY.setInFpl(sets), quiet: true, row: () => noteRow('.ah-fplset', COPY.setInFplRow(sets)) },
    ].filter(Boolean);
    return {
      key,
      all,
      sq,
      plans,
      decks,
      toks,
      lit,
      shown,
      shownOut,
      wait,
      settled,
      sharedBack,
      live,
      liveText: live ? liveCheck(ctx.bundle?.entry?.published, w, P.L) : null,
      notices,
    };
  }
  /** What the viewed week's choices count against and over which weeks, "Suggested plans · GW8–11 · vs rolling"
   *  (COPY.suggested): the Week sheet's plans heading and the pitch choices' spoken name (renderDecks). */
  const plansHeading = (P, g) => {
    const gws = solverWeeks(P, g, P.gws);
    return COPY.suggested(gws, null, COPY.plansHead, gws.length < solverWeeks(P, P.A).length);
  };
  /** Whether week model M lists suggested plans under plansHeading: one more than the reference (the Roll's row alone
   *  counts nothing against itself; card audit 2026-11-10): the Week sheet's plans block and the pitch's heading alike. */
  const plansListed = (M) => M.plans.some((pl) => !pl.refRow);
  return { driftRoom, owes, priceDrift, heldOrder, weekModel, plansHeading, plansListed };
}
