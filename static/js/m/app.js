// Forkcast shell (static/m/index.html): hash router, shared store, sheet manager, Connect screen, bundle loader with
// its state banner, first load's progress line (IPHONE_DESIGN, DESIGN_V2 §3; ACCESS_V2: no pairing, a typed Team ID is
// the whole onboarding). Ahead is the one screen (#/ahead?gw=8 canonical; #/week or a bare #/ land there); screen and
// sheets are separate modules that plug in as below.
//
// ================================================================ SCREEN MODULE CONTRACT
// static/js/m/ahead.js (Ahead):
//   export function mount(el, ctx) → handle | void
//   export const css = '/css/…'                optional; linked once, before the first mount
// el      the screen's empty <section class="m-screen">; it owns its children and scrolls. Put <div
// data-banner-slot></div> under the header for the state banner (else it goes first in el).
// handle  {update?(why), show?(), hide?(), unmount?()}: update gets why = 'bundle' (a new bundle), 'chips' or
// 'conn'; show once laid out; unmount before the shell drops the screen (team switch, re-mount: without update the
// shell re-mounts on 'bundle').
// mount runs once a bundle exists (any state: the screen draws its own planning/skeleton state while the plan memory
// asks its plan). Shared state (selected GW…) goes through ctx.store.
//
// SHEET MODULES static/js/m/sheets/<name>.js (you, why, player, replace, wish, chips, about, sub; each in MODULES):
// export function open(ctx, ...args) → sheet      via ctx.openSheet(name, ...args); built with ctx.sheets.open();
// #/player/<id> calls openSheet('player', id).
//
// ctx (one live object; getters return current values)
// bundle     GET /api/m/bundle data (§7.4 shape) or null: the team, players and forecast; no plan (the page asks its
// own: memory model)
// data       derived from bundle in derive() (null with it): {rows, byId: Map(id → row), players (/api/players-shaped:
// {horizon: xpGws, players: rows}), base (engine `base`: season, entry_id, gw, squad [row + sell_price,
// purchase_price], bank, ft, chips_available, chips_used, horizon), lineup ({xi, bench, captain, vice}: the entry's FPL
// picks when the bundle has them, else engine.bestXI), gw (next deadline GW), horizon ([gw…], the plan's weeks), reach
// ([gw…gw+3], the longest plan's), xpGws ([gw…forecast_edge]), noise, seeds (or null), receivedAt (ms)}
// store      get(key), set(key, value) | set({k: v}), on(key, fn(value, prev)) → off, persist(key, fallback)
// (localStorage fc:s:<key>). Shell keys: entry (connected team ID, string); gw (selected GW: #/ahead?gw=; none = GW A,
// the next deadline); conn {state: 'ok'|'updating'|'offline-data'|'offline', at (ms this phone first got the data it
// shows), error | null}. bundle.state 'offline-data' = no next GW (pre-season / season over): no entry or players; the
// screen says "No deadline coming up".
//   api        static/js/m/api.js (request, getBundle, solve with 700 ms polling, putMemory, plain …)
// sheets     open({title, sub, detent: 'small'|'medium'|'large', detents, build(body, sheet), onClose, label, cls,
// close: true, fit: false}) → sheet {el, body, detent, setDetent(d), close()}; closeAll(), depth(), top(),
// afterPop(fn). At most 2 deep: a third replaces the top. Each is a history entry (Back closes it). None is aria-modal:
// while one is up the page and sheets under it are inert. fit: medium detent no taller than the content.
// navigate(name, params, {replace, top})   'ahead' ({gw}) | 'player' ({id}); top: Ahead at its top (default: !replace)
//   openSheet(name, ...args)            load sheets/<name>.js once (MODULES), call its open(ctx, ...args)
//   engine     static/js/plan/engine.js      calls   static/js/m/calls.js
//   kits       static/js/plan/kits.js        pitch   static/js/plan/pitch.js (mountPitch for phones)
//   ui         static/js/ui.js (h, svg, fmt, toast …; m.css restyles toasts for the phone)
//   status()   {tone: 'fresh'|'amber'|'none', text}: the avatar dot
// refresh({hard}) → Promise<bundle|null>   re-fetch (hard = ?refresh=1: refetch the entry); failures show
// as banner or toast, never reject
//   connect(entry)                      switch team: first load for that ID
// signOut() → {name} | null           this device forgets the team (entry, local mirror; server plan memory stays,
// recent chips keep it), shows Connect
// teamPicker(opts)                    ./picker.js teamPicker(ctx, opts): the team picker Connect and Switch team share
// weeks() → n | null · setWeeks(n)    Settings → Plan ahead: the weeks asked for this team (weeksOf); a new pick is
// kept per team in this browser and the bundle asked at once
// gap() → {now, later} · setGap(g)   Settings → Solver gap: GW A's relative MIP gap and every later round's (gapOf),
// kept in this browser, ridden on every solve through data.gap (memory.planValues)
// presolveOn() → bool · setPresolve(on)   Settings → Solve ahead: solves asked before a tap (ahead/presolve.js, choices
// prepNext), kept in this browser; off by default
//   reveal     true during the first mount after Connect's first load
//   (local vs remote, for dev-only entries: api.access())

