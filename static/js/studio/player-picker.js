// Studio type-ahead controls and player selection.

import { fin, fmt, h, icon, norm, posName, uid } from '../ui.js';

/** Type-ahead: items (array or Promise), rank(item, q) → number|null (lower = better). */
/** @param {{items?: object[]|Promise<object[]>, rank: (item, query: string) => number|null, renderItem: (item) => unknown, onPick?: (item) => unknown, placeholder?: string, label?: string, limit?: number, openOnFocus?: boolean}} options */
export function combo({
  items = [],
  rank,
  renderItem,
  onPick,
  placeholder = 'Search…',
  label,
  limit = 12,
  openOnFocus = false,
}) {
  const listId = uid('lb');
  const input = h('input.input', {
    type: 'search',
    role: 'combobox',
    placeholder,
    autocomplete: 'off',
    spellcheck: 'false',
    'aria-expanded': 'false',
    'aria-autocomplete': 'list',
    'aria-controls': listId,
    'aria-label': label || placeholder,
  });
  const list = h('ul.combo-list', { id: listId, role: 'listbox', hidden: true });
  const el = h('div.combo', null, input, list);
  let all = [],
    shown = [],
    active = -1,
    exclude = new Set();
  const setItems = (arr) => {
    all = arr || [];
    if (document.activeElement === input) render();
  };
  if (Array.isArray(items)) all = items;
  else
    Promise.resolve(items)
      .then((v) => setItems(v || []))
      .catch(() => {});
  function render() {
    const q = norm(input.value.trim());
    if (!q && !openOnFocus) return close();
    shown = all
      .map((it, i) => ({ it, i, r: rank(it, q) }))
      .filter((x) => x.r != null && !exclude.has(x.it.id ?? x.it))
      .sort((a, b) => a.r - b.r || a.i - b.i)
      .slice(0, limit)
      .map((x) => x.it);
    active = shown.length ? 0 : -1;
    list.replaceChildren(
      ...(shown.length
        ? shown.map((it, i) =>
            h(
              'li.combo-opt',
              {
                role: 'option',
                id: `${listId}-${i}`,
                'aria-selected': String(i === active),
                onPointerdown: (e) => {
                  e.preventDefault();
                  pick(i);
                },
              },
              renderItem(it),
            ),
          )
        : [h('li.combo-none', null, all.length ? 'No matches' : 'Loading…')]),
    );
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    paint();
  }
  function paint() {
    [...list.children].forEach((li, i) => {
      li.setAttribute('aria-selected', String(i === active));
    });
    input.setAttribute('aria-activedescendant', active >= 0 ? `${listId}-${active}` : '');
    list.children[active]?.scrollIntoView?.({ block: 'nearest' });
  }
  function close() {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    active = -1;
  }
  function pick(i) {
    const it = shown[i];
    if (!it) return;
    input.value = '';
    close();
    onPick(it);
  }
  input.addEventListener('input', render);
  input.addEventListener('focus', () => {
    if (openOnFocus || input.value) render();
  });
  input.addEventListener('blur', close);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (list.hidden) return render();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % Math.max(1, shown.length);
      paint();
    } else if (e.key === 'Enter') {
      if (!list.hidden && active >= 0) {
        e.preventDefault();
        pick(active);
      }
    } else if (e.key === 'Escape') close();
  });
  return {
    el,
    input,
    setItems,
    setExclude: (ids) => {
      exclude = new Set(ids);
    },
    getItems: () => all,
  };
}

export function playerRank(p, q) {
  const n = norm(p.name);
  if (n.startsWith(q) || String(p.id) === q) return 0;
  if (n.split(/[\s.'-]+/).some((w) => w.startsWith(q))) return 1;
  if (norm(p.club) === q || norm(posName(p.pos)) === q) return 2;
  return n.includes(q) ? 3 : null;
}
export const playerOption = (p) => [
  h('span.opt-main', null, p.name),
  h(
    'span.opt-sub',
    null,
    [p.club, posName(p.pos), fin(p.price) ? fmt.money(p.price) : null].filter(Boolean).join(' · '),
  ),
];

/**
 * players: [{id, name, club, pos, price}] or a Promise of it. single → onPick(player), box clears; multiple →
 * removable chips, onPick(selectedPlayers[]). Element: .setPlayers(list), .setSelected(ids), .getSelected(), .focus().
 */
export function playerPicker(
  {
    players = [],
    multiple = false,
    onPick,
    selected = [],
    exclude = [],
    placeholder = 'Search players…',
    label,
    limit = 12,
  } = /** @type {{players?: object[]|Promise<object[]>, multiple?: boolean, selected?: (number|string)[], onPick?: (selected) => unknown, exclude?: (number|string)[], placeholder?: string, limit?: number, label?: string}} */ ({}),
) {
  let sel = (selected || []).map(Number);
  const chips = h('div.chips');
  const byId = () => new Map(c.getItems().map((p) => [Number(p.id), p]));
  const c = combo({
    items: players,
    rank: playerRank,
    renderItem: playerOption,
    placeholder,
    label,
    limit,
    onPick: (p) => {
      if (!multiple) return onPick?.(p);
      if (!sel.includes(Number(p.id))) sel.push(Number(p.id));
      sync();
      onPick?.(sel.map((id) => byId().get(id)).filter(Boolean));
    },
  });
  function sync() {
    c.setExclude([...exclude.map(Number), ...(multiple ? sel : [])]);
    if (!multiple) return;
    const m = byId();
    chips.replaceChildren(
      ...sel.map((id) =>
        h(
          'span.chip',
          null,
          m.get(id)?.name ?? `#${id}`,
          h(
            'button.chip-x',
            {
              type: 'button',
              'aria-label': `Remove ${m.get(id)?.name ?? id}`,
              onClick: () => {
                sel = sel.filter((x) => x !== id);
                sync();
                onPick?.(sel.map((x) => byId().get(x)).filter(Boolean));
              },
            },
            icon('close', { size: 12 }),
          ),
        ),
      ),
    );
  }
  const el = h('div.picker', null, c.el, multiple ? chips : null);
  Promise.resolve(players)
    .then(() => sync())
    .catch(() => {});
  el.setPlayers = (list) => {
    c.setItems(list);
    sync();
  };
  el.setSelected = (ids) => {
    sel = (ids || []).map(Number);
    sync();
  };
  el.getSelected = () => sel.slice();
  el.focus = () => c.input.focus();
  sync();
  return el;
}
