// Solver lab: FPL team loading, squad display, locks and bans.

import * as api from '../../api.js';
import { h, toast, fmt, icon, statusDot, chipName, posName, fill } from '../../ui.js';
import { card, statTile, loading, errorCard, pill, entryId, entryTitle, callout } from '../../studio/kit.js';
import { toks, findTok } from '../../marks.js';
import { seasonLabel } from '../fixtures.js';
import { num } from './model.js';

export const squadMethods = {
  // ---- entry

  async loadRecent() {
    const season = this.season();
    let list = [];
    try {
      list = await api.getRecentEntries({ season });
    } catch (e) {
      if (e.status !== 404) console.warn('recent entries unavailable', e);
    }
    if (season !== this.season()) return;
    const items = (Array.isArray(list) ? list : []).slice(0, 6);
    fill(
      this.recentEl,
      ...(items.length
        ? [
            h('div.small.muted', null, 'Recent teams'),
            h(
              'div.pl-recent-list',
              null,
              items.map((r) =>
                h(
                  'button.pl-recent-item',
                  {
                    type: 'button',
                    title: `Load: ${entryTitle(r)}`,
                    onClick: () => this.loadEntry(r.entry_id, { apply: true }),
                  },
                  h('span.strong.truncate', null, r.team_name || `Team ${r.entry_id}`),
                  h(
                    'span.small.muted.truncate',
                    null,
                    [r.manager, r.overall_rank ? `OR ${fmt.compact(r.overall_rank)}` : null, `#${r.entry_id}`]
                      .filter(Boolean)
                      .join(' · '),
                  ),
                ),
              ),
            ),
          ]
        : []),
    );
  },

  async loadEntry(raw, { apply = false, refresh = false } = {}) {
    const id = entryId(raw);
    if (!id) {
      toast('An FPL team ID is digits only: the number in your points-page address.', 'warn');
      return;
    }
    this.entryInput.value = id;
    const seq = ++this.entrySeq;
    fill(
      this.managerSlot,
      card({ title: `Team ${id}`, body: loading(refresh ? 'Fetching from FPL…' : 'Loading your team…') }),
    );
    let e;
    try {
      e = await api.getEntry(id, { season: this.season(), pool: this.values.dir || undefined, refresh });
    } catch (err) {
      if (seq !== this.entrySeq) return;
      this.entry = null;
      fill(
        this.managerSlot,
        errorCard(err, {
          title: `Team ${id} could not be loaded`,
          retry: () => this.loadEntry(id, { apply, refresh }),
        }),
      );
      this.renderSquad();
      return;
    }
    if (seq !== this.entrySeq) return;
    this.entry = e;
    this.store.set('lastEntry', id);
    this.save({ entry: id });
    if (apply) {
      const p = { entry: id };
      if (this.values.team_state) {
        p.team_state = undefined;
        this.save({ manual: null });
      }
      // A bare --entry run replays the season from GW1: plan the next deadline unless a round was chosen.
      if (!this.st.fromTouched) p.from_r = e.gw;
      this.patch(p);
      this.ctx.setParams({ ...this.ctx.params, entry: id });
    }
    this.renderManager();
    this.renderSquad();
    this.renderEntryHint();
    this.renderChips();
  },

  clearEntry() {
    this.entrySeq++;
    this.entry = null;
    this.entryInput.value = '';
    this.save({ entry: undefined, manual: null });
    this.patch({ entry: undefined, team_state: undefined, ...(this.st.fromTouched ? {} : { from_r: undefined }) });
    const { entry: _entry, ...rest } = this.ctx.params;
    this.ctx.setParams(rest);
    this.renderManager();
    this.renderSquad();
    this.renderChips();
  },

  renderEntryHint() {
    const v = this.values;
    const next = this.entry?.gw ?? num(this.meta?.next_gw);
    const from = num(v.from_r);
    const planNext = next
      ? h(
          'button.btn.sm',
          {
            type: 'button',
            onClick: () => {
              this.save({ fromTouched: false });
              this.patch({ from_r: next });
            },
          },
          `Plan GW${next} only`,
        )
      : null;
    let body;
    if (v.team_state)
      body = callout('info', `Starting from your edited squad (--team-state); the plan starts at GW${from ?? '?'}.`);
    else if (v.entry && next && from > next)
      body = callout(
        'warn',
        `GW${from} is past the next deadline (GW${next}): FPL has no squad for it yet, so a team run can start at GW${next} at the latest. `,
        planNext,
      );
    else if (v.entry && from > 1)
      body = callout(
        'gain',
        `Planning from GW${from}: the solver starts from this squad, bank and free transfers (--entry ${v.entry} --from-r ${from}).`,
      );
    else if (v.entry)
      body = callout(
        'warn',
        'With a team but no First gameweek, the run re-simulates the whole season from GW1 using your history. ',
        planNext,
      );
    else
      body = h(
        'p.small.muted',
        null,
        'No team loaded: the solver builds a squad from £100.0m. A bare run (no First gameweek) re-simulates the season from GW1 up to the next deadline. ',
        from ? null : planNext,
      );
    fill(this.entryHint, body);
    this.ctx.setTitle([this.entry?.team_name, from ? `from GW${from}` : null].filter(Boolean).join(' · ') || null);
  },

  renderManager() {
    const e = this.entry;
    if (!e) {
      this.managerSlot.replaceChildren();
      return;
    }
    const left = (e.chips_available || []).map((c) => pill(chipName(c), 'gain'));
    const used = (e.chips_used || []).map((c) => pill(`${chipName(c.chip)} GW${c.gw}`));
    fill(
      this.managerSlot,
      card({
        title: e.team_name || `Team ${e.entry_id}`,
        className: 'pl-manager',
        sub: [e.manager, `ID ${e.entry_id}`, seasonLabel(e.season)].filter(Boolean).join(' · '),
        actions: [
          h(
            'button.icon-btn',
            {
              type: 'button',
              title: `Refetch from FPL: writes the entry cache under ml/solver/data/entry_data/${e.season}/${e.entry_id}/ (tracked in git)`,
              'aria-label': 'Refetch from FPL',
              onClick: () => this.loadEntry(e.entry_id, { refresh: true }),
            },
            icon('reset', { size: 16 }),
          ),
          h(
            'button.icon-btn',
            {
              type: 'button',
              title: 'Forget this team',
              'aria-label': 'Forget this team',
              onClick: () => this.clearEntry(),
            },
            icon('close', { size: 16 }),
          ),
        ],
        body: [
          h(
            'div.pl-tiles',
            null,
            statTile({
              label: 'Overall rank',
              value: fmt.int(e.overall_rank),
              sub: e.gw_rank ? `GW${e.state_gw}: ${fmt.int(e.gw_rank)}` : null,
            }),
            statTile({
              label: 'Points',
              value: fmt.int(e.points),
              sub: e.gw_points != null ? `GW${e.state_gw}: ${e.gw_points}` : null,
            }),
            statTile({ label: 'Bank', value: fmt.money(e.bank), tone: e.bank < 0 ? 'loss' : null }),
            statTile({ label: 'Free transfers', value: e.ft ?? '—', sub: `for GW${e.gw}` }),
            statTile({
              label: 'Squad value',
              value: fmt.money(e.squad_value),
              sub: `selling ${fmt.money(e.selling_value)}`,
            }),
          ),
          h(
            'div.pl-chiprow',
            null,
            h('span.small.muted', null, 'Chips left'),
            left.length ? left : h('span.small', null, 'none'),
            used.length ? [h('span.small.muted', null, 'played'), used] : null,
          ),
          (e.warnings || []).map((w) => callout('warn', w)),
          h(
            'p.small.muted',
            null,
            e.cached ? 'From the local cache' : 'Fetched from FPL',
            e.fetched_epoch ? ` · history ${fmt.ago(e.fetched_epoch)}` : '',
            '. Transfers already made for the coming GW are not visible to the public API.',
          ),
        ],
      }),
    );
  },

  // ---- squad, locks and bans

  squadSource() {
    const m = this.values.team_state ? this.st.manual : null;
    if (m) return { ...m, manual: true };
    const e = this.entry;
    return (
      e && {
        xi: e.xi,
        bench: e.bench,
        captain: e.captain,
        vice: e.vice,
        gw: e.gw,
        horizon: e.horizon,
        players: Object.fromEntries((e.squad || []).map((p) => [p.id, p])),
      }
    );
  },

  renderSquad() {
    this.squadSeason = this.season();
    const src = this.squadSource();
    const row = (id) => {
      const p = src.players?.[id] || { id, name: `#${id}` };
      const pos = posName(p.pos);
      return h(
        'li.pl-sq',
        { dataset: { pid: id } },
        h('span.pl-pos', { class: pos?.toLowerCase() }, pos || '?'),
        h(
          'div.pl-sq-main',
          null,
          h(
            'div.pl-sq-name',
            null,
            h('span.truncate', null, p.name),
            id === src.captain
              ? h('span.badge', { title: 'Captain' }, 'C')
              : id === src.vice
                ? h('span.badge', { title: 'Vice-captain' }, 'V')
                : null,
            statusDot(p.status, { chance: p.chance, news: p.news }),
          ),
          h(
            'div.pl-sq-sub',
            null,
            [p.club, fmt.money(p.sell_price ?? p.price), num(p.xp_sum) != null ? `${fmt.pts(p.xp_sum)} xP` : null]
              .filter(Boolean)
              .join(' · '),
          ),
        ),
        this.markBtn('lock', id, p.name),
        this.markBtn('ban', id, p.name),
      );
    };
    const horizon = src?.horizon?.length ? ` · xP = GW${src.horizon[0]}–${src.horizon.at(-1)}` : '';
    const back = this.st.entry
      ? h('button.btn.sm', { type: 'button', onClick: () => this.useEntrySquad() }, 'Back to my FPL squad')
      : h('button.btn.sm', { type: 'button', onClick: () => this.useEntrySquad() }, 'Discard edited squad');
    fill(
      this.squadSlot,
      card({
        title: src ? `Squad going into GW${src.manual ? (src.from_r ?? src.gw + 1) : src.gw}` : 'Squad, locks & bans',
        className: 'pl-squad',
        sub: `Lock = must keep (--must-have) · Ban = sell, never buy (--exclude)${horizon}`,
        actions: h(
          'button.btn.sm',
          { type: 'button', onClick: () => this.openSquadEditor() },
          icon('swap', { size: 14 }),
          src ? 'Edit squad' : 'Build a squad',
        ),
        body: [
          src?.manual ? callout('info', 'Using your edited squad (--team-state). ', back) : null,
          src
            ? h(
                'ul.list.pl-squad-list',
                null,
                (src.xi || []).map(row),
                src.bench?.length ? h('li.pl-bench-label', null, 'Bench') : null,
                (src.bench || []).map(row),
              )
            : h(
                'p.small.muted',
                null,
                'Load your team to lock or ban squad players, or build a squad by hand. Locks and bans below work for fresh builds too.',
              ),
          h('h3.pl-h3', null, 'Lock in or ban other players'),
          h('div.stack.tight', null, this.ctl('must_have'), this.ctl('exclude')),
        ],
      }),
    );
    this.paintMarks();
  },

  markBtn(kind, id, name) {
    return h(
      'button.icon-btn.pl-mark',
      {
        type: 'button',
        class: kind,
        dataset: { kind },
        'aria-pressed': 'false',
        'aria-label': `${kind === 'lock' ? 'Lock' : 'Ban'} ${name}`,
        onClick: () => this.toggleMark(kind, id),
      },
      icon(kind, { size: 16 }),
    );
  },

  paintMarks() {
    const lists = { lock: toks(this.values.must_have), ban: toks(this.values.exclude) };
    for (const li of this.squadSlot.querySelectorAll('.pl-sq[data-pid]')) {
      const id = li.dataset.pid;
      for (const b of li.querySelectorAll('.pl-mark')) {
        const kind = b.dataset.kind;
        const tok = findTok(lists[kind], id);
        const win = tok?.includes('@') ? ` (GW${tok.split('@')[1]})` : '';
        b.setAttribute('aria-pressed', String(!!tok));
        b.title =
          kind === 'lock'
            ? tok
              ? `Locked${win}: the squad must keep him. Click to unlock.`
              : 'Lock: the squad must keep him (--must-have)'
            : tok
              ? `Banned${win}: sold and never bought back. Click to lift.`
              : 'Ban: sell him and never buy him back (--exclude)';
      }
      li.classList.toggle('locked', !!findTok(lists.lock, id));
      li.classList.toggle('banned', !!findTok(lists.ban, id));
    }
  },

  useEntrySquad() {
    this.save({ manual: null });
    const entry = this.st.entry;
    this.patch({ team_state: undefined, entry });
    if (entry && !this.entry) this.loadEntry(entry);
    else this.renderSquad();
  },
};