import * as engine from '../plan/engine.js';
import * as kits from '../plan/kits.js';
import * as pitch from '../plan/pitch.js';
import * as ui from '../ui.js';
import * as api from './api.js';
import * as calls from './calls.js';
import { buildFreshSquad } from './fresh-squad.js';
import { attach, release as releaseMemory } from './memory.js';
import { teamPicker } from './picker.js';
import { createBundleLoader } from './shell/bundle-loader.js';
import { createConnect, factPanel } from './shell/connect.js';
import { createRefreshControls } from './shell/refresh-controls.js';
import { createRouter, openingWeek } from './shell/router.js';
import { createScreenHost } from './shell/screen-host.js';
import { $, createSheets } from './shell/sheets.js';
import { createStore, derive, reachOf } from './shell/store.js';
import { readDraftTransfer, takeFinderTransfer } from './team-finder.js';

const SCREEN = 'ahead';

// ================================================================ store

const store = createStore({ bundle: null, data: null, gw: null, conn: { state: 'ok', at: NaN, error: null } });
store.persist('entry', null);

/** Settings → Plan ahead (owner, 2026-10-14): the weeks picked for team `entry`, in localStorage (the bundle request
 *  needs it before plan memory is known). */
const HORIZON_KEY = (entry) => `fc:horizon:${entry}`;
/** The weeks to ask `entry`'s bundle for: the pick within b's locks and reach (calls.planWeeks; the server falls back
 *  alike); null without a pick and a bundle. */
/** Settings → Solver gap (owner, 2026-11-03, "add solver gap to settings, also relax solver gap for future rounds"):
 *  every round exact by default, no --gap or --later-gap passed (owner, 2026-11-09, "what the fuck is
 *  '--later-gap=0.001' - remove it": TORPEDO's GW11-14 plan 1.00 → 0.68 s exact, every week's transfers the same; its
 *  GW12 card solve 1.64 s both ways; was 0.1% for the later rounds since 11-03), in localStorage for every team. */
