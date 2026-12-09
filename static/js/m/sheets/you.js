// Forkcast's You sheet (IPHONE_DESIGN §5.10): your team, rank and the points-to-places rate; the plan's status
// (forecast, connection and version); Help (opened only when asked; Why Forkcast behind its last row:
// sheets/about.js); Switch team; Sign out of the team on this device; Refresh; Reset plan (ahead.resetPlan: this GW's
// plan as a new team's, toast with Undo). A Dev mode section (Open Studio; Open on iPhone) only on a local page
// (api.access). Settings, from Ahead's header gear (owner, 2026-10-29): Plan, the hits Forkcast may take a week
// (ahead.setHitsMaxWithUndo); Plan ahead, 1 to 4 GWs (ctx.weeks / setWeeks, kept per team in this browser; a length the
// server locks, meta.locked, can't be picked). The line every GW (COPY.cheerLine): one quiet line under the rank while
// rank.cheer is there.
// Sheet contract: static/js/m/app.js (open(ctx, what) → sheet; ctx.openSheet('you'[, 'help' | 'settings'])).

import { settingLabel } from '../../ui.js';
import { COPY, HELP_OFF, horizonFeature } from '../calls.js';
import {
  initials,
  resetPlan,
  inputsOf,
  plan,
  hitsChoices,
  setHitsMaxWithUndo,
  showTipsAgain,
  presolveTaps,
  stopAhead,
  planHasYours,
} from '../ahead.js';
import { clip } from './about.js';

