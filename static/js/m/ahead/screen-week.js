// Ahead Week sheet rows and status notices.

import { COPY, priceMorning, shownDelta, waitLines } from '../calls.js';
import { h, fmt, fill, icon } from '../../ui.js';
import { fundingOf, movesInOrder, presolveTaps, rowGains, cardGain, weekTaps } from './presolve.js';
import { planBack } from './plans.js';
import { FLASH, NIGHT_KEY, WAIT_KEY, capFirst, memOf, weekOf } from './core.js';
import { freedBy, liftsLive, rowName } from './buys.js';
import { removeRule, toastOf } from './edits.js';
import { itbWords, weekFacts } from './pieces.js';
import { listedRules } from './rule-views.js';

export function weekPart(V) {
  function drawWeek(P, w, M) {
    const {
      S,
      ap0,
      asksHost,
      changeRow,
      ctx,
      ftAfter,
      litPays,
      planRow,
      plansHeading,
      plansListed,
      rollFacts,
      shareWeek,
      waitClock,
      waitNow,
      weekGain,
      xferRow,
    } = V;
    const WN = M.wait ? waitNow() : null;
    const g = w.gw,
      W = S.week;
    if (W.g !== g) {
      W.g = g;
      if (W.title) W.title.textContent = COPY.weekTitle(g);
      W.sheet.el.setAttribute('aria-label', COPY.weekTitle(g));
      W.host.setAttribute('aria-label', COPY.weekTitle(g));
    }
    const rows = M.sq
      ? [
          h('p.ah-gwnote.m-foot', null, COPY.chipWeek(M.sq, g, M.sq === 'fh' ? ftAfter(P, w) : null)),
          h(
            'div.ah-moves.sq',
            null,
            w.moves.map((m) => changeRow(P, w, m)),
          ),
        ]
      : movesInOrder(P, w).map((m, i) => xferRow(P, w, m, i));
    const name = plansHeading(P, g);
    // (the week's best, the pitch's lit move, its first row: the sheet and the pitch say one best; owner, 2026-11-02, a bake
    // road's "Vuskovic → N.Williams, Ajayi → Diop, Dewsbury-Hall → Rice +0.3" over the lit Gabriel → N.Williams)
    const plans = M.lit?.move ? [M.lit.move, ...M.plans.filter((pl) => pl !== M.lit.move)] : M.plans;
    // the week's facts under the title, as the week line's (rollFacts: weekFacts with a short bank's words; "3 FT ·
    // £0.6m ITB · 4 FT in GW9": owner, 2026-10-22, Help's promise), in every week but GW A under way (its sentence)
    const facts = M.live ? null : rollFacts(P, w);
    // a week of two or more transfers: the week's number over them, the line's (its rows have none: shareWeek)
    const wg = !M.live && !M.sq && shareWeek(w) ? weekGain(P, w) : null;
    fill(
      W.host,
      wg
        ? h(
            'p.ah-bs.ah-wfacts.ah-wgain',
            { dataset: { row: 'weekgain' } },
            h('b', null, COPY.nTransfers(w.moves.length)),
            V.hitTag(w.hits),
            ' ',
            V.numOf(wg.wait, wg.cmp, ap0(P, g)),
            wg.cmp && !wg.wait && wg.vs ? ` vs ${COPY.planVsRoll}` : null,
          )
        : null,
      facts ? h('p.ah-bs.ah-wfacts', { 'aria-label': facts.said }, facts.rest) : null,
      M.live ? h('div.ah-brow.ah-bq.ah-blive', { role: 'status' }, h('span.ah-bt', null, M.liveText)) : null,
      M.notices.map((x) => x.row?.()),
      rows,
      // while they solve, how far, as the strip's wait line says it, the same one wait (waitNow): "Planning GW8 · 3 of 9 ·
      // 0:12" (waitClock)
      // rows sharing an "instead of …" get it as a subheading ("Instead of Palmer")
      // (the plans only where one is more than the reference: "Roll 0.0" alone counted the roll against itself and said
      // nothing under "Suggested plans"; card audit 2026-11-10, boards-full 383130 #004)
      plansListed(M)
        ? [
            h(
              'div.ah-wh',
              { dataset: { at: 'plans' } },
              h('h3', null, name),
              WN
                ? h(
                    'p.ah-bs',
                    null,
                    `${WN.word}${waitLines({ scope: WN.scope, prog: WN.prog })[0]}`,
                    S.wait ? h('span', { 'aria-hidden': 'true' }, ' · ', waitClock()) : null,
                  )
                : null,
            ),
            // the two groups (rows that add to your transfer, rows sharing the "instead of …") in their best rows' order,
            // rows within each best first: by M.plans' own order, best first once none checks (plansOf's byGain), the slots
            // held while they check (heldOrder)
            // (never a pair's move the week can't make alone, plansOf `needs`: a dead row whose reason was the phone's sum,
            // fitOf)
            ...[false, true]
              .map((sh) => ({
                sh,
                grp: plans.filter((pl) => !pl.needs && (planBack(P, g, pl).back === M.sharedBack) === sh),
              }))
              .filter((x) => x.grp.length)
              .sort((x, y) => plans.indexOf(x.grp[0]) - plans.indexOf(y.grp[0]))
              .map(({ sh, grp }) => {
                // (best first by the number each row shows, the lit one ahead of them all)
                const worth = (pl) =>
                  (planBack(P, g, pl).adds.length && !pl.refRow ? cardGain(ctx, P, g, pl) : null) ?? shownDelta(pl.cmp);
                const rows = [...grp]
                  .sort((a, b) => Number(M.lit?.move === b) - Number(M.lit?.move === a) || worth(b) - worth(a))
                  .map((pl) =>
                    planRow(P, g, pl, {
                      shared: M.sharedBack,
                      closes: true,
                      lit: litPays(pl, M),
                      best: M.lit?.move === pl,
                    }),
                  );
                // (rows under it marked data-under="instead": the QA's chip-week-plans reads them)
                if (sh) for (const r of rows) r.dataset.under = 'instead';
                return sh
                  ? [h('div.ah-wh', { dataset: { at: 'instead' } }, h('p.ah-bs', null, capFirst(M.sharedBack))), rows]
                  : rows;
              }),
          ]
        : null,
      asksHost.firstChild
        ? [h('div.ah-wh', { dataset: { at: 'rules' } }, h('h3', null, COPY.rulesHead)), asksHost]
        : null,
    );
    // its rows' taps solved ahead while open (presolveTaps): the takes and Removes the week's own leave (weekTaps)
    if (P.editable && !M.live && M.settled) {
      const { takes, removes, sig } = weekTaps(ctx, P, g, M.plans);
      presolveTaps(ctx, [...takes, ...removes], { gw: g, sig, owner: W.sheet });
    }
  }
  /** The status row of a re-plan that couldn't keep your choices (clashLine): a warning glyph, its words, and a Remove
   *  for each choice they name (removeRule: Undo), in the look of a question asked in place (m-a.css .ah-ask). A Remove
   *  that would re-plan GW A under way is off (liftsLive), its reason after the words in another week. */
  function clashRow(P, c) {
    const { ctx, gwNow } = V;
    const held = c.pins.some((p) => liftsLive(ctx, P, p)) && gwNow(P) !== P.A;
    return h(
      'div.ah-brow.ah-ask.ah-clash',
      { role: 'status' },
      icon('warn', { size: 16 }),
      h('p.ah-askt', null, held ? `${c.text} ${COPY.live(P.A)}` : c.text),
      c.pins.length
        ? h(
            'div.ah-askb',
            null,
            c.pins.map((p) =>
              h(
                'button.ah-askno',
                {
                  type: 'button',
                  disabled: !P.editable || liftsLive(ctx, P, p),
                  onClick: () => removeRule(ctx, p.id),
                },
                `Remove ${rowName(P, p)}`,
              ),
            ),
          )
        : null,
    );
  }
  /** A notice's status row with no control (the look of a question asked in place, m-a.css): the new forecast's
   *  (.ah-news), GW A's lineup to set in FPL (.ah-fplset, fplSets). */
  // text, or [lead, [step]]: the steps a line each under it (COPY.setInFplRow; owner, 2026-10-22: a to-do list, not a
  // sentence)
  const noteRow = (cls, text) =>
    h(
      `div.ah-brow.ah-ask${cls}`,
      { role: 'status' },
      Array.isArray(text)
        ? h(
            'div.ah-askt',
            null,
            h('p', null, text[0]),
            h(
              'ul.ah-steps',
              null,
              text[1].map((x) => h('li', null, x)),
            ),
          )
        : h('p.ah-askt', null, text),
    );
  /** On the suggested plan with no rules of yours, a new forecast that changed its moves beyond the noise is said once
   *  (under the hold, the best road the suggested plans follow: "New forecast, best plan: …", owner, 2026-10-12): a
   *  notice of the week line (after a clash and the price watch), "New forecast: GW6 Scott → Le Fée (was Groß) · 2
   *  changes in GW7–9" (memory.forecastChange). Worked out once per forecast version, then seen on this device
   *  (markSeen: a reload doesn't say it again); on screen until your next edit (FLASH) or the next forecast. The window
   *  total stays the headline. → its text | null */
  function forecastLine(P) {
    const { S, ctx } = V;
    const m = P.mem;
    if (!m || P.healing) {
      if (S.fc) S.fc.text = null;
      return null;
    }
    if (S.fc?.version !== m.version) {
      const mem = memOf(ctx),
        fc = mem.forecastChange();
      S.fc = {
        version: m.version,
        at: FLASH?.at ?? 0,
        text: fc ? COPY.newForecast(P.A, fc.gwA, fc.pencil?.text, fc.held) : null,
      };
      mem.markSeen();
    }
    if ((FLASH?.at ?? 0) !== S.fc.at || (!m.hold && m.source !== 'model')) S.fc.text = null;
    return S.fc.text;
  }
  /** GW A's price watch's signature (team, the night its line speaks of, its verdict and amount): "Hide" keeps it away
   *  in this browser (WAIT_KEY) while this stays the same; a new verdict shows again. */
  const waitSig = (P, watch) => {
    const n = watch.nights[watch.at];
    return `${P.entry}:${n.epoch}:${n.verdict}:${n.w}`;
  };
  function waitWatch(P, watch) {
    const { ctx, render } = V;
    ctx.api?.local?.set?.(WAIT_KEY, waitSig(P, watch));
    render();
  }
  /** While GW A's price watch shows (or is put away), its counted players' FPL prices and the night it speaks of are
   *  kept in this browser (NIGHT_KEY: written only when they change) for the morning after (sayNight). */
  function keepNight(P, watch) {
    const { S, ctx } = V;
    const counted = Object.values(watch.players).filter((p) => p.counted && P.L.priceT(p.id) != null);
    const kept = {
      entry: P.entry,
      gw: P.A,
      epoch: watch.nights[watch.at].epoch,
      prices: Object.fromEntries(counted.map((p) => [p.id, P.L.priceT(p.id)])),
    };
    const s = JSON.stringify(kept);
    if (s === S.nightKept) return;
    S.nightKept = s;
    S.night = kept;
    ctx.api?.local?.set?.(NIGHT_KEY, s);
  }
  /** The morning after: once the kept night has passed and the bundle is from after it (calls.priceMorning), one quiet
   *  toast with no Undo (nothing changed: "Groß rose overnight (+£0.1m): your GW6 moves still fit", "Prices held
   *  overnight"), then the night is forgotten; another team's or an earlier GW A's is forgotten unsaid. */
  function sayNight(P) {
    const { S, ctx } = V;
    S.night ??= ctx.api?.local?.json?.(NIGHT_KEY) || false;
    const k = S.night;
    if (!k) return;
    const w = k.entry === P.entry && k.gw === P.A ? weekOf(P, P.A) : null;
    const prices = Object.fromEntries(
      Object.keys(k.prices || {})
        .map((id) => [id, P.L.priceT(id)])
        .filter(([, t]) => t != null),
    );
    const text = w ? priceMorning(k, P.b.meta, { prices, bank: w.moves.length ? w.bank : null, name: P.L.name }) : null;
    if (w && !text) return;
    S.night = false;
    S.nightKept = null;
    ctx.api?.local?.set?.(NIGHT_KEY, null);
    if (text) toastOf(ctx)(text, 'info');
  }
  /** A new GW's plan carried over from the last one (memory.carryOver: Plan.carried) is said once (owner, 2026-10-10),
   *  as a toast with no Undo (a notice, not a history); its one action, Review, opens the Week sheet at Your rules when
   *  one carried. */
  function sayCarried(P) {
    const { S, ctx, gwNow, weekSheet } = V;
    const t = P.mem?.carried;
    if (!t || S.carriedSaid === t) return;
    S.carriedSaid = t;
    const review = () => {
      if (S.drawn) weekSheet(gwNow(S.drawn), 'rules');
    };
    toastOf(ctx)(t, 'info', listedRules(P, gwNow(P)).length ? { action: { label: 'Review', onClick: review } } : {});
  }

  /** The week line's node (renderLine's; fitBlock's probe and renderBaking's): one strip, its one line (`two`, quiet,
   *  amber when `warn`; `one` the first week's baking words alone) and its `doors` at its right end. A button opening
   *  the Week sheet (`onClick`, its spoken `label`, in a heading for VoiceOver's rotor; `moves` its week's transfers,
   *  `${out}>${in}`; the doors one group, wrapping under the line together when short of room), a status (`status`:
   *  while the first week is planned) or, with neither, a probe hidden from VoiceOver. */
  function barNode({
    one = null,
    two = null,
    warn = false,
    label = null,
    onClick = null,
    status = false,
    moves = '',
    doors = [],
    cls = '',
  }) {
    const at = onClick
      ? {
          type: 'button',
          dataset: { row: 'week', ...(moves ? { moves } : {}) },
          'aria-haspopup': 'dialog',
          'aria-label': label,
          onClick,
        }
      : status
        ? { role: 'status' }
        : { 'aria-hidden': 'true' };
    return h(
      `div.ah-pbar${cls}`,
      null,
      h(
        'div.ah-pbh',
        onClick ? { role: 'heading', 'aria-level': '3' } : null,
        h(
          `${onClick ? 'button' : 'div'}.ah-brow.ah-pbt`,
          at,
          one ? (one.classList?.contains('ah-bst') ? one : h('span.ah-bt', null, one)) : null,
          two ? h('span.ah-bs', { class: { warn } }, two) : null,
        ),
      ),
      doors.length ? h('div.ah-doors', null, doors) : null,
    );
  }

  /** Nodes joined by " · ". */
  const dotted = (xs) => xs.filter(Boolean).flatMap((x, i) => [i ? ' · ' : null, x]);
  /** A separator of the week line's lead (weekLead, renderLine: " · " after it), its words kept (data-t) for fitFacts,
   *  which narrows it to hair spaces where a problem notice after the lead has no room (owner, 2026-10-22). */
  const bsep = (t) => h('span.ah-bsep', { dataset: { t } }, t);
  const textOf = (nodes) =>
    []
      .concat(nodes)
      .flat(Infinity)
      .map((x) => x?.textContent ?? x ?? '')
      .join('');
  /** The week's money only when it is a problem: short at FPL's prices ("−£0.4m in bank", coral), or a later week's
   *  bank below 0 by no more than FPL's sale prices explain (price drift, with its amount and when it is checked again:
   *  "−£0.1m at FPL's sale prices · checked again before GW8"). No bank otherwise, no captain, no week's summary under
   *  the first transfer (owner, 2026-10-09); the hit is on its own row. */
  function bankWarn(P, w) {
    const { ap0, priceDrift } = V;
    if (priceDrift(P, w)) return COPY.priceDrift(w.bank, w.gw);
    const short = w.bank != null && w.bank < -1e-9 && !ap0(P, w.gw);
    return short ? h('span.g-loss', null, `${fmt.money(w.bank)} in bank`) : null;
  }
  /** The week's bank, which leads the week line's second line where its facts aren't drawn (renderLine): a short one's
   *  words (bankWarn), else "£0.5m ITB" (itbWords), whole. → {node, said} | null */
  function bankLead(P, w) {
    const { itbNode } = V;
    const warn = bankWarn(P, w);
    if (warn) return { node: warn, said: textOf(warn) };
    const x = itbWords(w.bank);
    return x && { node: h('span.ah-fact', null, itbNode(x[0])), said: x[1] };
  }
  /** The week line's lead where its facts aren't drawn (renderLine): the week's free transfers (before its transfers)
   *  and its bank, weekFacts' first words with bankLead's: "3 FT · £0.6m ITB" (owner, 2026-10-21; Help says it:
   *  calls.js help, "Plans"), a short bank's words in its bank's place. → {node, said} */
  function weekLead(P, w) {
    const [[ft, ftSaid]] = weekFacts(P, w),
      bank = bankLead(P, w);
    return {
      node: [h('span.ah-fact', null, ft), bank ? [bsep(' · '), bank.node] : null],
      said: [ftSaid, bank?.said].filter(Boolean).join(', '),
    };
  }
  /**
   * A transfer, a row of the Week sheet: "Ndiaye → Groß +6.2" (gain in the order the week's moves were made, rowGains,
   * so a hit is the extra move's and says "−4"; GW A's one move against rolling off the hold; the plan before it while
   * the full plan checks an edit; its other buys for the same sale: its Why sheet and the suggested plans, ownAltsOf),
   * the week's facts under the first row, a funding sale's "Frees £1.4m so Saka fits" under it. A small grey × (28 px,
   * 44 px target) takes it off at once with Undo (removeMove: a funded buy goes alone; a sale whose money other buys
   * needed takes them along); on a move Forkcast made it keeps the seller instead, "Keep Scott in GW8", and the row
   * says "by Forkcast" after its gain. GW A under way: no ×. Main part and empty part open its Why sheet (openWhy;
   * whyPart). Swipe left rules out the buy (wireMoveRow, vetoBack); no long press (owner, 2026-10-19).
   */
  /** A transfer row's money ties, its second line: the week's bank on its first row when short (bankWarn) and a funding
   *  tie at both ends (the sale "Frees £x so B.Fernandes fits", the buy it pays for "with Haaland → Thiago": every sale
   *  of the week that funds it). No "Pays for B.Fernandes in GW8" (owner, 2026-10-26): × takes its own rule alone. →
   *  nodes ([] when none) */
  function rowTies(P, w, m, i) {
    const { ctx } = V;
    const g = w.gw,
      nm = P.L.name,
      rg = rowGains(ctx, P, w).get(`${m.out}>${m.in}`);
    const f = fundingOf(P, g, m);
    const funding = f && f.fund.move.out === m.out && f.fund.move.in === m.in;
    const funders =
      f && !funding
        ? w.moves.filter((x) => {
            const fx = fundingOf(P, g, x);
            return fx?.main.move.in === m.in && fx.fund.move.out === x.out && fx.fund.move.in === x.in;
          })
        : [];
    return dotted([
      i === 0 ? bankWarn(P, w) : null,
      funding ? COPY.funds(fmt.money(freedBy(rg?.withIt, g, m)), nm(f.main.move.in)) : null,
      funders.length ? COPY.fundedBy(funders.map((x) => `${nm(x.out)} → ${nm(x.in)}`)) : null,
    ]);
  }
  return {
    drawWeek,
    clashRow,
    noteRow,
    forecastLine,
    waitSig,
    waitWatch,
    keepNight,
    sayNight,
    sayCarried,
    barNode,
    dotted,
    bsep,
    textOf,
    bankWarn,
    bankLead,
    weekLead,
    rowTies,
  };
}
