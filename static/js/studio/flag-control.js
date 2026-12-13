// Studio solver flag controls and input widgets.

import * as api from '../api.js';
import { fin, fmt, h, icon, norm, plural, toNum, uid } from '../ui.js';
import { readNum } from './kit.js';
import { combo, playerOption, playerRank } from './player-picker.js';
import { blankish, flagLabel, isDefaultValue, seasonDefaults, showValue, unitView } from './flag-values.js';

/** A "?" button with a tooltip bubble (hover, focus or click; Esc closes); `label` is its accessible name. */
export function infoTip(label, ...body) {
  const id = uid('tip');
  const bubble = h('div.tip-body', { id, role: 'tooltip' }, ...body);
  const btn = h('button.tip-btn', { type: 'button', 'aria-label': label, 'aria-describedby': id }, '?');
  const wrap = h('span.tip', null, btn, bubble);
  // Keep the bubble inside the viewport (no horizontal page scroll on phones).
  const place = () => {
    const room = innerWidth - 8 - btn.getBoundingClientRect().left;
    bubble.style.left = `${Math.min(-8, room - Math.min(340, innerWidth - 24))}px`; // 340 = CSS max-width
  };
  wrap.addEventListener('pointerenter', place);
  wrap.addEventListener('focusin', place);
  btn.addEventListener('click', () => {
    wrap.classList.toggle('open');
    place();
  });
  btn.addEventListener('blur', () => wrap.classList.remove('open'));
  btn.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') wrap.classList.remove('open');
  });
  return wrap;
}

function helpTip(f) {
  const uv = unitView(f);
  const def =
    f.kind === 'bool'
      ? f.default
        ? 'on'
        : 'off'
      : blankish(f.default)
        ? showValue(f.default)
        : uv
          ? uv.text(f.default)
          : `${showValue(f.default)}${f.unit ? ` ${f.unit}` : ''}`;
  const bySeason = seasonDefaults(f);
  // the box's unit against the flag's: 1.5 → --cash=15 (the default, if any, as the example)
  const eg = uv && (fin(f.default) ? toNum(f.default) : uv.solver(1.5));
  return infoTip(
    `About ${flagLabel(f)}`,
    h('code.tip-flag', null, f.flag || `--${f.dest.replace(/_/g, '-')}`),
    f.help ? h('p', null, f.help) : null,
    f.sentinel_note ? h('p.muted', null, f.sentinel_note) : null,
    uv
      ? h('p.muted', null, `Enter ${uv.unit} here; the command gets ${f.unit} (${uv.show(eg)} → ${f.flag}=${eg}).`)
      : null,
    h(
      'p.muted',
      null,
      f.inverted
        ? `Default: on · passing ${f.flag} turns it off`
        : `Default: ${def}${f.aliases?.length ? ` · also ${f.aliases.join(', ')}` : ''}`,
    ),
    bySeason ? h('p.muted', null, `Season defaults: ${bySeason}`) : null,
  );
}

let defaultPlayersP = null;
const lazyPlayers = () => {
  defaultPlayersP ||= api
    .getPlayers()
    .then((d) => d?.players || [])
    .catch((e) => {
      defaultPlayersP = null;
      throw e;
    });
  return defaultPlayersP;
};