// (a new key, owner 2026-11-06: one browser's stored 1% against the default's 0.1% was two ways of solving one team)
const HIT_COST_KEY = 'fc:hit-cost';
const LOOKAHEAD_KEY = 'fc:lookahead';
const numericOverride = (key) => {
  const saved = api.local.get(key);
  return saved == null ? null : Number(saved);
};
const readLookahead = (standard) => {
  const saved = numericOverride(LOOKAHEAD_KEY);
  return saved === standard ? null : saved;
};
let guestBuildController = null;
async function rebuildGuest(lookahead) {
  if (guestBuildController) return;
  const controller = new AbortController();
  guestBuildController = controller;
  const { signal } = controller;
  store.set('guestBuild', { pending: true });
  try {
    const built = await buildFreshSquad(lookahead, signal);
    if (!built || signal.aborted || store.get('entry') !== api.GUEST_ENTRY) return;
    api.local.set(LOOKAHEAD_KEY, lookahead == null ? null : String(lookahead));
    await loader.load({ manual: true });
    store.set('guestBuild', null);
  } catch (error) {
    if (!signal.aborted) {
      store.set('guestBuild', { error: error instanceof Error ? error.message : api.plain(error) });
    }
  } finally {
    if (guestBuildController === controller) guestBuildController = null;
  }
}
const GAP_KEY = 'fc:gap2';
// Settings → Solve ahead (owner, 2026-11-11: "a switch so it makes no pre-solve and every solve is on request - by default
// without pre-solve"): '1' on, else off
const PRESOLVE_KEY = 'fc:presolve';
// (later GWs measured 2026-11-11, 8 teams × GW11→12/13/14 against exact: 0.1% 1.18x, 0.2% 1.31x, 0.5% 1.17x the total,
// but GW11's own transfers changed in 6/24 at 0.1% and 0.2%, 9/24 at 0.5%: one --gap relaxes the whole MIP, GW A
// included (main.py gapRel), and a speed-up never changes this week's buys; so exact)
const GAP_DEFAULT = Object.freeze({ now: 0, later: 0 });
const gapOf = () => {
  try {
    return { ...GAP_DEFAULT, ...JSON.parse(api.local.get(GAP_KEY) || '{}') };
  } catch {
    return { ...GAP_DEFAULT };
  }
};
const weeksOf = (entry, b = store.get('bundle')) =>
  calls.planWeeks(api.local.get(HORIZON_KEY(entry)), b?.meta?.locked, b?.meta ? reachOf(b.meta).length : null);

// ================================================================ app state

const app = $('#app');
const sheets = createSheets(app, { landed: (to) => carry(to) });
const screen = { el: $(`#m-${SCREEN}`), mod: null, handle: null, mounting: null, fresh: false };
const gate = $('#m-gate');
const { bindRefresh, bindStatus, placeBanner, renderBanner, status } = createRefreshControls({
  app,
  screen,
  store,
  sheets,
  gate,
  load: (opts) => loader.load(opts),
  reloadIfReleased,
});
const { drop, ensureMounted, getReveal, notify, openSheet, preloadModules, setReveal, showScreen, shown } =
  createScreenHost({ screenName: SCREEN, screen, store, sheets, getContext: () => ctx, placeBanner });
const { carry, hashOf, listen, navigate, route, screenParams, selectWeek } = createRouter({
  screenName: SCREEN,
  store,
  sheets,
  screen,
  openSheet,
  showScreen,
});

