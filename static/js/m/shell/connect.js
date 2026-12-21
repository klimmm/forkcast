// Connect screen and the first bundle load for a new team.

import * as engine from '../../plan/engine.js';
import * as ui from '../../ui.js';
import { fill, h } from '../../ui.js';
import * as api from '../api.js';
import * as calls from '../calls.js';
import { freshSquad } from '../fresh-squad.js';
import { isExact, pinHits, pinRoll, pinSell, rollKeeps } from '../memory.js';
import { COPY as PICK, readId, teamPicker } from '../picker.js';
import { mountTeamFinder } from '../team-finder.js';
import { $ } from './sheets.js';
import { horizonOf } from './store.js';

const wait = (ms) => new Promise((res) => setTimeout(res, ms));
/** @typedef {{gw: number, source?: number[], target: number[], remainingFt?: number, bank?: number}} FinderTransfer */
/** Plan progress in one line: "Planning GW6–9", "Planning…" before the GWs are known. */
const planning = (gws) => (gws?.length ? `${calls.COPY.waitWord} ${calls.COPY.span(gws)}` : `${calls.COPY.waitWord}…`);

/** A wait's lines (calls.waitFacts) in `el` (.m-facts: Connect's under its bar, Ahead's cheer slot for the whole wait),
 *  in the page's paper and ink, not a toast's: all in one paragraph where they fit the panel's two lines (owner,
 *  2026-10-29), else `one` alone (calls.waitFact), faded in as it changes. → whether a line shows */
export function factPanel(el, lines, one = lines?.at(-1)) {
  el.hidden = !lines?.length;
  if (!lines?.length) return false;
  const para = (ls) =>
    h(
      'p',
      null,
      ls.flatMap(([pre, num, post], i) => [i ? ' ' : '', pre, h('b', null, num), post]),
    );
  const was = el.textContent,
    key = `${lines.map((l) => l.join('')).join(' ')}|${one?.join('')}|${el.clientWidth}`;
  if (el._facts !== key) {
    el._facts = key;
    fill(el, para(lines));
    if (lines.length > 1 && one && el.firstChild.getBoundingClientRect().height > el.clientHeight + 0.5)
      fill(el, para([one]));
    if (el.textContent !== was && !ui.reduceMotion())
      el.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
  }
  return true;
}

