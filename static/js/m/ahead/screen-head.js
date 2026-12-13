// screen.js mount: the head, the status, the bake's wait and the week line's model

import { h, fill, append, toast, focusKey, refocus } from '../../ui.js';
import { pendingAgain, pendingTick, resetLineup, sayCheer } from './edits.js';
import { deadlineInfo, initials, isLive, resetPlan, stopChoosing } from './buys.js';
import { COPY } from '../calls.js';
import { FLASH, LEARN_KEY, lockedFrom, plan, span, takeRulesAsk, viewedGw, weekOf } from './core.js';
import { settleDue } from './plans.js';
import { viewportFit } from './screen-viewport.js';
import { screenWait } from './screen-wait.js';
import { firstPlanScreen } from './screen-baking.js';
import { viewedWeekModel } from './screen-week-model.js';
import { historicalPitch } from './screen-history.js';
import { ruleControls } from './screen-rules.js';
import { countdownParts, deadlineOf } from './screen.js';

export function headPart(V) {
  const pageName = (team) => h('h1.sr-only', null, team ? `${team} · Forkcast` : 'Forkcast');
  /** The Reset's one tap (S.reset: what of yours the viewed GW and the plan hold): the one reset that applies, or the
   *  choice of both (resetSheet). */
  function resetTap() {
    const { S, ctx } = V;
    const r = S.reset;
    if (!r) return;
    if (r.lu && r.plan) resetSheet(r.gw);
    else if (r.lu) resetLineup(ctx, r.gw);
    else if (r.plan) resetPlan(ctx);
  }
  /** Reset's choice where your GW g lineup and your plan both have something to take back (a small sheet of rows, each
   *  its words and what it does): Reset lineup first, the smaller take-back, then Reset plan (m.css:37-44), each its
   *  toast with Undo as its one-tap pill's; ✕ or a swipe down takes nothing back. */
  function resetSheet(g) {
    const { ctx } = V;
    const title = COPY.resetTitle;
    ctx.sheets.open({
      title,
      detent: 'medium',
      fit: true,
      cls: 'cs ah-rssheet',
      label: title,
      build(body, sheet) {
        const row = (name, what, run) =>
          h(
            'button.ah-lrow',
            {
              type: 'button',
              'aria-label': `${name}: ${what}`,
              onClick: () => {
                sheet.close();
                run();
              },
            },
            h('span.mk', { 'aria-hidden': 'true' }, '\u21BA'),
            h('span.nm', null, h('b', null, name), h('span', null, what)),
          );
        append(
          body,
          h(
            'div.ah-list',
            { role: 'group', 'aria-label': title },
            row(COPY.resetLineupName(g), COPY.resetLineupWhat(g), () => resetLineup(ctx, g)),
            row(COPY.resetAll, COPY.resetPlanWhat, () => resetPlan(ctx)),
          ),
        );
      },
    });
  }
  /** First-use hint `name` done (LEARN_KEY): never drawn again on this browser. The Week sheet's go with the edit's own
   *  re-draw; the pitch's at once (a C dropped off a starter draws nothing). */
  function learn(name) {
    const { HINTS, S, ctx } = V;
    if (S.learnt.has(name)) return;
    S.learnt.add(name);
    ctx.api?.local?.set?.(LEARN_KEY, JSON.stringify([...S.learnt]));
    for (const [n, k] of HINTS) if (k === name) n.hidden = true;
  }

  const gwNow = (P) => {
    const { ctx } = V;
    return viewedGw(ctx, P);
  };
  const { renderRules, ruleSheet, clearAll } = ruleControls(V, gwNow);
  const setGw = (g) => {
    const { ctx } = V;
    const P = plan(ctx);
    const known =
      ctx.bundle?.entry?.history?.some((week) => week.gw === g && g < ctx.data.gw) || ctx.data?.horizon.includes(g);
    if (!known) {
      if (!P) return;
      // a GW past your plan (Settings → Plan ahead): how to plan it, or that every plan reaching it is locked (edgeTicks)
      const n = P.reach.indexOf(g) + 1;
      if (n > 0 && g > P.end) toast(lockedFrom(P, n) ? COPY.weekLocked(g) : COPY.weekOff(g, P.gws.length), 'info');
      else if (g > P.end) toast(`${COPY.forecastEdge(g)} Plans cover ${span(P.gws)}.`, 'info');
      return;
    }
    const b = ctx.store.get('bringing');
    if (b && b.g !== g) stopChoosing(ctx);
    ctx.store.set('gw', g);
  };
  const { outerH, fitBlock, fitHead, fitPitch } = viewportFit(V, { paintDeadline, paintPlanStatus });
  /** Choices placed again where the pitch's rows moved (resize, web fonts, a two-line fixture); focus stays on a tab,
   *  edge or token. */
  function redeck() {
    const { S, placeHint, renderDecks } = V;
    if (S.landing) return; // cards still moving: placed once landed (landMotion)
    const keys = focusedKeys();
    renderDecks();
    placeHint();
    keepFocus(keys);
  }
  /** Store changes re-render once per task (a plan change inside a render must not re-enter it), but not while a finger
   *  is down (S.down: a background landing would replace the element under the gesture and strand it); it waits for the
   *  lift (lifted). Nor while a large sheet covers the screen: once, when it goes (uncovered). part 'mem': only plan
   *  memory changed; a change that leaves the plan view as drawn (plan: a saved echo of the document) draws nothing. */
  const schedule = (part = 'all') => {
    const { S, ctx } = V;
    S.part = !S.queued || S.part === part ? part : 'all';
    if (S.queued) return;
    S.queued = true;
    queueMicrotask(() => {
      S.queued = false;
      if (S.down.size || covered()) S.held = true;
      else if (S.part === 'pair' && S.drawn && plan(ctx) === S.drawn) renderPair();
      else if (S.part !== 'mem' || !S.drawn || plan(ctx) !== S.drawn) render();
    });
  };
  /** A large sheet covers the screen (app.js createSheets: .sheet-large) unless the Week sheet is the top one (app.js
   *  sync: sheets under the top one are inert): render draws it (renderWeek), so it keeps drawing at its large detent;
   *  a sheet over it holds it as the screen until it is top again (inert gone: weekSheet has `uncovered` watch it). */
  const covered = () => {
    const { S, shell } = V;
    return !!shell?.classList.contains('sheet-large') && !(S.week && !S.week.sheet.el.inert);
  };

  // ---------------------------------------------------------------- render

  /** The avatar (opens the You sheet): grey initials, a dot only when the plan isn't up to date (amber: updating or
   *  stale; hollow: offline). */
  function paintAvatar() {
    const { avatar, ctx } = V;
    const e = ctx.bundle?.entry;
    const st = ctx.status();
    fill(avatar, initials(e), st.tone === 'fresh' ? null : h('span.ah-dot', { class: st.tone }));
    avatar.setAttribute('aria-label', `You${e?.team_name ? ` · ${e.team_name}` : ''} · ${st.text}`);
  }
  /** The header: Help left, the team's name centred over the GW line (owner, 2026-10-22), the avatar (DESIGN_V2 §3.1). */
  function renderHead() {
    const { avatar, ctx, head, setBtn } = V;
    const team = ctx.bundle?.entry?.team_name ?? '';
    if (head.querySelector('.ah-team')?.textContent === team) return;
    if (globalThis.document) document.title = team ? `${team} · Forkcast` : 'Forkcast';
    // (the team's name alone: the window's total and the week's free transfers and bank went, the card's row has the
    // week's; owner, 2026-11-12, "remove 'gw11-14 229.6xp' and '1 free transfer …' from all phones")
    fill(head, pageName(team), setBtn, h('div.ah-hmid', null, h('div.ah-team', null, team)), avatar);
  }
  /** "Sat 10 Oct at 13:00 (4d 17h)": the deadline of GW g, the week on the card (owner, 2026-11-05: "no deadline here
   *  why"); data-gw is the GW last drawn (the harness waits on it). */
  function renderGwLine(g, A) {
    const { S, gwline } = V;
    S.dl = { g, A };
    gwline.dataset.gw = g;
    if (!paintPlanStatus()) paintDeadline(g, A);
  }
  /** GW g's deadline on the card: "Sat 13:00 · 4d 17h" (tick() runs the countdown). */
  function paintDeadline(g, A) {
    const { ctx, dlEl, gwline } = V;
    const info = deadlineInfo(deadlineOf(ctx.bundle, A, g));
    gwline.classList.remove('ah-planning');
    // "Sat 10:00 · 1d 11h", no "GW6" before it (the selected tile names the week; the prefix wrapped at 375 with larger
    // text); its title names the GW. "Deadline" is said, not shown (owner, 2026-10-22), leaving room for the window's
    // total.
    fill(
      dlEl,
      info.date
        ? [
            h('b', null, info.left <= 0 ? 'Deadline passed' : [h('span.sr-only', null, 'Deadline '), info.short]),
            h('span.ah-dl', { class: info.tone }, countdownParts(info)),
          ]
        : null,
    );
    dlEl.title = info.date ? `Gameweek ${g} deadline: ${info.long}` : '';
  }
  const { planWait, replanning, waitNow, paintWait, paintDim, waited, clockShown, waitClock } = screenWait(V);
  /** The strip's wait line (paintWait) says how far a re-plan is; the GW line keeps GW A's deadline. → false (none
   *  shows) */
  function paintPlanStatus() {
    const { gwline } = V;
    // every wait is told in one place, the wait line (paintWait), the first plan's too (owner, 2026-10-28)
    gwline.classList.remove('ah-planning');
    return false;
  }
  /** Each second: the countdown, an edit's pending toast (pendingTick), the checks' clock (waitClock), the choices once
   *  their checks stop landing (weekSettled's bound), and a re-render once GW A's deadline passes. */
  function tick() {
    const { S, ctl, ctx, dlEl, fitFacts, keepGwLine, pitchHost, strip } = V;
    const was = dlEl.querySelector('.ah-dl')?.textContent;
    if (!ctl.hidden && waitNow()) paintPlanStatus();
    paintWait();
    pendingTick(ctx);
    if (S.wait)
      for (const c of [strip, pitchHost, S.week?.host].flatMap((x) => [...(x?.querySelectorAll('.ah-wclock') ?? [])]))
        c.textContent = clockShown(c);
    // refit the checks for a clock of more digits ("10:00")
    if (S.wait && S.line && waited().length !== S.line.n) {
      S.line.n = waited().length;
      fitFacts();
    }
    const due = S.drawn && S.M && !S.M.settled ? settleDue(S.M.key) : null;
    if (due != null && Date.now() >= due) schedule('pair');
    const dl = dlEl.querySelector('.ah-dl');
    if (dl && S.dl) {
      const info = deadlineInfo(deadlineOf(ctx.bundle, S.dl.A, S.dl.g));
      fill(dl, countdownParts(info));
      dl.className = `ah-dl ${info.tone}`;
      // a new countdown form ("1d 0h" to "23h 59m") refits the header's line (keepGwLine)
      if (dl.textContent !== was) keepGwLine();
    }
    if (isLive(ctx) !== S.live) {
      S.live = isLive(ctx);
      render();
    }
  }

  /** The focused control of each part the plan redraws (ui.focusKey: a choice, its +, a transfer, the week line; a +
   *  that made a transfer finds it), refocused once drawn (keepFocus); the Week sheet's in its rows, never another
   *  sheet's. */
  const hosts = () => {
    const { S, decks, strip } = V;
    return [strip, decks, S.week?.host].filter(Boolean);
  };
  const focusedKeys = () =>
    hosts().map((x) => [
      x,
      x.contains(document.activeElement) ? (focusKey(document.activeElement) ?? '[data-focus-home]') : null,
    ]);
  /** …a control gone, keyless (a choice's +, Your rules' Remove, Hide) or hidden (ui.refocus): focus goes to the week
   *  line on the screen (its focus home), the sheet itself in the Week sheet. */
  const keepFocus = (keys) => {
    const { S, strip } = V;
    for (const [x, key] of keys)
      if (key && x.isConnected)
        refocus(x, key, x === S.week?.host ? S.week.sheet.el : strip.querySelector('[data-focus-home]'));
  };
  /** A suggested plan's solve landed (forkPump, pairChanged) on the plan view drawn: only the week line, the pitch's
   *  choices and an open Week sheet redraw. */
  function renderPair() {
    const { S, placeHint, renderDecks } = V;
    const P = S.drawn,
      w = weekOf(P, gwNow(P));
    if (!w) {
      render();
      return;
    }
    const keys = focusedKeys();
    renderWeek(P, w);
    renderDecks();
    placeHint();
    keepFocus(keys);
  }

  function render() {
    const {
      S,
      asksHost,
      closePlace,
      ctl,
      ctx,
      decks,
      dlEl,
      landMotion,
      noticeSaid,
      pitchHost,
      placeHint,
      renderDecks,
      renderPdBtn,
      renderPitch,
      renderRail,
      renderTotal,
      strip,
      ticks,
      totLine,
      totSaid,
      totalEl,
      weekSheet,
    } = V;
    const b = ctx.bundle;
    S.drawn = null;
    if (!b) return;
    paintAvatar();
    renderHead();
    if (b.state === 'offline-data' || !b.entry) {
      showPitch(false);
      fill(strip, h('p.m-para.ah-pre', null, COPY.preseason));
      closePlace(false);
      [dlEl, totLine, asksHost, pitchHost, decks, ticks, totalEl, totSaid, noticeSaid].forEach((x) => {
        fill(x);
      });
      S.week?.sheet.close();
      ctl.hidden = true;
      return;
    }
    ctl.hidden = false;
    V.renderHistory();
    const selected = ctx.store.get('gw');
    const historical = b.entry.history?.find((week) => week.gw === selected && selected < ctx.data.gw);
    if (!historical) showPitch(false);
    for (const tile of V.rail.parentElement.querySelectorAll('.ah-history button')) {
      tile.setAttribute('aria-pressed', String(!!historical && Number(tile.dataset.gw) === selected));
    }
    const P = plan(ctx);
    if (historical) return showHistorical(historical, P);
    if (!P) return renderBaking();
    const g = gwNow(P);
    const w = weekOf(P, g);
    if (!w) return renderBaking();
    S.drawn = P; // plan view on screen (schedule)
    S.drawnGw = g; // …of this week (show)
    // a landing not drawn yet (FLASH), this team's (setFlash)
    const fresh = FLASH && FLASH.at !== S.flashAt && FLASH.team === `${P.entry}|${P.A}` ? FLASH : null;
    if (fresh) S.flashAt = fresh.at;
    const keys = focusedKeys();
    // a sheet's ask (openRules): the Week sheet at Your rules, once this draw is done
    if (takeRulesAsk(g)) queueMicrotask(() => weekSheet(g, 'rules'));
    renderGwLine(g, P.A);
    renderRules(P);
    renderWeek(P, w);
    S.snap = null; // cards as they stood, set by mountHere for landMotion
    renderPitch(P, w);
    V.paintChoosing(P, w);
    renderRail(P, g);
    renderTotal(P);
    renderPdBtn();
    if (!V.fitKey || !V.fitDrawn) fitPitch();
    renderDecks();
    placeHint(P, w);
    keepFocus(keys);
    landMotion(fresh, g);
    if (fresh) {
      // ...tint once (m.css .m-shimmer.once; none under Reduce Motion): changed tiles, the week line after a transfer
      // of the viewed week, rows of an open Week sheet
      const tint = (x) => {
        x.classList.add('m-shimmer', 'once');
        setTimeout(() => x.classList.remove('m-shimmer', 'once'), 950);
      };
      for (const t of ticks.querySelectorAll('.ah-tick')) if (fresh.gws.includes(Number(t.dataset.gw))) tint(t);
      const line = strip.querySelector('[data-row="week"]');
      if (line && fresh.rows?.[g]?.length) tint(line);
      for (const r of S.week?.host.querySelectorAll('.ah-mrow') ?? [])
        if (fresh.rows?.[g]?.includes(`${r.dataset.out}>${r.dataset.in}`)) tint(r.querySelector('.ah-fg') ?? r);
      // ...and the viewed week's changed cards, on their name plates (the card itself is see-through: the turf)
      for (const id of fresh.cards?.[g] ?? []) {
        const pn = pitchHost.querySelector(`.pm-card[data-id="${id}"] .pm-pn`);
        if (pn) tint(pn);
      }
    }
  }

  const { pendingRail, renderBaking } = firstPlanScreen(V, { setGw, renderGwLine, planWait, paintWait, fitPitch });
  const { showPitch, showHistorical } = historicalPitch(V, { fitPitch, pendingRail, render });

  const { driftRoom, owes, priceDrift, heldOrder, weekModel, plansHeading, plansListed } = viewedWeekModel(V);

  /**
   * The plan on the screen: week line (renderLine), choices on the pitch (renderDecks, once mounted: S.M) and open
   * Week sheet (drawWeek), all from one model of the viewed week (weekModel): one order of choices (heldOrder), one
   * +'s re-flow hold (addOnce).
   */
  function renderWeek(P, w) {
    const { S, cheerEl, ctx, drawWeek, renderLine, sayCarried } = V;
    const M = weekModel(P, w);
    S.M = M;
    renderLine(P, w, M);
    if (S.week) drawWeek(P, w, M);
    S.tint = null; // the transfer a + made is tinted on its first draw only (xferRow)
    // addOnce ignores a + tapped this soon after the choices re-flowed: the first draw after a + or the list's re-sort
    // (S.addAt), never a later one that moved nothing (else a + went unanswered while other plans landed)
    if (S.addAt && !(S.flowAt >= S.addAt)) S.flowAt = Date.now();
    sayCarried(P);
    pendingAgain(ctx, P.mem);
    // the line every GW: last, so a toast above (a reopened check's, with its Undo) never takes its place at once; through
    // a wait with a plan in it (waitNow), its first line until a step is in, then its second
    // (its second stays up CHEER_MS more once the wait ends: owner, 2026-10-28)
    const W = waitNow(),
      waiting = !!W?.plan;
    if (waiting) S.act2 = 'due';
    const late = !waiting && S.act2 === 'due';
    if (late) S.act2 = 'said';
    sayCheer(ctx, P, cheerEl, waiting || late, W?.done || late ? 1 : 0, { linger: late });
  }
  return {
    pageName,
    resetTap,
    resetSheet,
    learn,
    gwNow,
    setGw,
    outerH,
    fitBlock,
    fitHead,
    fitPitch,
    redeck,
    schedule,
    covered,
    paintAvatar,
    renderHead,
    renderGwLine,
    paintDeadline,
    replanning,
    paintPlanStatus,
    tick,
    hosts,
    focusedKeys,
    keepFocus,
    renderPair,
    render,
    renderBaking,
    renderRules,
    ruleSheet,
    clearAll,
    driftRoom,
    owes,
    priceDrift,
    heldOrder,
    renderWeek,
    waitNow,
    paintWait,
    paintDim,
    weekModel,
    waited,
    clockShown,
    waitClock,
    plansHeading,
    plansListed,
  };
}