/** Epoch s → "22:10" today, else "Thu 22:10". */
function when(epoch, { fullDate = false } = {}) {
  const ms = Number(epoch) * (Number(epoch) > 1e12 ? 1 : 1000);
  if (!Number.isFinite(ms) || !ms) return null;
  const d = new Date(ms);
  const t = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (fullDate) return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(d);
  return d.toDateString() === new Date().toDateString()
    ? t
    : `${new Intl.DateTimeFormat('en-GB', { weekday: 'short' }).format(d)} ${t}`;
}
/** The You sheet; `what` 'help': Help alone; 'settings': the Settings sheet (Ahead's header gear). */
export function open(ctx, what = null) {
  if (what === 'help') return helpSheet(ctx);
  if (what === 'settings') return settingsSheet(ctx);
  const { h, fmt, fill } = ctx.ui;
  const offs = [];

  return ctx.sheets.open({
    title: 'You',
    detent: 'large',
    label: 'You',
    onClose: () => {
      offs.forEach((f) => {
        f();
      });
      presolveTaps(ctx, null, { owner: offs });
    },
    build(body) {
      const entry = ctx.store.get('entry');
      let request;
      offs.push(() => request?.abort());
      let standing = null;
      let verified = false;
      async function loadStanding() {
        request?.abort();
        const controller = new AbortController();
        request = controller;
        try {
          const row = await ctx.api.request('GET', '/api/m/standings', { query: { entry }, signal: controller.signal });
          if (controller.signal.aborted) return false;
          standing = row;
          verified = true;
        } catch {
          if (controller.signal.aborted) return false;
          verified = false;
        }
        paintTeam();
        return verified;
      }
      const team = h('div');
      const engine = h('div.m-sec');
      const dev = h('div.m-sec', { hidden: true });
      body.append(team, engine, settings(), dev);

      // Reset plan's tap solved ahead while this is open (presolveTaps; owner, 2026-10-26), where it takes something
      // off
      function presolveReset() {
        const P = plan(ctx);
        if (P?.editable && planHasYours(P)) presolveTaps(ctx, [{ kind: 'reset' }], { sig: 'reset', owner: offs });
      }

      // ---------------------------------------------------------------- team, rank, points to places
      function paintTeam() {
        const b = ctx.bundle;
        const e = b?.entry || {};
        const r = standing ?? b?.rank;
        const gw = r?.gw;
        const week = gw ? ` · GW${gw}` : '';
        const source = verified ? '' : 'Saved ';
        fill(
          team,
          h(
            'div.y-team',
            null,
            h('span.y-avatar', { 'aria-hidden': 'true' }, initials(e)),
            h(
              'div',
              null,
              h('h2.y-name', null, e.team_name || `Team ${e.id ?? ''}`),
              h(
                'p.y-sub',
                null,
                e.manager || null,
                e.manager && e.id ? ' · ' : null,
                ctx.bundle?.guest
                  ? 'Guest plan'
                  : e.id
                    ? h(
                        'a',
                        {
                          href: `https://fantasy.premierleague.com/entry/${e.id}/history`,
                          target: '_blank',
                          rel: 'noopener',
                        },
                        `Team ID ${e.id}`,
                      )
                    : null,
              ),
            ),
          ),
          h(
            'div.y-stats',
            null,
            h('div', null, h('b.m-num', null, fmt.int(r?.rank)), h('span', null, `${source}overall rank${week}`)),
            h('div', null, h('b.m-num', null, fmt.int(r?.total)), h('span', null, `${source}points${week}`)),
          ),
          // the line every GW (COPY.cheerLine) while the bundle has it
          r?.cheer ? h('p.m-foot.y-cheer', null, COPY.cheerLine(r.cheer)) : null,
          r?.places_per_pt
            ? h('p.m-foot.y-rate', null, COPY.exchange(r.places_per_pt, r.source || `GW${gw} standings`))
            : null,
        );
      }

      // ---------------------------------------------------------------- the plan's status
      function paintEngine() {
        const b = ctx.bundle;
        const conn = ctx.store.get('conn') || {};
        const f = b?.meta?.forecast || {};
        // while requests fail, said plainly (and the time of the data on screen)
        const link =
          conn.state === 'offline'
            ? `Forkcast server unreachable · data from ${when((conn.at || 0) / 1000) ?? '—'}`
            : 'online';
        fill(
          engine,
          h('h3', null, 'Status'),
          h(
            'div.m-kv',
            null,
            h('span', null, 'Forecast'),
            h('span', null, when(f.updated_epoch) ? `updated ${when(f.updated_epoch)}` : '—'),
          ),
          h(
            'div.m-kv',
            null,
            h('span', null, 'Connection'),
            h('span', { class: conn.state === 'offline' ? 'g-loss' : '' }, link),
          ),
          // the front end's release (api.access), "dev" for the tree's own; none until the server has said
          acc
            ? h(
                'div.m-kv',
                null,
                h('span', null, 'Version'),
                h(
                  'span.m-num',
                  null,
                  [acc.release ?? 'dev', when(acc.released_at, { fullDate: true })].filter(Boolean).join(' · '),
                ),
              )
            : null,
          HELP_OFF ? null : h('button.m-nav', { type: 'button', onClick: () => helpSheet(ctx) }, COPY.helpShort),
          !HELP_OFF || acc?.local
            ? h('button.m-nav', { type: 'button', onClick: () => ctx.openSheet('about') }, COPY.whyTitle)
            : null,
        );
        paintDev();
      }

      // ---------------------------------------------------------------- team ID, refresh
      function settings() {
        const refresh = h(
          'button.m-secondary',
          {
            type: 'button',
            onClick: async () => {
              refresh.disabled = true;
              refresh.textContent = 'Refreshing…';
              const [b, current] = await Promise.all([ctx.refresh({ hard: true }), loadStanding()]);
              refresh.disabled = false;
              refresh.textContent = 'Refresh';
              const conn = ctx.store.get('conn');
              // one toast, "up to date" only after a refresh that worked (refresh() is null when it failed; off line the
              // banner says so, any other failure the loader's own toast)
              if (b && current) ctx.ui.toast('Your team is up to date. Forkcast re-plans if anything changed.', 'ok');
              else if (b) ctx.ui.toast('Team refreshed. FPL standings are unavailable.', 'warn');
              else if (conn?.state === 'offline') ctx.ui.toast(ctx.api.plain(conn.error), 'warn');
            },
          },
          'Refresh',
        );
        // the Team ID is in the header already: Change team… is the section's first button
        return h(
          'div.m-sec',
          null,
          h('h3', null, 'Team'),
          h('button.m-secondary.y-change', { type: 'button', onClick: () => switchTeam(ctx) }, 'Change team…'),
          refresh,
          // your choices off at once, as for a new team (the model's solves stay); the toast has Undo
          h(
            'button.m-secondary.m-danger',
            {
              type: 'button',
              onClick: () => {
                ctx.sheets.closeAll();
                if (resetPlan(ctx)) ctx.navigate('ahead', {}, { replace: true, top: true });
              },
            },
            COPY.resetAll,
          ),
          signOutButton(ctx),
        );
      }

      // ---------------------------------------------------------------- Dev mode (a local page only)
      // the model's diagnostics (runs, pool, noise, real-points scale) live here
      let acc = null;
      function paintDev() {
        if (!acc?.local || !dev.isConnected) return;
        const b = ctx.bundle;
        const f = b?.meta?.forecast || {};
        const noise = b?.entry ? inputsOf(ctx)?.model?.noise : null;
        dev.hidden = false;
        fill(
          dev,
          h('h3', null, 'Dev mode'),
          f.runs || f.pool
            ? h(
                'div.m-kv',
                null,
                h('span', null, 'Forecast'),
                h('span', null, [f.runs ? `${f.runs} runs` : null, f.pool ?? null].filter(Boolean).join(' · ')),
              )
            : null,
          Number.isFinite(noise)
            ? h('div.m-kv', null, h('span', null, COPY.chargeName), h('span', null, COPY.noiseValue(noise, b.meta.gw)))
            : null,
          b?.meta?.scale ? h('p.m-foot.y-scale', null, COPY.realScale(b.meta.scale)) : null,
          acc.share.length
            ? h('button.m-nav', { type: 'button', onClick: () => shareSheet(ctx, acc) }, 'Open on iPhone')
            : null,
          document.querySelector('.ah-diagnostics')
            ? h(
                'button.m-nav',
                {
                  type: 'button',
                  onClick: () => {
                    ctx.sheets.closeAll();
                    const toggle = document.querySelector('.ah-diagnostics header button');
                    if (toggle instanceof HTMLButtonElement) toggle.click();
                  },
                },
                'Suggestion logic',
              )
            : null,
          h('a.m-nav.y-studio', { href: '/studio/', target: '_blank', rel: 'noopener' }, 'Open Studio (Dev mode)'),
          h('p.m-foot.y-center', null, 'Every solver setting, the runs and the data jobs live in the Studio.'),
        );
      }
      ctx.api.access().then((a) => {
        acc = a;
        paintEngine();
      });

      paintTeam();
      void loadStanding();
      paintEngine();
      presolveReset();
      offs.push(
        ctx.store.on('conn', paintEngine),
        ctx.store.on('data', () => {
          paintTeam();
          paintEngine();
          presolveReset();
        }),
        ctx.store.on('memory', presolveReset),
      );
    },
  });
}