export function createConnect({ ctx, gate, screen, loader, readLookahead, fetchBundle, pollMs, enter }) {
  const { sheets, store } = ctx;
  let loading = 0;
  const SLOW_MS = 12000;
  const FIRST_RETRY_MS = 3000; // a first load's server error is asked again once after this (fetchFirst)
  const SLOW_COPY = 'Still loading: a slow connection can take a minute or two.';

  function showGate(...kids) {
    sheets.closeAll();
    gate.hidden = false;
    gate.className = 'm-gate';
    document.documentElement.classList.add('m-gated');
    // the plan behind Connect takes no tap, focus or reading (VoiceOver reached its rows under a class-only gate)
    screen.el.inert = true;
    fill(gate, ...kids);
  }
  function hideGate() {
    // a straight swap to the plan, no cross-fade of the landing
    document.documentElement.classList.remove('m-gated');
    screen.el.inert = false;
    gate.hidden = true;
    gate.className = 'm-gate';
    gate.replaceChildren();
  }

  /** Keep the page scrollable above the iOS keyboard (visualViewport shrinks: m.css pads by --kb). */
  const vv = globalThis.visualViewport;
  const kbSync = () => gate.style.setProperty('--kb', `${Math.max(0, innerHeight - vv.height - vv.offsetTop)}px`);
  vv?.addEventListener('resize', kbSync);
  vv?.addEventListener('scroll', kbSync);

  /** "Where do I find my ID?": the FPL address with the ID marked. */
  function whereSheet(example) {
    sheets.open({
      title: PICK.where,
      detent: 'small',
      build(body) {
        body.append(
          h('p.m-para', null, 'On the FPL site open ', h('b', null, 'Points'), ' and look at the address:'),
          h(
            'p.m-idurl.m-num',
            null,
            'fantasy.premierleague.com/entry/',
            h('b', null, example || '1234567'),
            '/event/…',
          ),
          h('p.m-foot.m-idnote', null, 'You can paste the whole address into the field.'),
        );
      },
    });
  }

  /** Connect (DESIGN_V2 §3): the promise, the team picker (team name with live search, or Team ID; a pasted entry URL is
   *  read), Find my team under it ("Finding…" while it looks), Where do I find my ID?, what it costs, the Recent list,
   *  About Forkcast, the not-affiliated line. The first load keeps the form (dimmed) with one progress line (.m-prog). */
  function showConnect({ error = '', tone = '', retry = null, value = '' } = {}) {
    clearTimeout(loader.timer);
    const err = h(
      'div.m-err',
      { class: tone, role: 'alert' },
      error,
      retry ? h('button', { type: 'button', onClick: retry }, 'Retry') : null,
    );
    const picker = teamPicker(ctx, {
      value,
      onPick: (id) => firstLoad(id),
      onWhere: (id) => whereSheet(id),
      recent: 3,
    });
    // an error about what was typed clears as you type again
    picker.field.addEventListener('input', () => err.replaceChildren(), { once: true });
    const go = h('button.m-primary.lg', { type: 'button', onClick: () => picker.submit() }, 'Find my team');
    const where = h(
      'button.m-where',
      { type: 'button', onClick: () => whereSheet(readId(picker.field.value)) },
      PICK.where,
    );
    // About Forkcast under it all (sheets/about.js landing; owner, 2026-10-14); its own Find my team at its foot brings
    // you back to the field
    const land = calls.HELP_OFF ? null : h('div.m-land');
    const start = () => {
      gate.scrollTo({ top: 0 });
      if (picker.field.value.trim()) picker.submit();
      else picker.focus();
    };
    if (land)
      import('../sheets/about.js').then((m) => land.replaceWith(m.landing(ctx, { start }))).catch(() => land.remove());
    const finder = api.LOOPBACK.has(location.hostname) ? h('section.m-inline-finder') : null;
    if (finder) mountTeamFinder(finder, firstLoad);
    const freshMode = h('input', { type: 'checkbox' });
    showGate(
      h('div.m-wordmark', null, h('h1', null, 'Forkcast')),
      // an error sits right under its field
      h(
        'div.m-form',
        null,
        picker.el,
        err,
        h('div.m-go', null, go),
        where,
        h(
          'button.m-secondary',
          {
            type: 'button',
            onClick: () => showGate(freshSquad(showConnect, firstLoad, readLookahead(null), freshMode.checked)),
          },
          'Build a fresh squad',
        ),
        h('label', null, freshMode, ' Use solver --fresh mode (one-week lookahead)'),
      ),
      finder,
      h('div.m-prog', { 'aria-live': 'polite' }),
      picker.recent,
      ...(land ? [land] : []),
      h('p.m-legal', null, calls.COPY.whyLegal),
    );
    setTimeout(() => {
      if (!gate.classList.contains('loading')) picker.focus();
    }, 350);
  }

  /** First load of a team (Connect, Switch team, a recent row): the form stays dimmed with "Finding team 3604308…" until
   *  found; then Ahead, its squad on the pitch while the plan solves (ahead.js tellStory; owner, 2026-10-27). Only a
   *  forecast still updating keeps the form, with "Planning GW6–9" and a sweeping bar. */
  /** @param {string | number} entryId @param {FinderTransfer} [transfer] */
  async function firstLoad(entryId, transfer) {
    const entry = String(entryId);
    const guest = entry === api.GUEST_ENTRY;
    const my = ++loading;
    store.set('finderMessage', null);
    clearTimeout(loader.timer);
    // Change team from a team on screen: a failed lookup goes back to that team, its reason in a toast (Retry where it
    // may work next time)
    const was = gate.hidden && store.get('bundle') ? store.get('entry') : null;
    if (gate.hidden) showConnect({ value: guest ? '' : entry });
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    gate.classList.add('loading');
    const go = $('.m-go .m-primary', gate);
    if (go) {
      go.disabled = true;
      go.textContent = 'Finding…';
    }
    const prog = $('.m-prog', gate);
    // the wait's line under the bar (factPanel), its room kept from the tap on (m.css): nothing under moves
    const facts = h('div.m-facts');
    /** Line and bar for bundle b (none yet: "Finding team 3604308…"; then "Planning GW6–9"), then b's wait line. */
    const show = (b) => {
      fill(
        prog,
        h(
          'p.m-prog-t.m-num',
          null,
          b ? planning(b?.meta ? horizonOf(b.meta) : null) : guest ? 'Opening Plan Ahead…' : `Finding team ${entry}…`,
        ),
        h('div.m-bar', { 'aria-hidden': 'true' }, h('i.m-eta.sweep')),
        b?.state === 'updating' ? h('p.m-prog-t.warn', null, calls.COPY.updating) : null,
        facts,
      );
      factPanel(facts, calls.waitFacts(b), calls.waitFact(b));
    };
    const back = (e) => {
      if (my !== loading) return;
      const retry = api.isDown(e) || e.status >= 500 ? () => firstLoad(entry, transfer) : null;
      if (was != null && String(was) !== String(entry) && store.get('entry') === was) {
        hideGate();
        loader.schedule(pollMs(store.get('bundle')));
        ui.toast(api.plain(e, { entry }), 'warn', retry ? { action: { label: 'Retry', onClick: retry } } : {});
        return;
      }
      showConnect({ error: api.plain(e, { entry }), retry, value: guest ? '' : entry });
    };
    show(null);
    // a slow tunnel's first bundle (api.FIRST_BUNDLE_TIMEOUT_MS) is on its way: said under the line after SLOW_MS
    const slow = setTimeout(() => {
      if (my === loading && $('.m-prog-t', prog)) prog.append(h('p.m-prog-t.m-prog-slow', null, SLOW_COPY));
    }, SLOW_MS);
    // a server error or the service away is asked once more, FIRST_RETRY_MS on, before Connect says so with its Retry
    // (owner, 2026-10-28: "Retry first load once"); null where another load took over
    const fetchFirst = async (opts) => {
      try {
        return await fetchBundle(entry, opts);
      } catch (e) {
        if (!(api.isDown(e) || e.status >= 500)) throw e;
        await wait(FIRST_RETRY_MS);
        return my === loading ? fetchBundle(entry, opts) : null;
      }
    };
    let b;
    try {
      b = await fetchFirst();
    } catch (e) {
      return back(e);
    } finally {
      clearTimeout(slow);
    }
    if (my !== loading) return;
    if (b.state === 'offline-data' || !b.entry) return enter(entry, b); // no next GW: nothing to plan
    // in at once (Ahead asks the plan and says how far); with the forecast still updating, wait for it
    while (b.state === 'updating') {
      show(b);
      await wait(pollMs(b));
      if (my !== loading) return;
      try {
        b = await fetchFirst({ prev: b });
      } catch (err) {
        return back(err);
      }
      if (my !== loading) return;
    }
    return enter(entry, b, {
      reveal: true,
      beforeReveal: transfer ? () => applyFinderTransfers(transfer, () => my === loading) : null,
    });
  }

  /** @param {FinderTransfer} transfer @param {() => boolean} current */
  async function applyFinderTransfers({ gw, source, target, remainingFt, bank }, current) {
    const data = ctx.data;
    const before = new Set(data.base.squad.map((p) => p.id));
    const wanted = new Set(target);
    const fail = (message) => store.set('finderMessage', message);
    if (data.gw !== gw || (source && (source.length !== before.size || !source.every((id) => before.has(id))))) {
      return fail(
        `The published team no longer matches the GW${gw} search result. Search again to check the latest squad.`,
      );
    }
    const moves = engine.pairMoves(
      [...before].filter((id) => !wanted.has(id)),
      target.filter((id) => !before.has(id)),
      engine.playerLookup({ base: data.base, players: data.players }),
    );
    if (
      moves.some((move) => move.out == null || move.in == null) ||
      (remainingFt == null && moves.length > data.base.ft)
    ) {
      return fail('The squad or free transfers have changed. Search again before applying the moves.');
    }
    const draft = moves.reduce((d, m) => engine.applyMove(d, gw, m.out, m.in), engine.createDraft());
    const check = engine.evaluate({ base: data.base, players: data.players, draft, horizon: [gw] });
    if (!check.ok) return fail('These transfers no longer fit the current squad and prices.');
    const expected = check.gws[0];
    if (
      (remainingFt != null && expected.ft - expected.used !== remainingFt) ||
      (bank != null && Math.round(expected.bank * 10) !== Math.round(bank * 10))
    )
      return fail('The published team and current prices no longer give the draft’s bank and free transfers.');
    if (!moves.length && remainingFt == null) return;
    const [ahead, { edit, snapshot, restore }] = await Promise.all([
      import('../ahead.js'),
      import('../ahead/edits/say.js'),
    ]);
    if (!current()) return;
    store.set('finderMessage', `Opening GW${gw} with transfers…`);
    const progress = $('.m-prog-t', gate);
    if (progress) progress.textContent = `Applying GW${gw} transfers…`;
    const deadline = Date.now() + 30000;
    const settledPlan = async () => {
      while (current() && Date.now() < deadline) {
        const plan = ahead.plan(ctx);
        if (plan && !plan.healing) return plan;
        await wait(150);
      }
      return null;
    };
    let plan = await settledPlan();
    if (!current()) return;
    if (!plan) return fail('Forkcast is still loading this plan. Try opening the transfer result again.');
    const original = snapshot(ctx);
    const confirmed = (week) =>
      week?.squad.length === wanted.size &&
      week.squad.every((id) => wanted.has(id)) &&
      week.ft === expected.ft &&
      week.used === expected.used &&
      week.hits === expected.hits &&
      week.bank != null &&
      Math.round(week.bank * 10) === Math.round(expected.bank * 10);
    if (remainingFt != null) {
      // A matching suggestion can change on the next solve. Save the exact
      // sales and cap this week at those moves, including a zero-move roll.
      const label = `RMT squad for GW${gw}`;
      const sales = moves.map((move) => pinSell(move.out, gw, plan.end, { in: move.in, week: true }));
      const roll = pinRoll(gw, sales.length);
      const hits = expected.hits > 0 ? [pinHits(expected.hits, gw)] : [];
      const weekSales = (p) => p.pins.filter((pin) => Number(pin.gw) === gw && (pin.kind === 'sell' || isExact(pin)));
      const saved = (p) => {
        const existing = weekSales(p);
        const limit = p.pins.find((pin) => pin.id === roll.id);
        return (
          limit &&
          rollKeeps(limit) === sales.length &&
          existing.length === sales.length &&
          sales.every((sale) => existing.some((pin) => pin.id === sale.id && pin.in === sale.in)) &&
          confirmed(ahead.weekOf(p, gw))
        );
      };
      if (saved(plan)) return store.set('finderMessage', null);
      const drop = weekSales(plan)
        .filter((pin) => !sales.some((sale) => sale.id === pin.id))
        .map((pin) => pin.id);
      if (!edit(ctx, { pins: [...sales, roll, ...hits], drop, from: gw, what: label, text: () => label })) {
        return fail('Forkcast could not apply the draft squad.');
      }
      plan = await settledPlan();
      if (!current()) return;
      if (plan && saved(plan)) return store.set('finderMessage', null);
      restore(ctx, original);
      return fail('Forkcast could not apply the draft squad with the expected bank and free transfers.');
    }
    let changed = false;
    while (current() && plan) {
      const week = ahead.weekOf(plan, gw);
      if (confirmed(week)) return store.set('finderMessage', null);
      const next = moves.find(
        (m) =>
          !week?.moves.some(({ out, in: inn }) => out === m.out && inn === m.in) &&
          !ahead.addYours(ctx, plan, gw, m.out, m.in).problem,
      );
      if (!next || !ahead.sellFrom(ctx, gw, next.out, next.in, { week: true })) break;
      changed = true;
      plan = await settledPlan();
      if (!ahead.weekOf(plan, gw)?.moves.some(({ out, in: inn }) => out === next.out && inn === next.in)) break;
    }
    if (!current()) return;
    if (changed) restore(ctx, original);
    fail('Forkcast could not apply all the transfers with the expected bank and free transfers.');
  }

  function cancelConnect() {
    loading++;
  }

  return { applyFinderTransfers, cancelConnect, firstLoad, hideGate, showConnect };
}
