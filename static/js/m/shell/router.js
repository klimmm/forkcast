// Mobile screen and player deep links, including sheet history.

import { qs } from '../../api.js';

export function openingWeek(bundle) {
  const planned = bundle?.meta?.gw ?? null;
  const live = bundle?.meta?.live_gw;
  return Number.isInteger(live) && live < planned && bundle.entry?.history?.some((week) => week.gw === live)
    ? live
    : planned;
}

export function createRouter({ screenName: SCREEN, store, sheets, screen, openSheet, showScreen }) {
  /** @returns {{name: string, params: Record<string, string | number>}} */
  function parseHash(hash = location.hash) {
    const [path, q = ''] = hash.replace(/^#\/?/, '').split('?');
    const [name, id] = path.split('/').filter(Boolean);
    const params = Object.fromEntries(new URLSearchParams(q));
    if (name === 'player' && /^\d+$/.test(id || '')) return { name, params: { ...params, id: Number(id) } };
    // #/week and a bare #/ are Ahead (old links keep working); without a GW, use the opening week
    return { name: SCREEN, params: name === SCREEN ? params : {} };
  }

  // An address without a GW follows the opening week until a fresh bundle arrives.
  let useOpeningWeek = false;
  let automaticWeek = null;

  const hashOf = (name, params = {}) => {
    if (name === 'player') {
      const { id, ...rest } = params;
      return `#/player/${id}${qs(rest)}`;
    }
    return `#/${name}${qs(params)}`;
  };

  /** top: the screen goes to its top (default unless replace). Runs after the closed sheets' history pops
   *  (sheets.afterPop), else the pop would take it back. */
  function navigate(name, params = {}, { replace = false, top = !replace } = {}) {
    sheets.afterPop(() => {
      const hash = hashOf(name, params);
      // a sheet's edit (Add a player, Sell from…) lands at the screen's top with the GW it made on the switcher, not
      // where a low tap had scrolled it (replaces the address)
      if (name === SCREEN && top) screen.el?.scrollTo({ top: 0 });
      if (hash === location.hash) return route();
      if (replace) {
        history.replaceState(history.state, '', hash);
        route();
      } else location.hash = hash;
    });
  }

  let routeSheet = null;
  function route() {
    const r = parseHash();
    if (r.name === 'player') {
      sheets.routed();
      openSheet('player', r.params.id)
        .finally(() => sheets.routed(false))
        .then((sh) => {
          routeSheet = sh || null;
          if (sh) {
            const prev = sh.onClose;
            sh.onClose = () => {
              prev?.();
              if (routeSheet === sh) {
                routeSheet = null;
                if (parseHash().name === 'player') navigate(SCREEN, screenParams(), { replace: true });
              }
            };
          }
        });
      return;
    }
    if (routeSheet) {
      const sh = routeSheet;
      routeSheet = null;
      sh.close();
    }
    if (/^\d+$/.test(String(r.params.gw || ''))) {
      useOpeningWeek = false;
      store.set('gw', Number(r.params.gw));
    } else {
      useOpeningWeek = !store.get('bundle') || !!store.get('conn')?.snapshot;
      const gw = openingWeek(store.get('bundle'));
      automaticWeek = gw;
      if (Number.isFinite(gw)) store.set('gw', gw);
    }
    // the canonical address (an old #/week is rewritten in place; a sheet's entry keeps its marker)
    const canon = canonical();
    if (location.hash !== canon) history.replaceState(history.state, '', canon);
    showScreen();
  }
  const screenParams = () => (Number.isFinite(store.get('gw')) ? { gw: store.get('gw') } : {});
  /** The screen's canonical address (#/ahead?gw=8), or null on another route (#/player/<id>). */
  function canonical() {
    return parseHash().name === SCREEN ? hashOf(SCREEN, screenParams()) : null;
  }
  /** A pop of the sheets' entries landed (createSheets). The entry landed on may hold an older address (a GW picked under
   *  a sheet rewrote only the sheet's), so it takes `to` (the sheets' address, else the screen's canonical one); its
   *  hashchange is not a route (it would switch the week back). */
  let skipHash = null;
  function carry(to) {
    to ??= canonical();
    if (!to || location.hash === to) return;
    skipHash = location.href;
    history.replaceState(history.state, '', to);
  }

  function selectWeek(data, b, { snapshot = false } = {}) {
    const gw = store.get('gw');
    if (
      (useOpeningWeek && (automaticWeek == null || gw === automaticWeek)) ||
      !Number.isFinite(gw) ||
      (!data.horizon.includes(gw) && !b.entry?.history?.some((week) => week.gw === gw && gw < data.gw))
    ) {
      automaticWeek = openingWeek(b) ?? data.gw;
      store.set('gw', automaticWeek);
    }
    if (!snapshot) useOpeningWeek = false;
  }

  function listen() {
    store.on('gw', () => {
      const canon = canonical();
      if (canon && location.hash !== canon) history.replaceState(history.state, '', canon);
    });
    addEventListener('hashchange', (e) => {
      const skip = e.newURL === skipHash;
      skipHash = null;
      if (!skip) route();
    });
  }

  return { carry, hashOf, listen, navigate, route, screenParams, selectWeek };
}
