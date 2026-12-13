// Manual squad editing and team-state submission.
import * as api from '../../api.js';
import { fill, fmt, h, icon, plural, posName, toast } from '../../ui.js';
import { callout, errText, field, loading, modal, pick, readNum } from '../../studio/kit.js';
import { playerPicker } from '../../studio/player-picker.js';
import { POS_SLOTS, XI_RANGE, num } from './model.js';

export const squadEditorMethods = {
  async openSquadEditor() {
    const season = this.season();
    const m = this.values.team_state && this.st.manual?.season === season ? this.st.manual : null;
    const e = this.entry?.season === season ? this.entry : null;
    const ts = m || e?.team_state || null;
    const body = h('div.pl-ed', null, loading('Loading players…'));
    /** @type {() => boolean|Promise<boolean>} */
    let save = () => false; // until the players have loaded
    const dlg = modal({
      title: 'Edit squad',
      wide: true,
      body,
      actions: [
        { label: 'Cancel', kind: 'ghost' },
        { label: 'Use this squad', kind: 'primary', onClick: () => save() },
      ],
    });
    const list = await this.players(season);
    const byId = new Map(list.map((p) => [Number(p.id), p]));
    const known = { ...(m?.players || {}), ...Object.fromEntries((e?.squad || []).map((p) => [p.id, p])) };
    const info = (id) => byId.get(Number(id)) || known[id] || { id, name: `#${id}` };
    const d = {
      gw: ts?.gw ?? Math.max(1, (num(this.meta?.next_gw) || 2) - 1),
      slots: Object.fromEntries(Object.keys(POS_SLOTS).map((p) => [p, []])),
      xi: new Set((ts?.xi || []).map(Number)),
      captain: num(ts?.captain),
      vice: num(ts?.vice),
      bank: num(ts?.bank) ?? 0,
      ft: num(ts?.ft) ?? 1,
      pp: { ...(ts?.purchase_prices || {}) },
      chips: ts?.chips_used || [],
      benchOrder: (ts?.bench || []).map(Number),
      replacing: null,
    };
    for (const id of [...(ts?.xi || []), ...(ts?.bench || [])].map(Number)) {
      const pos = posName(info(id).pos);
      if (pos && d.slots[pos].length < POS_SLOTS[pos]) d.slots[pos].push(id);
    }
    for (const pos of Object.keys(POS_SLOTS)) while (d.slots[pos].length < POS_SLOTS[pos]) d.slots[pos].push(null);
    const squad = () =>
      Object.values(d.slots)
        .flat()
        .filter((x) => x != null);
    // The GW the plan starts at: the state's own from_r (a GW later after a free hit straight after the state round;
    // api/entry.py), else the GW after the one typed in.
    const planFrom = () => (num(ts?.from_r) != null && d.gw === num(ts.gw) ? num(ts.from_r) : d.gw + 1);
    const xiCount = (pos) => d.slots[pos].filter((id) => id != null && d.xi.has(id)).length;

    const setSlot = (pos, i, id) => {
      const old = d.slots[pos][i];
      d.slots[pos][i] = id;
      d.replacing = null;
      if (old != null) {
        if (d.xi.delete(old) && id != null) d.xi.add(id);
        if (d.captain === old) d.captain = id;
        if (d.vice === old) d.vice = id;
        d.benchOrder = d.benchOrder.map((x) => (x === old ? id : x)).filter((x) => x != null);
      } else if (id != null && d.xi.size < 11 && xiCount(pos) < XI_RANGE[pos][1]) d.xi.add(id);
      paint();
    };
    const benchOutfield = () => {
      const out = squad().filter((id) => !d.xi.has(id) && posName(info(id).pos) !== 'GK');
      return [...d.benchOrder.filter((id) => out.includes(id)), ...out.filter((id) => !d.benchOrder.includes(id))];
    };
    const problems = () => {
      const errs = [];
      const ids = squad();
      if (ids.length < 15) errs.push(`${15 - ids.length} empty slot(s)`);
      if (d.xi.size !== 11) errs.push(`the XI has ${plural(d.xi.size, 'player')}, needs 11`);
      for (const [pos, [lo, hi]] of Object.entries(XI_RANGE)) {
        const n = xiCount(pos);
        if (n < lo || n > hi) errs.push(`XI needs ${lo === hi ? lo : `${lo}–${hi}`} ${pos}, has ${n}`);
      }
      const clubs = {};
      for (const id of ids) {
        const c = info(id).club;
        if (c) clubs[c] = (clubs[c] || 0) + 1;
      }
      for (const [c, n] of Object.entries(clubs)) if (n > 3) errs.push(`${n} players from ${c} (max 3)`);
      if (!d.xi.has(d.captain)) errs.push('pick a captain in the XI');
      if (!d.xi.has(d.vice) || d.vice === d.captain) errs.push('pick a different vice-captain in the XI');
      if (!(d.bank >= 0 && d.bank <= 100)) errs.push('bank must be £0–100m');
      if (!(Number.isInteger(d.ft) && d.ft >= 1 && d.ft <= 5)) errs.push('free transfers must be 1–5');
      return errs;
    };

    const slotRow = (pos, i) => {
      const id = d.slots[pos][i];
      const key = `${pos}:${i}`;
      if (id == null || d.replacing === key) {
        return h(
          'li.pl-ed-slot.empty',
          null,
          h('span.pl-pos', { class: pos.toLowerCase() }, pos),
          playerPicker({
            players: list.filter((p) => posName(p.pos) === pos),
            exclude: squad(),
            placeholder: id == null ? `Add a ${pos}…` : `Replace ${info(id).name}…`,
            label: `Pick a ${pos}`,
            onPick: (p) => setSlot(pos, i, Number(p.id)),
          }),
          id != null
            ? h(
                'button.btn.sm.ghost',
                {
                  type: 'button',
                  onClick: () => {
                    d.replacing = null;
                    paint();
                  },
                },
                'Cancel',
              )
            : null,
        );
      }
      const p = info(id);
      const radio = (role) =>
        h(
          'label.pl-ed-arm',
          { title: role === 'captain' ? 'Captain' : 'Vice-captain' },
          h('input', {
            type: 'radio',
            name: `${dlg.el.id || 'ed'}-${role}`,
            checked: d[role] === id,
            disabled: !d.xi.has(id),
            onChange: () => {
              d[role] = id;
              if (role === 'captain' && d.vice === id) d.vice = null;
              if (role === 'vice' && d.captain === id) d.captain = null;
              paint();
            },
          }),
          role === 'captain' ? 'C' : 'V',
        );
      return h(
        'li.pl-ed-slot',
        { class: { 'is-bench': !d.xi.has(id) } },
        h('span.pl-pos', { class: pos.toLowerCase() }, pos),
        h(
          'label.check.pl-ed-xi',
          { title: 'In the starting XI' },
          h('input', {
            type: 'checkbox',
            checked: d.xi.has(id),
            onChange: (ev) => {
              if (ev.target.checked) d.xi.add(id);
              else {
                d.xi.delete(id);
                if (d.captain === id) d.captain = null;
                if (d.vice === id) d.vice = null;
              }
              paint();
            },
          }),
          'XI',
        ),
        radio('captain'),
        radio('vice'),
        h(
          'div.pl-ed-name',
          null,
          h('span.strong.truncate', null, p.name),
          h('span.small.muted', null, [p.club, fmt.money(p.price)].filter(Boolean).join(' · ')),
        ),
        h(
          'button.icon-btn',
          {
            type: 'button',
            title: 'Replace',
            'aria-label': `Replace ${p.name}`,
            onClick: () => {
              d.replacing = key;
              paint();
            },
          },
          icon('swap', { size: 15 }),
        ),
        h(
          'button.icon-btn',
          { type: 'button', title: 'Remove', 'aria-label': `Remove ${p.name}`, onClick: () => setSlot(pos, i, null) },
          icon('close', { size: 15 }),
        ),
      );
    };

    const numInput = (label, key, attrs, hint) =>
      field(
        label,
        h('input.input.num', {
          type: 'number',
          value: d[key],
          ...attrs,
          onChange: (ev) => {
            const { n } = readNum(ev.target);
            if (n === undefined) ev.target.value = d[key];
            else {
              d[key] = n;
              paint();
            }
          },
        }),
        hint,
      );

    function paint() {
      const errs = problems();
      const bench = benchOutfield();
      fill(
        body,
        h(
          'div.pl-ed-top',
          null,
          numInput('Squad after GW', 'gw', { min: 1, max: 37, step: 1 }, `the plan starts at GW${planFrom()}`),
          numInput('Bank (£m)', 'bank', { min: 0, max: 100, step: 0.1 }),
          numInput(`Free transfers for GW${planFrom()}`, 'ft', { min: 1, max: 5, step: 1 }),
        ),
        Object.keys(POS_SLOTS).map((pos) =>
          h(
            'section.pl-ed-pos',
            null,
            h('h4.pl-h4', null, `${pos} · ${d.slots[pos].filter((x) => x != null).length}/${POS_SLOTS[pos]}`),
            h(
              'ul.list',
              null,
              d.slots[pos].map((_, i) => slotRow(pos, i)),
            ),
          ),
        ),
        h(
          'section.pl-ed-pos',
          null,
          h('h4.pl-h4', null, 'Bench order (after the goalkeeper)'),
          bench.length
            ? h(
                'ol.pl-ed-bench',
                null,
                bench.map((id, i) =>
                  h(
                    'li',
                    null,
                    h('span.truncate', null, info(id).name),
                    i
                      ? h(
                          'button.icon-btn',
                          {
                            type: 'button',
                            title: 'Move up',
                            'aria-label': `Move ${info(id).name} up`,
                            onClick: () => {
                              const o = bench.slice();
                              [o[i - 1], o[i]] = [o[i], o[i - 1]];
                              d.benchOrder = o;
                              paint();
                            },
                          },
                          '↑',
                        )
                      : null,
                  ),
                ),
              )
            : h('p.small.muted', null, 'Untick XI on four players to fill the bench.'),
        ),
        errs.length
          ? callout('warn', h('strong', null, 'Not ready: '), errs.join('; '), '.')
          : callout('gain', 'Valid squad. Purchase prices you do not know default to the current price.'),
      );
    }

    save = async () => {
      const errs = problems();
      if (errs.length) {
        toast(errs[0], 'warn');
        return false;
      }
      const order = (ids) =>
        ids.sort(
          (a, b) =>
            Object.keys(POS_SLOTS).indexOf(posName(info(a).pos)) - Object.keys(POS_SLOTS).indexOf(posName(info(b).pos)),
        );
      const xi = order(squad().filter((id) => d.xi.has(id)));
      const bench = [...squad().filter((id) => !d.xi.has(id) && posName(info(id).pos) === 'GK'), ...benchOutfield()];
      const ids = [...xi, ...bench];
      const tag = this.values.entry || this.st.entry || 'manual';
      let res;
      try {
        res = await api.saveTeamState({
          season,
          gw: d.gw,
          xi,
          bench,
          captain: d.captain,
          vice: d.vice,
          bank: d.bank,
          ft: d.ft,
          purchase_prices: pick(d.pp, ids.map(String)),
          chips_used: d.chips,
          name: `planner-${tag}-gw${d.gw}`,
        });
      } catch (err) {
        toast(errText(err), 'error');
        return false;
      }
      const brief = (id) => pick(info(id), ['id', 'name', 'club', 'pos', 'price', 'status', 'chance', 'news']);
      this.save({
        manual: {
          season,
          gw: d.gw,
          from_r: res.from_r,
          xi,
          bench,
          captain: d.captain,
          vice: d.vice,
          bank: d.bank,
          ft: d.ft,
          path: res.path,
          purchase_prices: pick(d.pp, ids.map(String)),
          chips_used: d.chips,
          players: Object.fromEntries(ids.map((id) => [id, brief(id)])),
        },
      });
      const from = num(this.values.from_r);
      // --from-r must come after the state's round (main._load_team_state), and after a free hit that follows it
      this.patch({
        team_state: res.path,
        entry: undefined,
        from_r: this.st.fromTouched && from >= res.from_r ? from : res.from_r,
      });
      this.renderSquad();
      for (const w of res.warnings || []) toast(w, 'warn');
      toast(`Squad saved: the plan starts at GW${res.from_r}`, 'ok');
      return true;
    };
    paint();
  },
};
