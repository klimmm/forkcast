import { findTeam, teamFinderWeeks } from '../api.js';

const finders = new WeakMap();

/**
 * @param {HTMLElement} container
 * @param {(entry: number) => void} [openTeam]
 */
export function mountTeamFinder(container, openTeam) {
  container.innerHTML = `
    <form data-team-finder>
      <details>
        <summary>Find a team from a screenshot</summary>
        <label>Paste a screenshot with ⌘V or choose an image
          <input type="file" accept="image/*">
        </label>
        <label>Gameweek <select><option value="">Automatic</option></select></label>
        <small data-team-finder-weeks role="status"></small>
        <label>Player names <textarea rows="7" placeholder="One player per line"></textarea></label>
        <button type="submit">Find matches</button>
      </details>
      <p role="status"></p>
      <ol aria-label="Matching FPL entries" style="list-style: none; padding-inline-start: 0"></ol>
    </form>`;
  const form = container.querySelector('form');
  const input = container.querySelector('input');
  const week = container.querySelector('select');
  const weekStatus = container.querySelector('[data-team-finder-weeks]');
  const names = container.querySelector('textarea');
  const button = container.querySelector('button');
  const status = container.querySelector('[role=status]');
  const results = container.querySelector('ol');
  if (!form || !input || !week || !weekStatus || !names || !button || !status || !results) return;

  /** @param {number[]} weeks */
  function showWeeks(weeks) {
    const selected = week.value;
    week.replaceChildren(new Option('Automatic', ''), ...weeks.map((gw) => new Option(`Gameweek ${gw}`, String(gw))));
    if (weeks.includes(Number(selected))) week.value = selected;
    weekStatus.textContent = '';
  }

  weekStatus.textContent = 'Loading cached gameweeks…';
  void teamFinderWeeks()
    .then(({ weeks }) => showWeeks(weeks))
    .catch(() => {
      if (week.options.length === 1) weekStatus.textContent = 'Could not load cached gameweeks.';
    });

  /** @param {File | undefined} [file] */
  async function search(file) {
    if (button.disabled) return;
    button.disabled = true;
    results.replaceChildren();
    status.textContent = file ? 'Reading the screenshot…' : 'Searching published squads…';
    try {
      const match = await findTeam({
        ...(week.value ? { week: Number(week.value) } : {}),
        ...(file ? { image: await encode(file) } : { names: names.value }),
      });
      showWeeks(match.weeks);
      names.value = match.names.join('\n');
      const count = match.names.length;
      const matched = match.matches[0]?.matched ?? 0;
      const filters = form.querySelector('details');
      if (filters && (count !== 15 || !match.total)) filters.open = true;
      status.textContent =
        count < 8 || count > 15
          ? `Recognized ${count} players. Edit the list to include 8–15 player names and search again.`
          : match.total
            ? (matched === count
                ? `GW${match.week}: ${match.total} ${match.total === 1 ? 'entry matches' : 'entries match'} all ${count} recognized players.`
                : `No exact GW${match.week} match. Closest squads have ${matched} of ${count} recognized players.`) +
              (match.total > match.matches.length ? ` Showing the first ${match.matches.length}.` : '')
            : `No GW${match.week} squad contains all ${count} recognized players. Check the names and gameweek.`;
      if (match.screenshot_week && match.screenshot_week !== match.week) {
        status.textContent = `Screenshot shows GW${match.screenshot_week}. ${status.textContent}`;
      }
      for (const row of match.matches) {
        const li = document.createElement('li');
        const line = document.createElement('div');
        line.style.cssText =
          'display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.125rem 0.25rem; font-size: 0.75rem; letter-spacing: -0.015em;';
        li.append(line);
        const link = document.createElement('a');
        link.href = `https://fantasy.premierleague.com/entry/${row.id}/event/${match.week}`;
        const label = row.name ?? `Entry ${row.id}`;
        if (openTeam) {
          const open = document.createElement('button');
          open.type = 'button';
          open.textContent = label;
          open.setAttribute('aria-label', `Open ${label} in Forkcast`);
          open.style.cssText =
            'font: inherit; color: inherit; background: none; border: 0; padding: 0; text-decoration: underline; cursor: pointer;';
          open.addEventListener('click', () => openTeam(row.id));
          line.append(open);
          link.textContent = row.name ? `FPL ${row.id}` : 'FPL';
          link.setAttribute('aria-label', `View entry ${row.id} on FPL`);
          link.target = '_blank';
          link.rel = 'noopener';
        } else {
          link.textContent = row.name ? `${label} (${row.id})` : label;
        }
        if (row.manager) appendText(line, row.manager);
        line.append(link);
        if (row.missing?.length) appendText(line, `− ${row.missing.join(', ')}`, 'Missing');
        if (row.extra?.length) appendText(line, `+ ${row.extra.join(', ')}`, 'Extra');
        results.append(li);
      }
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : String(error);
    } finally {
      button.disabled = false;
      input.value = '';
    }
  }

  input.addEventListener('change', () => void search(input.files?.[0]));
  finders.set(form, search);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void search();
  });
}

/** @param {HTMLElement} line @param {string} text @param {string} [meaning] */
function appendText(line, text, meaning) {
  const item = document.createElement('span');
  item.textContent = text;
  if (meaning) {
    item.title = meaning;
    item.setAttribute('aria-label', `${meaning}: ${text.slice(2)}`);
  }
  line.append(item);
}

document.addEventListener('paste', (event) => {
  const search = finders.get(document.querySelector('[data-team-finder]'));
  const file = [...(event.clipboardData?.files ?? [])].find((item) => item.type.startsWith('image/'));
  if (!file || !search) return;
  event.preventDefault();
  void search(file);
});

const standalone = document.querySelector('#team-finder');
if (standalone instanceof HTMLElement) mountTeamFinder(standalone);

/** @param {File} file */
async function encode(file) {
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 2200 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.93).split(',')[1];
  } finally {
    image.close();
  }
}