/** The plan's settings into `planSec` (the Settings sheet's): Most hits per GW, Plan ahead and Solver gap; its other Hits choices
 *  solved ahead while it shows (owner `offs`). → paintPlan */
function planSettings(ctx, planSec, offs) {
  const { h, fill } = ctx.ui;
  function paintPlan() {
    const P = plan(ctx);
    // no plan of the length picked (none solved yet: under a data job, or while it solves): Plan ahead stays, the way
    // back to one that has
    const reach = P?.reach ?? ctx.data?.reach;
    if (!P) {
      fill(
        planSec,
        ...(reach?.length
          ? [h('h3', null, 'Plan'), hitCostCtl(), weeksCtl(reach, true), lookaheadCtl(), ...gapCtl()]
          : []),
        ...switches(),
      );
      return;
    }
    const { at, choices } = hitsChoices(P);
    fill(
      planSec,
      h('h3', null, 'Plan'),
      choiceCtl('hits', COPY.hitsHead, COPY.hitsNote, at, choices, (n) => setHitsMaxWithUndo(ctx, n), !P.editable),
      hitCostCtl(),
      weeksCtl(reach, P.editable),
      lookaheadCtl(),
      ...gapCtl(),
      ...switches(),
    );
    // its taps solved ahead while it is open (presolveTaps; owner, 2026-10-26): each other Hits choice
    if (P.editable) {
      presolveTaps(
        ctx,
        choices.filter(([n]) => n !== at).map(([n]) => ({ kind: 'hits', run: () => setHitsMaxWithUndo(ctx, n) })),
        { sig: `${at}`, owner: offs },
      );
    }
  }
  /** Plan ahead: 1 week to the longest plan's (the bundle's reach), the one asked for checked (ctx.weeks: a locked pick
   *  falls back to the longest unlocked), a locked length (meta.locked) off with a line why. A pick re-plans at once
   *  (ctx.setWeeks). */
  function weeksCtl(reach, editable) {
    const locked = ctx.bundle?.meta?.locked || [];
    const ns = reach.map((_, k) => k + 1),
      at = ctx.weeks();
    const off = (n) => n > 1 && locked.includes(horizonFeature(n));
    return choiceCtl(
      'weeks',
      `${COPY.aheadHead} (weeks)`,
      [COPY.aheadNote, ns.some(off) ? h('span.y-weeks-lock', null, ' ', COPY.aheadLocked) : null],
      at,
      ns.map((n) => [n, String(n), off(n), COPY.aheadSeg(n)]),
      (n) => {
        ctx.setWeeks(n);
        paintPlan();
      },
      !editable,
    );
  }
  function lookaheadCtl() {
    const standard = ctx.bundle?.meta?.lookahead ?? 4;
    const build = ctx.bundle?.guest ? ctx.store.get('guestBuild') : null;
    return choiceCtl(
      'lookahead',
      'Solver lookahead (--w)',
      build?.pending
        ? 'Rebuilding your starting squad…'
        : build?.error ||
            (ctx.bundle?.guest
              ? 'Changing this rebuilds your starting squad. Plan ahead sets how many gameweeks you can browse.'
              : 'Weeks the solver considers for each decision. Plan ahead sets how many gameweeks you can browse.'),
      ctx.data?.lookahead ?? standard,
      [1, 2, 3, 4, 5, 6, 7].map((n) => [n, String(n)]),
      (n) => ctx.setSolverOption('lookahead', n === standard ? null : n),
      !!build?.pending,
    );
  }
  function hitCostCtl() {
    const standard = ctx.bundle?.meta?.hit_cost ?? ctx.engine.HIT_COST;
    const choices = [...new Set([0, 2, standard, 6, 8])].sort((a, b) => a - b);
    return choiceCtl(
      'hit-cost',
      'Hit cost',
      'Points the solver charges for each transfer hit (--hit-cost). FPL deducts 4 points per hit.',
      ctx.data?.hitCost ?? standard,
      choices.map((n) => [n, String(n)]),
      (n) => ctx.setSolverOption('hitCost', n === standard ? null : n),
    );
  }
  function gapCtl() {
    const at = ctx.gap();
    return ['now', 'later'].map((k) =>
      choiceCtl(
        `gap-${k}`,
        k === 'later' ? 'Later GW gap' : 'This GW gap',
        `${COPY.gapHead(k === 'later')}. ${COPY.gapNote}`,
        GAPS.includes(at[k]) ? at[k] : GAPS[0],
        GAPS.map((g) => [g, COPY.gapSeg(g)]),
        (g) => ctx.setGap({ [k]: g }),
      ),
    );
  }
  function choiceCtl(key, title, note, at, choices, set, disabled = false) {
    const id = `y-${key}-l`;
    const control = ctx.ui.roving(
      h(
        `div.m-seg.y-${key}`,
        {
          role: 'radiogroup',
          class: { 'y-numeric': typeof at === 'number' },
          'aria-labelledby': id,
          style: {
            '--n': choices.length,
            '--i': Math.max(
              0,
              choices.findIndex(([value]) => value === at),
            ),
          },
        },
        h('span.m-seg-thumb'),
        choices.map(([value, label, locked, name]) =>
          h(
            'button',
            {
              type: 'button',
              role: 'radio',
              'aria-label': name && (locked ? `${name}, locked` : name),
              'aria-checked': String(value === at),
              dataset: { [key.replace(/-.*/, '')]: value == null ? 'system' : String(Number(value)) },
              disabled: disabled || locked,
              onClick: () => {
                if (value !== at) set(value);
              },
            },
            locked ? ctx.ui.icon('lock', { size: 10 }) : null,
            label,
          ),
        ),
      ),
      { pick: (button) => button.click() },
    );
    return settingLabel('span.ah-optl', id, title, note, control);
  }
  function switches() {
    return [
      switchCtl('presolve', COPY.presolveHead, COPY.presolveNote, ctx.presolveOn(), (on) => {
        ctx.setPresolve(on);
        if (!on) stopAhead();
      }),
      switchCtl('scaling', 'Scale predicted points', 'Uses past FPL points when on.', ctx.api.scalingOn(), (on) => {
        if (ctx.api.setScaling(on)) location.reload();
      }),
      choiceCtl(
        'theme',
        'Theme',
        'System follows the light or dark appearance on this device.',
        ctx.store.get('darkMode') ?? null,
        [
          [null, 'System'],
          [false, 'Light'],
          [true, 'Dark'],
        ],
        (dark) => {
          ctx.store.set('darkMode', dark);
          paintPlan();
        },
      ),
      ctx.kits.kitSourceRow({ grouped: true }),
    ];
  }
  function switchCtl(key, title, note, at, set) {
    return choiceCtl(
      key,
      title,
      note,
      at,
      [false, true].map((on) => [on, COPY.presolveSeg(on)]),
      (on) => {
        set(on);
        paintPlan();
      },
    );
  }
  return paintPlan;
}
// (Settings → Solver gap's choices: api/mobile_rules.py GAP_MAX the largest)
const GAPS = [0, 0.001, 0.002, 0.005, 0.01];