const ctx = {
  get bundle() {
    return store.get('bundle');
  },
  get data() {
    return store.get('data');
  },
  get reveal() {
    return getReveal();
  },
  store,
  api,
  sheets,
  engine,
  calls,
  kits,
  pitch,
  ui,
  navigate,
  openSheet: (name, ...args) => openSheet(name, ...args),
  // the bundle only when the refresh worked, else null (a toast or the off-line banner says why)
  refresh: (o) =>
    loader
      .load({ refresh: !!o?.hard, manual: true })
      .then((b) => (loader.ok ? b : null))
      .catch(() => null),
  connect: (entry) => firstLoad(String(entry)),
  factPanel,
  signOut: () => signOut(),
  teamPicker: (opts) => teamPicker(ctx, opts),
  status,
  // the release the server served as this page booted, at its first answer (the first bundle's reply, or a shown-again
  // HEAD: no GET /api/meta, no HEAD at boot; owner, 2026-11-12, "merge", "why these needed separate requests"): null
  // the tree's own
  servedRelease: () => served,
  // the runs (the per-run forecast, decoded) on a local page alone, where the Why sheet's run strip and the Player
  // sheet's ticks draw them; null elsewhere (no bundle sends them with fa: owner, 2026-11-12, "why app needs all 24
  // values if solver uses pooled")
  localRuns: () => localRuns(),
  weeks: () => weeksOf(store.get('entry')),
  // the weeks picked: kept, and the bundle asked for that plan now
  setWeeks: (n) => {
    api.local.set(HORIZON_KEY(store.get('entry')), String(n));
    return ctx.refresh();
  },
  resetSettings: () => {
    ctx.setPresolve(false);
    const mem = attach(ctx);
    if (mem.getPlan()?.hitsMax != null) mem.setHitsMax(null);
    const horizonKey = HORIZON_KEY(store.get('entry'));
    const hadHorizon = api.local.get(horizonKey) != null;
    api.local.set(horizonKey, null);
    ctx.setSolverOption('hitCost', null);
    ctx.setSolverOption('lookahead', null);
    ctx.setGap(GAP_DEFAULT);
    store.set('darkMode', null);
    kits.setKitSource('drawn');
    if (api.scalingOn() && api.setScaling(false)) location.reload();
    else if (hadHorizon) void ctx.refresh();
  },
  setSolverOption: (option, value) => {
    if (option === 'lookahead' && ctx.bundle?.guest) {
      if ((ctx.data?.lookahead ?? null) !== value) void rebuildGuest(value);
      return;
    }
    const key = { hitCost: HIT_COST_KEY, lookahead: LOOKAHEAD_KEY }[option];
    api.local.set(key, value == null ? null : String(value));
    const data = store.get('data');
    if (data && (data[option] ?? null) !== value) store.set('data', { ...data, [option]: value });
  },
  gap: () => gapOf(),
  // (the plan's data anew with it: every solve's values from it, so each is asked again under the new gap)
  setGap: (g) => {
    api.local.set(GAP_KEY, JSON.stringify({ ...gapOf(), ...g }));
    const d = store.get('data');
    if (d) store.set('data', { ...d, gap: gapOf() });
  },
  presolveOn: () => api.local.get(PRESOLVE_KEY) === '1',
  setPresolve: (on) => {
    api.local.set(PRESOLVE_KEY, on ? '1' : null);
  },
  // Chips… opened on GW g: its chips are solved now (ahead.chipPreps); none before, none of a GW never opened (owner,
  // 2026-10-28); kept for the team until sign-out
  askChips: (g) => {
    const entry = String(store.get('entry')),
      was = store.get('chipsAt');
    const gws = String(was?.entry) === entry ? was.gws : [];
    if (gws.includes(Number(g))) return;
    store.set('chipsAt', { entry, gws: [...gws, Number(g)] });
    notify('chips');
  },
};

// ================================================================ theme

const systemDark = matchMedia('(prefers-color-scheme: dark)');

function applyTheme() {
  const dark = store.get('darkMode') ?? systemDark.matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document
    .querySelector('meta[name="theme-color"]')
    .setAttribute('content', getComputedStyle(document.body).backgroundColor);
}

// ================================================================ router (#/ahead?gw=8, #/player/<id>; #/week, #/ and #/ahead → #/ahead?gw=A)

listen();

bindStatus(notify);

// ================================================================ bundle loader

const { accept, askSnapshotCards, clearCards, fetchBundle, loader, pollMs } = createBundleLoader({
  store,
  weeksOf,
  dataOf(b, at) {
    return {
      ...derive(b, at),
      gap: gapOf(),
      hitCost: numericOverride(HIT_COST_KEY),
      lookahead: readLookahead(b.meta?.lookahead),
    };
  },
  selectWeek,
  onReply() {
    if (!heard) reloadIfReleased(Promise.resolve(api.heardRelease()));
  },
  onAccepted({ changed, offline }) {
    if (changed) notify('bundle');
    else if (!offline && store.get('gw') < store.get('data')?.gw) notify('history');
    if (store.get('bundle')) {
      // a cold start mounts the screen here (showScreen ran without a bundle): show it too
      ensureMounted().then(() => {
        if (screen.fresh) shown();
      });
      if (!offline) preloadModules();
    }
  },
});

bindRefresh();

// ================================================================ gate: Connect, first load

const { cancelConnect, firstLoad, hideGate, showConnect } = createConnect({
  ctx,
  gate,
  screen,
  loader,
  readLookahead,
  fetchBundle,
  pollMs,
  enter,
});

/**
 * Sign out of <team>: this device forgets the team (store entry, offline snapshot, its fc:mem / fc:ahead keys, Plan
 * ahead length) and so does the server: its plan memory of every GW goes as Reset plan leaves it (memory release → forget).
 */