/** Comma-joined token list editor (players / pools): chips + a combobox + raw-text escape hatch. */
function tokenWidget({ id, value, emit, combo: comboOpts, describe, placeholder }) {
  let tokens = String(value ?? '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  const chips = h('div.chips');
  const raw = h('input.input.mono', {
    type: 'text',
    hidden: true,
    placeholder,
    spellcheck: 'false',
    'aria-label': 'Raw value',
  });
  const cb = combo({
    ...comboOpts,
    onPick: (it) => {
      const t = comboOpts.token(it);
      if (!tokens.includes(t)) tokens.push(t);
      commit();
    },
  });
  cb.input.id = id;
  const toggle = h(
    'button.btn.sm.ghost',
    { type: 'button', title: 'Edit the raw comma-separated value' },
    'Edit as text',
  );
  toggle.addEventListener('click', () => {
    const toRaw = raw.hidden;
    raw.hidden = !toRaw;
    cb.el.hidden = toRaw;
    chips.hidden = toRaw;
    toggle.textContent = toRaw ? 'Done' : 'Edit as text';
    if (toRaw) {
      raw.value = tokens.join(',');
      raw.focus();
    } else sync(raw.value, true);
  });
  raw.addEventListener('change', () => sync(raw.value, true));
  function paint() {
    chips.replaceChildren(
      ...tokens.map((t, i) =>
        h(
          'span.chip',
          { title: t },
          describe(t),
          h(
            'button.chip-x',
            {
              type: 'button',
              'aria-label': `Remove ${t}`,
              onClick: () => {
                tokens.splice(i, 1);
                commit();
              },
            },
            icon('close', { size: 12 }),
          ),
        ),
      ),
    );
  }
  function commit() {
    paint();
    emit(tokens.length ? tokens.join(',') : undefined);
  }
  function sync(v, fire) {
    tokens = String(v ?? '')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    paint();
    if (fire) emit(tokens.length ? tokens.join(',') : undefined);
  }
  paint();
  return {
    el: h('div.token-widget', null, chips, h('div.row.tight', null, cb.el, toggle), raw),
    sync: (v) => sync(v, false),
    refresh: paint,
    cb,
  };
}

/**
 * → one setting row; opts {players, meta}. Values by widget: toggle → bool; number → number; text/select/pool/players
 * → string; rounds → int[]; season → int. onChange(value, flag); undefined = back to default (drop the key). Inverted
 * (store_false) flags show by effect: checked = the dest's value (default true). Element: .setValue(v) re-syncs
 * without firing onChange.
 */
export function flagControl(flag, value, onChange, opts = {}) {
  const f = flag;
  const id = uid(`f-${f.dest}`);
  const kind = f.widget;
  let cur = value;
  const wrap = h('div.flag', { class: `w-${kind}`, dataset: { dest: f.dest } });
  const dot = h('span.flag-dot', { title: 'Changed from default', 'aria-hidden': 'true' });
  const reset = h(
    'button.icon-btn.flag-reset',
    {
      type: 'button',
      title: 'Reset to default',
      'aria-label': `Reset ${flagLabel(f)} to default`,
      onClick: () => {
        set(undefined);
        w.sync(undefined);
      },
    },
    icon('reset', { size: 14 }),
  );
  const err = h('span.flag-err', { role: 'alert' });
  function refresh() {
    const changed = !isDefaultValue(f, cur);
    wrap.classList.toggle('changed', changed);
    reset.hidden = !changed;
  }
  function set(v) {
    cur = v;
    err.textContent = '';
    refresh();
    onChange?.(v, f);
  }
  const fail = (msg) => {
    err.textContent = msg;
  };
  const w = buildWidget(f, kind, id, () => cur, set, fail, opts);
  w.sync(cur);
  const label = h('label.flag-label', { htmlFor: id }, flagLabel(f));
  wrap.append(
    h(
      'div.flag-head',
      null,
      label,
      helpTip(f),
      dot,
      f.advanced ? h('span.flag-adv', { title: 'Advanced setting' }, 'adv') : null,
      h('span.spacer'),
      reset,
    ),
    w.el,
    err,
  );
  refresh();
  wrap.setValue = (v) => {
    cur = v;
    w.sync(v);
    err.textContent = '';
    refresh();
  };
  return wrap;
}

const isToken = (v) => typeof v === 'string' && v.startsWith('@'); // e.g. "@next_gw", resolved server-side
const hint = (f, fallback) => f.placeholder || fallback;

function buildWidget(f, kind, id, get, set, fail, opts) {
  const dflt = f.default;
  const shown = (v) => (blankish(v) ? (blankish(dflt) ? '' : String(dflt)) : String(v));
  if (kind === 'toggle') {
    const box = h('input.switch', { type: 'checkbox', id, role: 'switch' });
    box.addEventListener('change', () => set(box.checked === Boolean(dflt) ? undefined : box.checked));
    return {
      el: box,
      sync: (v) => {
        box.checked = v === undefined ? Boolean(dflt) : Boolean(v);
      },
    };
  }
  if (kind === 'number') {
    const isInt = f.kind === 'int';
    const uv = unitView(f); // e.g. --cash: the box takes £m, the value stays in tenths
    const view = (v) => (uv && fin(v) ? uv.show(v) : String(v));
    const empty = blankish(dflt) ? hint(f, f.sentinel_note ? 'auto' : 'not set') : `default ${view(dflt)}`;
    const input = h('input.input.num', {
      type: 'number',
      id,
      step: uv ? uv.step : isInt ? 1 : 'any',
      inputmode: isInt && !uv ? 'numeric' : 'decimal',
      placeholder: empty,
    });
    // The box shows the default as its value, so typing must replace it; the focusing click would drop the selection on
    // mouseup, so that mouseup is cancelled.
    let focusing = false;
    input.addEventListener('focus', () => {
      input.select();
      focusing = true;
    });
    input.addEventListener('mouseup', (e) => {
      if (focusing) e.preventDefault();
      focusing = false;
    });
    input.addEventListener('keydown', () => {
      focusing = false;
    });
    input.addEventListener('change', () => {
      const { bad, n } = readNum(input); // blank: n undefined = back to the default
      const v = uv && n !== undefined ? uv.solver(n) : n;
      if (bad || (v !== undefined && !(isInt ? Number.isInteger(v) : Number.isFinite(v)))) {
        return fail(
          uv && Number.isFinite(n)
            ? `Enter ${uv.unit} to ${plural(uv.dp, 'decimal place')}, e.g. ${(1.5).toFixed(uv.dp)}.`
            : isInt
              ? 'Enter a whole number.'
              : 'Enter a number.',
        );
      }
      if (uv && v !== undefined && v < uv.min) return fail(`Enter at least ${uv.text(uv.min)}.`);
      set(v);
      if (uv && v !== undefined) input.value = view(v); // "1.50" → "1.5": the box shows what was sent
    });
    const sync = (v) => {
      input.placeholder = isToken(v) ? v.slice(1).replace(/_/g, ' ') : empty;
      input.value = isToken(v) ? '' : blankish(v) ? (blankish(dflt) ? '' : view(dflt)) : view(v);
    };
    const unit = uv?.unit ?? f.unit;
    return { el: unit ? h('div.with-unit', null, input, h('span.unit', null, unit)) : input, sync };
  }
  if (kind === 'rounds') {
    // Chip rounds default per season (2026 has none), so a fixed example would mislead.
    const ph = f.default_by_season ? 'season default' : hint(f, blankish(dflt) ? 'none, e.g. 19' : String(dflt));
    const input = h('input.input.mono', {
      type: 'text',
      id,
      inputmode: 'numeric',
      spellcheck: 'false',
      placeholder: ph,
    });
    input.addEventListener('change', () => {
      const parts = input.value.split(/[\s,]+/).filter(Boolean);
      if (!parts.length) return set(undefined);
      const nums = [...new Set(parts.map(Number))];
      if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 38))
        return fail('Use gameweek numbers 1-38 separated by commas, or 0 for none.');
      // 0 = none: drops the season default (main.py skips rounds <= 0), so it only means something alone
      if (nums.includes(0) && nums.length > 1) return fail('0 means no rounds: enter it on its own.');
      set(nums.sort((a, b) => a - b));
    });
    return {
      el: input,
      sync: (v) => {
        input.value = Array.isArray(v) ? v.join(', ') : blankish(v) ? '' : String(v);
      },
    };
  }
  if ((kind === 'select' || kind === 'season') && f.kind === 'str' && f.placeholder) {
    // Suggested values, but any string is valid (e.g. "auto-raw" or "0.001,0.25,0.2,0.15").
    const dl = h(
      'datalist',
      { id: `${id}-dl` },
      (f.choices || []).map((c) => h('option', { value: String(c) })),
    );
    const input = h('input.input.mono', {
      type: 'text',
      id,
      list: `${id}-dl`,
      spellcheck: 'false',
      placeholder: blankish(dflt) ? hint(f, 'not set') : String(dflt),
    });
    input.addEventListener('change', () => {
      const s = input.value.trim();
      set(!s || s === String(dflt) ? undefined : s);
    });
    return {
      el: h('div', null, input, dl),
      sync: (v) => {
        input.value = blankish(v) ? '' : String(v);
      },
    };
  }
  if (kind === 'select' || kind === 'season') {
    const labels = f.choice_labels || {};
    const sel = h('select.select', { id });
    const fill = (choices) => {
      const list = choices.map(String);
      if (!blankish(dflt) && !list.includes(String(dflt))) list.unshift(String(dflt));
      sel.replaceChildren(
        blankish(dflt) ? h('option', { value: '' }, 'Default') : null,
        ...list.map((c) => h('option', { value: c }, (labels[c] ?? c) + (c === String(dflt) ? ' (default)' : ''))),
      );
      sel.value = shown(get());
    };
    sel.addEventListener('change', () => {
      const v = sel.value;
      if (v === '' || v === String(dflt)) return set(undefined);
      set(kind === 'season' || f.kind === 'int' ? Number(v) : v);
    });
    if (f.choices?.length) fill(f.choices);
    else {
      fill([]);
      if (kind === 'season')
        Promise.resolve(opts.meta || api.getMeta())
          .then((m) => fill(m?.seasons || []))
          .catch(() => {});
    }
    return {
      el: sel,
      sync: (v) => {
        sel.value = shown(v);
      },
    };
  }
  if (kind === 'players') {
    const known = new Map();
    const describe = (t) => {
      const [who, win] = t.split('@');
      const name = known.get(who.trim())?.name ?? who;
      return win ? `${name} (GW${win.replace('-', '–')})` : name;
    };
    const tw = tokenWidget({
      id,
      value: get(),
      emit: set,
      describe,
      placeholder: hint(f, '123456@6-8,Salah'),
      combo: {
        items: [],
        rank: playerRank,
        renderItem: playerOption,
        placeholder: 'Add a player…',
        label: flagLabel(f),
        token: (p) => String(p.id),
      },
    });
    const load = (list) => {
      for (const p of list || []) known.set(String(p.id), p);
      tw.cb.setItems(list);
      tw.refresh();
    };
    if (opts.players)
      Promise.resolve(opts.players)
        .then(load)
        .catch(() => {});
    else if (!blankish(get()))
      lazyPlayers()
        .then(load)
        .catch(() => {}); // name the ids already set
    else
      tw.cb.input.addEventListener(
        'focus',
        () =>
          lazyPlayers()
            .then(load)
            .catch((e) => fail(e.message)),
        { once: true },
      );
    return tw;
  }
  if (kind === 'pool') {
    const rank = (p, q) => (!q ? 0 : norm(p.name).startsWith(q) ? 1 : norm(p.name).includes(q) ? 2 : null);
    const tw = tokenWidget({
      id,
      value: get(),
      emit: set,
      describe: (t) => t,
      placeholder: 'dir1,dir2 or prod',
      combo: {
        items: (f.choices || []).map((name) => ({ name, sub: '' })),
        rank,
        openOnFocus: true,
        label: flagLabel(f),
        placeholder: blankish(dflt) ? 'Season default pool' : `default ${dflt}`,
        renderItem: (p) => [h('span.opt-main', null, p.name), h('span.opt-sub', null, p.sub)],
        token: (p) => p.name,
      },
    });
    // meta.pools (prod alias first) carries file counts and ages; f.choices is the bare name list.
    Promise.resolve(opts.meta || api.getMeta())
      .then((m) => {
        const aliasDirs = (m?.prod_alias?.dirs || []).join(', ');
        if (m?.pools?.length)
          tw.cb.setItems(
            m.pools.map((p) => ({
              name: p.name,
              sub: [
                p.alias && `= ${aliasDirs}`,
                p.is_default && 'season default',
                fin(p.n_files) && `${p.n_files} files`,
                p.archived && 'archived',
                p.mtime && fmt.ago(p.mtime),
              ]
                .filter(Boolean)
                .join(' · '),
            })),
          );
      })
      .catch(() => {});
    return tw;
  }
  // text
  const input = h('input.input', {
    type: 'text',
    id,
    spellcheck: 'false',
    placeholder: hint(f, blankish(dflt) ? 'not set' : String(dflt)),
  });
  input.addEventListener('change', () => {
    const s = input.value.trim();
    set(!s || s === String(dflt) ? undefined : s);
  });
  return {
    el: input,
    sync: (v) => {
      input.value = blankish(v) ? '' : String(v);
    },
  };
}