/** Settings (Ahead's header gear; owner, 2026-10-29): the plan's settings (planSettings), painted again as the plan and
 *  its memory change. */
function settingsSheet(ctx) {
  const offs = [];
  return ctx.sheets.open({
    title: COPY.settingsTitle,
    detent: 'large',
    label: COPY.settingsTitle,
    onClose: () => {
      offs.forEach((f) => {
        f();
      });
      presolveTaps(ctx, null, { owner: offs });
    },
    build(body) {
      const planSec = ctx.ui.h('div.m-sec');
      const paintPlan = planSettings(ctx, planSec, offs);
      body.append(
        planSec,
        ctx.ui.h(
          'button.m-secondary',
          {
            type: 'button',
            onClick: () => {
              ctx.resetSettings();
              stopAhead();
              paintPlan();
              ctx.ui.toast('Settings reset to defaults');
            },
          },
          'Reset to defaults',
        ),
      );
      paintPlan();
      offs.push(
        ctx.store.on('data', paintPlan),
        ctx.store.on('memory', paintPlan),
        ctx.store.on('guestBuild', paintPlan),
      );
    },
  });
}

/** Help (COPY.help): its lead, About Forkcast (sheets/about.js), first; then one section per task, folded but the first
 *  (helpFold), each a recording of its steps on the real app (about.js clip) over a short list of actions; then the
 *  button that shows the first-use hints again. */