function signOut() {
  const entry = store.get('entry');
  if (!entry) return null;
  guestBuildController?.abort();
  guestBuildController = null;
  store.set('guestBuild', null);
  const name =
    store.get('bundle')?.entry?.team_name ||
    api.recent.list().find((r) => String(r.entry_id) === String(entry))?.team_name ||
    `Team ${entry}`;
  releaseMemory(api, entry); // started before leaving the team: a sign-in before it lands still starts fresh
  const keys = [
    ...new Set([
      ...(String(api.local.json('fc:snapshot')?.entry) === String(entry) ? ['fc:snapshot'] : []),
      ...[`fc:ahead:sugg:${entry}`, HORIZON_KEY(entry)], // its fc:mem mirror: memory forget's
      ...api.local.keys(`fc:ahead:lu:${entry}:`),
    ]),
  ];
  keys.forEach((k) => {
    api.local.set(k, null);
  });
  clearTimeout(loader.timer);
  loader.seq++; // a load in flight lands nowhere
  cancelConnect();
  drop();
  store.set({ entry: null, bundle: null, data: null, memory: null });
  clearCards();
  loader.last = '';
  history.replaceState(history.state, '', `#/${SCREEN}`); // a sheet's entry keeps its marker
  showConnect();
  return { name };
}

/** The release this page runs: the server's as it booted (`ask`: the first bundle's reply, api.heardRelease, else
 *  api.servedRelease; null: the tree's own; undefined, no answer: the next answer's, which `served` waits for). Shown again after the server moved to another, the page reloads into it (owner, 2026-10-14). →
 *  whether it reloads */
/** The runs of the bundle shown, on a local page alone (ctx.localRuns): the bundle's own when it has them (one asked
 *  without fa), else a bundle without fa asked for them, once a data version → decoded seeds | null. */
let runsHeld = null;
function localRuns() {
  const b = ctx.bundle;
  if (!b?.entry || !api.LOOPBACK.has(globalThis.location?.hostname ?? '')) return Promise.resolve(null);
  if (ctx.data?.seeds) return Promise.resolve(ctx.data.seeds);
  if (runsHeld?.version !== b.version) {
    const entry = String(b.entry.id);
    const p = api
      .access()
      .then((a) => (a.local ? api.getBundle(entry, { cl: true, w: weeksOf(entry) }) : null))
      .then((x) => engine.decodeSeeds(x?.seeds ?? null))
      .catch(() => {
        if (runsHeld?.p === p) runsHeld = null;
        return null;
      });
    runsHeld = { version: b.version, p };
  }
  return runsHeld.p;
}

let ownRelease = null,
  heard = false,
  hear;
const served = new Promise((ok) => {
  hear = ok;
});
async function reloadIfReleased(ask = api.servedRelease()) {
  const now = await ask;
  if (now !== undefined && !heard) {
    heard = true;
    hear(now);
  }
  // (a stamped page names its own: an old page from any cache is seen at its first look; tools/stamp_static.py)
  ownRelease ??= $('meta[name="forkcast-release"]')?.content ?? now;
  if (!now || now === ownRelease) return false;
  // (once per release: a page still old after it stays up rather than reloads for ever)
  const key = 'fc:reloaded',
    tried = (() => {
      try {
        return sessionStorage.getItem(key);
      } catch {
        return null;
      }
    })();
  if (tried === now) return false;
  try {
    sessionStorage.setItem(key, now);
  } catch {}
  location.reload();
  return true;
}

/** Into Ahead at the opening gameweek: mount behind the gate, then cross-fade (reveal: after Connect's first load,
 *  ctx.reveal). */
async function enter(entry, b, { reveal = false, beforeReveal = null } = {}) {
  store.set('entry', entry);
  if (!b.guest) api.recent.add(entry, { ...b.entry, total: b.rank?.total ?? b.entry?.total });
  drop();
  loader.last = '';
  loader.plan = { v: undefined, at: NaN };
  setReveal(reveal);
  const gw = openingWeek(b);
  if (Number.isFinite(gw)) store.set('gw', gw);
  history.replaceState(null, '', hashOf(SCREEN, screenParams()));
  accept(entry, b);
  loader.schedule(pollMs(b));
  showScreen();
  await ensureMounted();
  await beforeReveal?.();
  hideGate();
}

