// Ahead Why and When dialogs and their transfer presentation.

import { COPY, shownDelta } from '../calls.js';
import { h, fmt, xpGain } from '../../ui.js';
import {
  fundingOf,
  moveTo,
  movesInOrder,
  pairOf,
  pinOfMove,
  removeMove,
  rowGains,
  whenOf,
  whenOnBase,
  whyFacts,
} from './presolve.js';
import { asTaken, choiceVs, mineAny, planBaseline, plansOf, yoursAt } from './plans.js';
import { MINUS, WHY_SHEET, compareDecision, draftOf, dropMove, flatMoves, span, weekOf } from './core.js';
import { freedBy } from './buys.js';
import { keep, veto } from './edits.js';
import { clearGain } from './pieces.js';
import * as E from '../../plan/engine.js';

export function whyPartView(V) {
  /** An engine estimate as a road (memory.holdRoad's shape) from GW g on: the Why sheet's run strip reads its weeks. */
  const roadOfEv = (ev, g) => ({
    weeks: ev.gws
      .filter((x) => x.gw >= g)
      .map((x) => ({
        gw: x.gw,
        in: x.bought,
        out: x.sold,
        xi: x.xi,
        bench: x.bench,
        captain: x.captain,
        vice: x.vice,
        chip: x.chip ?? null,
        bank: x.bank,
        ft_avail: x.ft,
        ft_used: x.used,
        hits: x.hits,
        pred: x.gross,
      })),
  });
  /**
   * A move's Why sheet (owner, 2026-10-08 and -19): title "Chilwell → Bassey", sub "GW6 · +5.7 xP over GW6–9 vs
   * rolling", its buttons, the two players side by side (sheets/why.js), what else it changes (whyFacts), then the
   * When line. Its number: the plan with the move against the same plan without it, from its GW on (your saved lineups
   * kept), as its row measures it (rowGains); a funding sale is weighed with the buy it pays for, both against neither
   * ("Frees £1.4m so Saka fits · on its own −1.4").
   */
  /** A Why sheet's title, each of its moves' players a link to his card (owner, 2026-10-27; the table's own "Mbeumo ›"
   *  links stay): "Calvert-Lewin → Evanilson", a plan's "Saka → Rice, Gabriel → Saliba" (`nb`: their spaces kept;
   *  `tail`: what it takes back). Drawn in the title's one look, no underline (the table's heads under it carry the
   *  visible link): the names still tap and say "X's card". → node */
  function movesTitle(P, g, moves, { nb = false, tail = '' } = {}) {
    const { ctx } = V;
    const name = (id) => (nb ? P.L.name(id).replace(/ /g, ' ') : P.L.name(id));
    const link = (id) =>
      h(
        'button.wy-tn',
        {
          type: 'button',
          'aria-haspopup': 'dialog',
          'aria-label': COPY.cardOf(P.L.name(id)),
          onClick: () => ctx.openSheet('player', id, { gw: g }),
        },
        name(id),
      );
    return h(
      'span.wy-ttl',
      null,
      moves.map((m, i) => [i ? ', ' : null, link(m.out), nb ? ' → ' : ' → ', link(m.in)]),
      tail ? ` ${tail}` : null,
    );
  }
  function openWhy(P, g, m) {
    const { ctx, frozenAt, rollOf, rolling, shareWeek } = V;
    // (hidden: the buy's player sheet: WHY_SHEET)
    if (!WHY_SHEET) return ctx.openSheet('player', Number(m.in), { gw: g });
    const nm = P.L.name;
    const w = weekOf(P, g);
    let withIt,
      without,
      drafts = null,
      lead = null,
      label = null,
      pairs = null;
    const vr = rollOf(P, w),
      shares = shareWeek(w);
    const rg = rowGains(ctx, P, w).get(`${m.out}>${m.in}`);
    const f = fundingOf(P, g, m);
    if (rg && f && f.fund.move === w.moves.find((x) => x.out === m.out && x.in === m.in)) {
      // the funding sale with the buy it pays for, against neither
      const both = new Set([`${f.main.move.out}>${f.main.move.in}`, `${f.fund.move.out}>${f.fund.move.in}`]);
      let d = draftOf(ctx);
      for (const x of movesInOrder(P, w).filter((y) => both.has(`${y.out}>${y.in}`)))
        d = dropMove(d, flatMoves(d).find((z) => z.gw === g && z.out === x.out) ?? { gw: g, ...x });
      withIt = planBaseline(ctx, P, g);
      without = asTaken(ctx, P, d, g);
      lead = [
        COPY.funds(fmt.money(freedBy(rg.withIt, g, m)), nm(f.main.move.in)),
        shares ? null : `on its own ${fmt.signed(rg.cmp.delta)}`,
      ].filter(Boolean);
      label = `with ${nm(f.main.move.in)}`;
      pairs = [pairOf(withIt, g, m), pairOf(withIt, g, f.main.move)];
    } else if (rg) {
      withIt = rg.withIt;
      without = rg.without;
      drafts = [rg.dWith, rg.dWithout];
    } else {
      const d0 = draftOf(ctx);
      drafts = [d0, dropMove(d0, flatMoves(d0).find((x) => x.gw === g && x.out === m.out) ?? { gw: g, ...m })];
      withIt = planBaseline(ctx, P, g);
      without = asTaken(ctx, P, drafts[1], g);
    }
    // a week's one move: its row's number (rollOf), your plan against the week's roll plan, in the header and the
    // receipt; the line under the grid reads the move's own facts (the plan without it: `own`)
    const own = compareDecision(ctx, P, g, withIt, without);
    const c = vr ?? own;
    // "vs rolling" when the move is the week's only one (without it the week rolls), else against the plan without it;
    // "vs rolling, no later transfer" when that roll never spends the free transfer it saves (rolling)
    const rolls = !!vr || !(without.gws.find((x) => x.gw === g)?.moves || []).some((x) => x.ok);
    const vs = rolls ? `vs ${rolling(P, g, vr?.ev ?? without)}` : 'vs without it';
    // in a week of two or more transfers no number of its own (shareWeek): the sub names the week's transfers, the
    // facts keep the money, hits and free transfers but no share (no miss, no better use), its own week on the When
    // line bare
    const sub = shares
      ? COPY.whyOneOf(g, w.moves.length)
      : whySub(g, c.delta, `over ${span(c.gws)}${label ? ` ${label}` : ''} ${vs}`);
    // under a number vs rolling, where your total moved by another amount (the header's change: the move against your
    // plan without it, which makes no later transfer; rolling's plan spends the one it saves): that amount and what it
    // counts against, one line (COPY.totalMoved; owner, 2026-10-26)
    const others = P.weeks.some((x) => x.moves.some((y) => !(x.gw === g && y.out === m.out && y.in === m.in)));
    const moved =
      vr && !shares && !lead && Math.abs(own.delta - shownDelta(vr)) >= 0.05
        ? h('span.wy-tot', null, COPY.totalMoved(own.delta, others))
        : null;
    return ctx.openSheet('why', {
      a: { road: roadOfEv(vr ? vr.mine : withIt, g), label: `${nm(m.out)} → ${nm(m.in)}` },
      b: {
        road: vr ? roadOfEv(vr.ev, g) : roadOfEv(without, g),
        label: vr ? `Roll GW${g}` : `Keeping ${nm(m.out)}`,
        short: rolls ? 'Rolling' : `Keeping ${nm(m.out)}`,
      },
      title: movesTitle(P, g, [m]),
      sub: moved ? [...[sub].flat(), moved] : sub,
      gw: g,
      gws: c.gws,
      // the two players side by side, the one bought first (owner, 2026-10-14), each with the price the move pays and
      // gets
      pairs: pairs ?? [pairOf(withIt, g, m)],
      // a header against rolling (vr): the facts' ", not X" (the move's own number, `own`) names its baseline (owner,
      // 2026-10-22: one baseline per sheet); its facts' numbers are set on the header's, against rolling (onBase)
      facts:
        lead ??
        whyFacts(
          ctx,
          P,
          g,
          m,
          withIt,
          without,
          shares ? { yours: true } : { drafts, c: own, yours: true, head: vr ? shownDelta(vr) : null },
        ),
      // the same move in each GW (whenOf); a tapped week is chosen, the button under the line moves your transfer there
      // (moveTo: toast and Undo), the sheet closes
      when: whenSheet(P, g, m, vr ? { head: shownDelta(vr), vs } : null, shares),
      acts: [...(whyActs(P, g, m, c) ?? []), ...placeAct(m.in, g)],
      // presolved taps: its buttons', then your transfer moved to each other week of the When line
      presolve: frozenAt(P, g)
        ? null
        : [
            ...whyTaps(P, g, m),
            ...(pinOfMove(P, { ...m, gw: g })
              ? P.gws
                  .filter((x) => x !== g)
                  .map((x) => ({ kind: 'move', gw: g, run: () => moveTo(ctx, { ...m, gw: g }, x) }))
              : []),
          ],
    });
  }
  /** Player `id`'s place as drawn, when the pitch draws GW g (S.decks: renderDecks) | null. */
  const deckOf = (id, g) => {
    const { S } = V;
    return S.decks?.gw === g ? (S.decks.find((x) => x.a === Number(id)) ?? null) : null;
  };
  /** His place in GW g for his sheet's line, "3 choices for his place ›" | null: none drawn. */
  const placeLink = (id, g) => {
    const { openPlace } = V;
    const d = deckOf(id, g);
    return d ? { n: d.entries.length, open: () => whenFree(() => openPlace(d.a)) } : null;
  };
  /** `fn` once the pitch takes taps again (a closing sheet leaves the screen inert until gone: app.js sync), so a place
   *  opened from a sheet deals on a live pitch; a second at most. */
  const whenFree = (fn, n = 40) => {
    const { pitchHost } = V;
    return pitchHost.closest('[inert]') && n > 0 ? setTimeout(() => whenFree(fn, n - 1), 25) : fn();
  };
  /** A buy's place in GW g from his Why sheet: "What could go there instead ›"; closes the sheet (and the Week sheet)
   *  first so the place deals on the pitch in view; none where his place isn't drawn or another week is. */
  const placeAct = (id, g) => {
    const { S, openPlace } = V;
    return deckOf(id, g)
      ? [
          {
            label: COPY.placeInstead,
            link: true,
            act: () => {
              S.week?.sheet.close();
              setTimeout(() => whenFree(() => openPlace(Number(id))), 0);
            },
          },
        ]
      : [];
  };
  /** The Why sheet's buttons (sheets/why.js), this GW's only: "Keep Scott · GW6" and "Not Groß · GW6". "Not" is the
   *  row's swipe by tap (vetoFromWhy); Keep has no swipe. Filled only when what it does beats the noise (clearGain), so
   *  a veto is never the easiest control. Your transfer's ×: "Remove" first (removeMove; none where the row has no ×),
   *  filled when taking it off gains beyond the noise; a move Forkcast made has no rule of yours, so its × is the Keep,
   *  and the Keep button is that one. None in GW A under way (frozenAt). */
  /** whyActs' edits (Remove, Keep, Not) as taps solved ahead while the sheet is open (presolve). */
  function whyTaps(P, g, m) {
    const { ctx } = V;
    const mv = { out: m.out, in: m.in, gw: g };
    return [
      ...(pinOfMove(P, mv) ? [{ kind: 'remove', gw: g, run: () => removeMove(ctx, mv) }] : []),
      { kind: 'keep', gw: g, run: () => keep(ctx, m.out, { gw: g, scope: 'gw' }) },
      { kind: 'veto', gw: g, run: () => veto(ctx, mv) },
    ];
  }
  function whyActs(P, g, m, c) {
    const { ctx, frozenAt } = V;
    if (frozenAt(P, g)) return null;
    const nm = P.L.name;
    const mv = { out: m.out, in: m.in, gw: g };
    const mine = !!pinOfMove(P, mv);
    const off = clearGain({ delta: -c.delta, label: c.label });
    // the safe act first, the take-backs after it (`danger`: red words)
    return [
      { label: `Keep ${nm(m.out)} · GW${g}`, act: () => keep(ctx, m.out, { gw: g, scope: 'gw' }), fill: !mine && off },
      mine && P.editable ? { label: 'Remove', act: () => removeMove(ctx, mv), fill: off, danger: true } : null,
      notAct(P, g, m),
    ].filter(Boolean);
  }
  /** A veto in this GW in words, the rule chip's form (memory.ruleText): "Not Groß · GW6", the same on the row's swipe
   *  backdrop (vetoBack) and the Why sheet's button. m: {in, gw}. */
  const notOf = (P, m) => `Not ${P.L.name(m.in)} · GW${m.gw}`;
  /** The backdrop a row's left swipe shows under it: its veto's words, right-aligned. */
  const vetoBack = (P, m) => h('div.ah-veto', { 'aria-hidden': 'true' }, h('span', null, notOf(P, m)));
  /** The Why sheet's "Not Groß · GW6" for move m's buy (the left swipe's tap twin, vetoFromWhy: GW g only): whyActs'
   *  and, one per GW-g buy, openPlanWhy's. */
  function notAct(P, g, m) {
    const { vetoFromWhy } = V;
    const mv = { out: m.out, in: m.in, gw: g };
    return { label: notOf(P, mv), act: () => vetoFromWhy(mv), danger: true };
  }
  /** The Why sheet's When line (sheets/why.js): {weeks: whenOf, pick(gw) → bool, disabled} | null. A week made goes to
   *  that GW, as a row dropped on it does. `on`: the header's number and its baseline in words ({head, vs}: the move
   *  against rolling), each week's number set on it (whenOnBase; one baseline per sheet, owner, 2026-10-22), else
   *  against keeping the player it sells. */
  function whenSheet(P, g, m, on = null, bare = false) {
    const { ctx, setGw } = V;
    // (`bare`: no week with a number, nor what they count against, a week of two or more transfers: shareWeek)
    const weeks = whenOnBase(whenOf(ctx, P, { gw: g, out: m.out, in: m.in }), on?.head)?.map((x) =>
      bare ? { ...x, delta: null, label: null } : x,
    );
    if (!weeks || weeks.length < 2) return null; // a 1-week plan (Settings → Plan ahead): no other week to move it to
    const pick = (x) => {
      const ok = moveTo(ctx, { gw: g, out: m.out, in: m.in }, x);
      if (ok) setGw(x);
      return ok;
    };
    // what each week counts against, said ("+0.6 vs rolling", not "GW6 +2.7")
    return {
      weeks,
      pick,
      disabled: !P.editable,
      vs: bare ? null : COPY.whenVs(on?.vs ?? COPY.vsKeeping(P.L.name(m.out)), P.gws),
    };
  }
  /** A move's gain: "+6.2 xP", shimmering while the full plan checks an edit (the plan before it: no ≈; owner,
   *  2026-10-26); no weak word after it (owner, 2026-10-18); blue as every forecast number, its sign its direction,
   *  never a verdict's green or red (ui.js xpGain; owner, 2026-10-22). */
  const gainOf = (cmp, ap = false) =>
    h('span.ah-bg.m-num', { class: { 'm-pending': ap } }, xpGain(shownDelta(cmp), 'span', null, true));
  /** A Why sheet's headline (openWhy, openPlanWhy): "GW8 · +5.6 xP over GW8–11 vs rolling", its gain blue with "xP" as
   *  the rows' (ui.js xpGain), "points" said for the unspoken marker; `rest` its words after it. */
  const whySub = (g, d, rest) => [`GW${g} · `, xpGain(d), h('span.sr-only', null, ' points'), ` ${rest}`];
  /** A number's cell on a line (the week line's, a transfer row's): "· …" while it solves (`wait`), "· 0:12" once its
   *  checks have taken LATE_S (waitClock's `late`; the clock takes "planning…"'s place, which cut "1 transfer" to "1
   *  tran…" on a 390 px phone), else its gain (gainOf), else nothing; and as its label says it ("planning…", "about
   *  +6.2 points vs rolling": `vs`, true for rolling, else its words, "vs your plan"; VoiceOver reads "versus"). */
  const numOf = (wait, cmp, ap) => {
    const { waitClock } = V;
    return wait
      ? h(
          'span.ah-bq2',
          { 'aria-hidden': 'true' },
          waitClock('', { late: true, pre: ' · …', sep: ' · ' }) ?? [' · ', COPY.waitShort],
        )
      : cmp
        ? gainOf(cmp, ap)
        : null;
  };
  /** @param {boolean|string} [vs] */
  const numSaid = (wait, cmp, ap, vs = false) =>
    wait
      ? COPY.waitShort
      : cmp
        ? `${ap ? 'about ' : ''}${fmt.signed(shownDelta(cmp))} points${vs ? ` vs ${vs === true ? COPY.planVsRoll : vs}` : ''}`
        : '';
  /** …a checked choice's number as a plate, a place's card, a token and a handle say it, against what its row counts
   *  (choiceVs: "vs your plan" in a week of yours; none off the hold). */
  const plNumSaid = (P, pl) => numSaid(false, pl.cmp, false, pl.vsRoll && choiceVs(P, pl));
  /** The −4 of n hits beside a line's words, quiet, and as its label says it. */
  const hitTag = (n) =>
    n ? h('small.ah-hit.m-hit.m-num', { 'aria-hidden': 'true' }, `${MINUS}${E.HIT_COST * n}`) : null;
  const hitSaid = (n) => (n ? `, a ${MINUS}${E.HIT_COST * n} hit included` : '');
  /** What GW g's suggested plans count against (plans heading, a row, its Why sheet, a place's bar): rolling once the
   *  week's roll plan is in (plansOf `ref`), your plan in a week of yours (yoursAt, its rows' `vsMine`; owner,
   *  2026-10-25), none while it solves (`refWait`), else your plan (COPY.planVs). → its words | null */
  const plansVs = (P, g) => {
    const { ctx } = V;
    const L = plansOf(ctx, P, g);
    return L.ref
      ? yoursAt(weekOf(P, g))
        ? COPY.planVs(true)
        : COPY.planVsRoll
      : L.refWait
        ? null
        : COPY.planVs(mineAny(P));
  };
  /** A row's main part is its button (its Why sheet), never the whole row (one button hid the row's own controls from
   *  VoiceOver), so its +, ×, other buys and "+n" are controls beside it. The row keeps its tap on its empty part and
   *  its gestures. Spoken `label` ("…; shows why"), Enter / Space; `row` keys it for the focus kept across a redraw
   *  (render: `[data-row]`). */
  const whyPart = (label, why, row) => ({
    role: 'button',
    tabindex: '0',
    'aria-haspopup': 'dialog',
    'aria-label': label,
    dataset: { row },
    onKeydown: (e) => {
      if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        why();
      }
    },
  });

  return {
    roadOfEv,
    movesTitle,
    openWhy,
    deckOf,
    placeLink,
    whenFree,
    placeAct,
    whyTaps,
    whyActs,
    notOf,
    vetoBack,
    notAct,
    whenSheet,
    gainOf,
    whySub,
    numOf,
    numSaid,
    plNumSaid,
    hitTag,
    hitSaid,
    plansVs,
    whyPart,
  };
}