function helpSheet(ctx) {
  const { h, uid } = ctx.ui;
  // the charge's points (the forecast noise of GW A: inputsOf), none before a plan
  const I = ctx.bundle && ctx.data ? inputsOf(ctx) : null;
  return ctx.sheets.open({
    title: COPY.helpShort,
    detent: 'large',
    build(body) {
      body.append(
        h('p.y-lead', null, COPY.helpLead),
        h('button.m-nav.y-why', { type: 'button', onClick: () => ctx.openSheet('about') }, COPY.whyTitle),
        ...COPY.help(I?.noise ?? null, I?.A).map(([head, items, key], i) =>
          helpFold(
            h,
            uid,
            head,
            [
              key ? clip(key, head) : null,
              h(
                'ul',
                null,
                items.map((t) => h('li', null, t)),
              ),
            ],
            i === 0,
          ),
        ),
        h(
          'button.m-secondary',
          {
            type: 'button',
            onClick: () => {
              showTipsAgain(ctx);
              ctx.sheets.closeAll();
            },
          },
          COPY.tipsAgain,
        ),
      );
    },
  });
}

/** One Help section: its head a real button in a heading (a <summary> was no control to VoiceOver), aria-expanded
 *  turning its chevron (m-you.css). Recording and list stay the section's own children, so about.js clip fits the
 *  recording on the screen (fig.parentElement). */