// ================================================================ boot

/** Old Studio links (#/lab, #/runs?job=…, #/docs?flag=…) land here: on this computer they go on to /studio/ (elsewhere
 *  the Studio isn't served, so they stay Forkcast's). */
const STUDIO_ROUTES =
  /^#\/(lab|planner|plan|dashboard|players|compare|fixtures|runs|backtests|preview|data|docs)(?:[/?]|$)/;
function studioLink() {
  if (!STUDIO_ROUTES.test(location.hash) || !api.LOOPBACK.has(location.hostname)) return false;
  location.replace(`/studio/${location.hash}`);
  return true;
}

async function boot() {
  if (studioLink()) return;
  ui.setToastsOff(); // no toasts on the phone (owner, 2026-11-12, "remove all pop up plates from above")
  store.persist('darkMode', null);
  applyTheme();
  systemDark.addEventListener('change', applyTheme);
  store.on('darkMode', applyTheme);
  const finder = takeFinderTransfer();
  if (finder) {
    showConnect({ value: String(finder.entry) });
    return firstLoad(finder.entry, finder.transfer);
  }
  // iOS Safari shows :active only under a touchstart listener: the toasts hang off <body>, outside the screen's own
  document.addEventListener('touchstart', () => {}, { passive: true });
  renderBanner();
  // a history load (Back/Forward past the bfcache) takes the page from cache without asking, so this code may be older
  // than the served release, and reloadIfReleased would take the served one as its own: a reload asks again by ETag
  // (304 where unchanged). Never twice: after it the navigation is a reload. Any other load asked the server for the
  // page (no-cache), so it is the served release: the first bundle's reply names it (fetchBundle), no HEAD here
  if (
    globalThis.performance
      ?.getEntriesByType?.('navigation')
      .some((entry) => entry instanceof PerformanceNavigationTiming && entry.type === 'back_forward')
  ) {
    location.reload();
    return;
  }
  const entry = store.get('entry');
  const url = new URL(location.href);
  const draftSquad = url.searchParams.get('draftSquad');
  if (draftSquad && api.LOOPBACK.has(url.hostname)) {
    showConnect();
    try {
      const imported = await api.openDraftSquad(JSON.parse(draftSquad));
      url.searchParams.delete('draftSquad');
      history.replaceState(history.state, '', url);
      return firstLoad(imported.entry);
    } catch (error) {
      const retry = api.isDown(error) || error.status >= 500 ? () => location.reload() : null;
      return showConnect({ error: api.plain(error), retry });
    }
  }
  const linkedEntry = url.searchParams.get('entry');
  if (linkedEntry && /^[1-9]\d*$/.test(linkedEntry)) {
    const transfer = readDraftTransfer(url.searchParams.get('transfer'));
    url.searchParams.delete('entry');
    url.searchParams.delete('transfer');
    history.replaceState(history.state, '', url);
    if (transfer || linkedEntry !== entry) {
      showConnect({ value: linkedEntry });
      return firstLoad(linkedEntry, transfer);
    }
  }
  if (!entry) return showConnect();
  // warm start: the last snapshot draws at once, the server refreshes it behind (no GW in the address: use the opening gameweek)
  if (!location.hash || location.hash === '#' || location.hash === '#/') history.replaceState(null, '', `#/${SCREEN}`);
  gate.hidden = true;
  route();
  const snap = api.loadSnapshot(entry);
  if (snap) accept(entry, snap.bundle, { at: snap.at, snapshot: true });
  try {
    await loader.load();
  } catch (e) {
    if (!store.get('bundle')) showConnect({ error: api.plain(e, { entry }), retry: () => boot(), value: entry });
  } finally {
    api.endBareWait();
  }
  // (a snapshot keeps every player's cards by their stamp alone: with no bundle in, off line, read from this browser's
  // cache; never before the first bundle, which asks them itself: owner, 2026-10-26, the cards after it)
  askSnapshotCards(entry, snap);
}

boot();