function helpFold(h, uid, head, body, open) {
  const parts = body.filter(Boolean);
  for (const el of parts) {
    el.id = uid('help');
    el.hidden = !open;
  }
  const btn = h(
    'button',
    {
      type: 'button',
      'aria-expanded': String(open),
      'aria-controls': parts.map((el) => el.id).join(' '),
      onClick: () => {
        const on = btn.getAttribute('aria-expanded') !== 'true';
        btn.setAttribute('aria-expanded', String(on));
        for (const el of parts) el.hidden = !on;
      },
    },
    head,
  );
  return h('section.y-help', null, h('h3', null, btn), parts);
}

/** The team's name for "Sign out of <team>": the bundle's, else the recent list's, else its ID. */
const teamName = (ctx) =>
  ctx.bundle?.entry?.team_name ||
  ctx.api.recent.list().find((r) => String(r.entry_id) === String(ctx.store.get('entry')))?.team_name ||
  `Team ${ctx.store.get('entry') ?? ''}`.trim();

/** "Sign out of <team>" (destructive, no confirm, no toast). This device and the server forget the team's choices
 *  (owner, 2026-10-22); the recent chips keep it for a one-tap return, as a fresh plan. */
function signOutButton(ctx) {
  const { h } = ctx.ui;
  return h(
    'button.m-secondary.m-danger.y-signout',
    { type: 'button', onClick: () => ctx.signOut() },
    `Sign out of ${teamName(ctx)}`,
  );
}

/** Switch team (a second sheet): the shared team picker (./picker.js: name search, the ID or a pasted FPL address; Find
 *  my team, then Recent). Closing it without a pick keeps the current team; Sign out is the way to leave it. */
function switchTeam(ctx) {
  const { h } = ctx.ui;
  let picker = null;
  ctx.sheets.open({
    title: 'Change team',
    detent: 'large',
    onClose: () => picker?.destroy(),
    build(body) {
      picker = ctx.teamPicker({
        onPick: (id) => {
          ctx.sheets.closeAll();
          ctx.connect(id);
        },
        recent: 4,
      });
      body.append(
        h(
          'div.y-switch',
          null,
          picker.el,
          h('button.m-primary', { type: 'button', onClick: () => picker.submit() }, 'Find my team'),
        ),
        picker.recent,
        signOutButton(ctx),
      );
      setTimeout(() => picker.focus(), 350);
    },
  });
}

/**
 * Open on iPhone (a local page of a server run with --lan or --public): the address another device opens Forkcast at,
 * as a QR (static/js/vendor/qr.js) and as text.
 */
function shareSheet(ctx, acc) {
  const { h, fill } = ctx.ui;
  const [url, ...more] = acc.share;
  const qrBox = h('div.y-qr', { hidden: true });
  import('../../vendor/qr.js')
    .then(({ qrSvg }) => {
      fill(qrBox, qrSvg(url));
      qrBox.hidden = false;
    })
    .catch((e) => console.error('Forkcast: no QR code', e)); // the address below still works
  const where =
    acc.mode === 'lan' ? 'The iPhone needs to be on the same Wi-Fi as this computer.' : 'Works from anywhere.';
  ctx.sheets.open({
    title: 'Open on iPhone',
    sub: "Scan with the iPhone's Camera, or type the address into Safari.",
    detent: 'large',
    build(body) {
      body.append(
        h(
          'div.y-share',
          null,
          qrBox,
          h('div.y-url.m-num', null, url),
          h(
            'button.m-chipbtn',
            { type: 'button', onClick: () => ctx.ui.copyText(url, 'Address copied.') },
            'Copy address',
          ),
          more.length ? h('p.m-foot', null, 'Also: ', more.join(' · ')) : null,
        ),
        h('p.m-note', null, where, ' Then tap Share, then Add to Home Screen, to keep Forkcast one tap away.'),
      );
    },
  });
}
