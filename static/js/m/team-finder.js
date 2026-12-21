import { findTeam, teamFinderWeeks } from '../api.js';

const finders = new WeakMap();
const TRANSFER_LINK = 'fc:finder-transfer';

export function takeFinderTransfer() {
  const saved = sessionStorage.getItem(TRANSFER_LINK);
  if (!saved) return null;
  sessionStorage.removeItem(TRANSFER_LINK);
  return JSON.parse(saved);
}

/** @param {string | null} value */
export function readDraftTransfer(value) {
  if (!value) return undefined;
  try {
    const { gw, source, target, remainingFt, bank } = JSON.parse(value);
    if (!Number.isInteger(gw) || gw < 1 || gw > 38 || !validSquadIds(target)) return undefined;
    if (validSquadIds(source)) return { gw, source, target };
    if (Number.isInteger(remainingFt) && remainingFt >= 0 && Number.isFinite(bank) && bank >= 0)
      return { gw, target, remainingFt, bank };
  } catch {
    return undefined;
  }
}

function validSquadIds(ids) {
  return (
    Array.isArray(ids) &&
    ids.length === 15 &&
    new Set(ids).size === 15 &&
    ids.every((id) => Number.isSafeInteger(id) && id > 0)
  );
}

/**
 * @param {HTMLElement} container
 * @param {(entry: number, transfer?: {gw: number, source: number[], target: number[]}) => void} [openTeam]
 */
export function mountTeamFinder(container, openTeam) {
  container.innerHTML = `
    <form data-team-finder>
      <details>
        <summary>Find a team from a screenshot</summary>
        <label>Drop, paste, or choose a screenshot
          <input type="file" accept="image/*">
        </label>
        <div class="team-finder-filters">
          <label>Free transfers remaining <input name="remaining_ft" type="number" min="0" step="1" placeholder="Optional"></label>
          <label>ITB remaining (£m) <input name="remaining_itb" type="number" min="0" step="0.1" placeholder="Optional"></label>
          <label>Gameweek <select><option value="">Automatic</option></select></label>
        </div>
        <small data-team-finder-weeks role="status"></small>
        <label>Player names <textarea rows="7" placeholder="One per line or separated by dashes"></textarea></label>
        <button type="submit">Find matches</button>
      </details>
      <p data-team-finder-status role="status"></p>
      <div data-team-finder-other hidden><label><input type="checkbox"> Show other candidates</label></div>
      <ol aria-label="Matching FPL entries" style="list-style: none; padding-inline-start: 0"></ol>
    </form>
    <dialog aria-label="Squad after transfers">
      <h2></h2>
      <p></p>
      <dl></dl>
      <form method="dialog"><button>Close preview</button></form>
    </dialog>`;
  const form = container.querySelector('form');
  const input = container.querySelector('input');
  const remaining = container.querySelector('input[name="remaining_ft"]');
  const bank = container.querySelector('input[name="remaining_itb"]');
  const week = container.querySelector('select');
  const weekStatus = container.querySelector('[data-team-finder-weeks]');
  const names = container.querySelector('textarea');
  const button = container.querySelector('button');
  const status = container.querySelector('[data-team-finder-status]');
  const results = container.querySelector('ol');
  const other = container.querySelector('[data-team-finder-other]');
  const showOther = other?.querySelector('input');
  const preview = container.querySelector('dialog');
  if (
    !form ||
    !input ||
    !(remaining instanceof HTMLInputElement) ||
    !(bank instanceof HTMLInputElement) ||
    !week ||
    !weekStatus ||
    !names ||
    !button ||
    !status ||
    !results ||
    !other ||
    !showOther ||
    !preview
  )
    return;

  showOther.addEventListener('change', () => {
    for (const row of results.querySelectorAll('li[data-other]')) row.toggleAttribute('hidden', !showOther.checked);
  });

  /** @param {number[]} weeks @param {number} [automaticWeek] */
  function showWeeks(weeks, automaticWeek = weeks.at(-1)) {
    const selected = week.value;
    const label = automaticWeek == null ? 'Automatic' : `${automaticWeek} (auto)`;
    week.replaceChildren(new Option(label, ''), ...weeks.map((gw) => new Option(String(gw), String(gw))));
    if (weeks.includes(Number(selected))) week.value = selected;
    weekStatus.textContent = '';
  }

  weekStatus.textContent = 'Loading cached gameweeks…';
  void teamFinderWeeks()
    .then(({ weeks }) => {
      if (week.options.length === 1) showWeeks(weeks);
    })
    .catch(() => {
      if (week.options.length === 1) weekStatus.textContent = 'Could not load cached gameweeks.';
    });

  /** @param {File | undefined} [file] */
  async function search(file) {
    if (button.disabled || !form.reportValidity()) return;
    const selectedWeek = week.value;
    const enteredNames = names.value;
    const remainingFt = remaining instanceof HTMLInputElement ? remaining.valueAsNumber : Number.NaN;
    const remainingItb = bank instanceof HTMLInputElement ? bank.valueAsNumber : Number.NaN;
    button.disabled = true;
    results.replaceChildren();
    showOther.checked = false;
    other.setAttribute('hidden', '');
    status.textContent = file ? 'Reading the screenshot…' : 'Searching published squads…';
    try {
      const match = await findTeam({
        ...(selectedWeek ? { week: Number(selectedWeek) } : {}),
        ...(Number.isNaN(remainingFt) ? {} : { remaining_ft: remainingFt }),
        ...(Number.isNaN(remainingItb) ? {} : { remaining_itb: remainingItb }),
        ...(file ? { image: await encode(file) } : { names: enteredNames }),
      });
      showWeeks(match.weeks, selectedWeek ? undefined : match.week);
      const count = match.names.length;
      const matched = match.matches[0]?.matched ?? 0;
      if (names.value === enteredNames && (file || (match.total > 0 && matched === count))) {
        names.value = match.names.join('\n');
      }
      const filters = form.querySelector('details');
      if (
        filters &&
        (count !== 15 || !match.total || (matched < count && match.remaining_ft == null && match.remaining_itb == null))
      )
        filters.open = true;
      status.textContent =
        count < 8 || count > 15
          ? `Recognized ${count} players. Edit the list to include 8–15 player names and search again.`
          : match.total
            ? (matched === count
                ? `GW${match.week}: ${match.total} ${match.total === 1 ? 'entry matches' : 'entries match'} all ${count} recognized players.`
                : `No exact GW${match.week} match. Closest squads have ${matched} of ${count} recognized players.`) +
              (match.total > match.matches.length ? ` Showing the first ${match.matches.length}.` : '')
            : `No GW${match.week} squad contains all ${count} recognized players. Check the names and gameweek.`;
      const constraints = [];
      if (match.remaining_ft != null)
        constraints.push(`${match.remaining_ft} free ${match.remaining_ft === 1 ? 'transfer' : 'transfers'} remaining`);
      if (match.remaining_itb != null) constraints.push(`£${match.remaining_itb.toFixed(1)}m ITB`);
      if (constraints.length) {
        const funds = constraints.join(' and ');
        status.textContent = match.total
          ? `${match.total} ${match.total === 1 ? 'team fits' : 'teams fit'} with ${funds}. Published GW${match.week} overlap: ${matched} of ${count}.`
          : `No affordable GW${match.week} candidates fit with ${funds}.`;
      } else if (matched < count && match.total && count === 15) {
        status.append(' Enter remaining free transfers or ITB to check teams with fewer matching players.');
      }
      if (match.restored_free_hit) {
        status.textContent = `GW${match.screenshot_week}: matched all ${count} players in the squad restored after the Free Hit.`;
      } else if (match.screenshot_week && match.screenshot_week !== match.week) {
        status.textContent = `Screenshot shows GW${match.screenshot_week}. ${status.textContent}`;
      }
      const hasChecks = match.matches.some((row) => row.transfers);
      if (hasChecks) {
        const feasible = match.matches.filter(canOpenWithTransfers).length;
        status.append(
          ` ${feasible} of ${match.matches.length} checked can make the moves within budget and free transfers.`,
        );
        status.append(
          ` GW${match.week + 1} transfer estimates use cached prices and the bank and free transfers carried forward from GW${match.week}.`,
        );
        other.toggleAttribute('hidden', feasible === match.matches.length);
      } else if (count === 15 && match.total && matched < count && match.week < 38) {
        status.append(' Transfer estimates require a complete squad with unambiguous players and available prices.');
      }
      for (const row of match.matches) {
        const li = document.createElement('li');
        const canPreview = canOpenWithTransfers(row);
        if (hasChecks && !canPreview) {
          li.dataset.other = '';
          li.hidden = true;
        }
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
        const details = [
          row.overall_rank == null ? 'Rank unavailable' : `Overall rank #${row.overall_rank.toLocaleString()}`,
          row.bank == null ? 'ITB unavailable' : `£${row.bank.toFixed(1)}m ITB`,
          row.ft_next == null ? 'FT unavailable' : `${row.ft_next} FT for GW${match.week + 1}`,
        ];
        appendText(line, details.join(' · '));
        if (row.transfers) {
          const { moves, bank_after: balance, extra_ft_needed: extra } = row.transfers;
          const budget =
            balance == null
              ? 'affordability unavailable'
              : balance < 0
                ? `£${(-balance).toFixed(1)}m short`
                : `affordable · £${balance.toFixed(1)}m left`;
          const free =
            extra == null ? 'FT coverage unavailable' : extra ? `${extra} beyond available FTs` : 'covered by FTs';
          appendText(line, `${moves} ${moves === 1 ? 'move' : 'moves'} · ${budget} · ${free}`);
          appendText(line, `Buy ${row.missing.join(', ')}`);
          appendText(line, `Sell ${row.extra.join(', ')}`);
          if (canPreview) {
            const openPreview = document.createElement('button');
            openPreview.type = 'button';
            const source = row.transfers.source_ids;
            if (source) {
              openPreview.textContent = 'Open with transfers';
              openPreview.setAttribute('aria-label', `Open ${label} with transfers`);
              openPreview.addEventListener('click', () => {
                const transfer = { gw: match.week + 1, source, target: match.target_squad.map((player) => player.id) };
                if (openTeam) openTeam(row.id, transfer);
                else {
                  sessionStorage.setItem(TRANSFER_LINK, JSON.stringify({ entry: row.id, transfer }));
                  location.assign('/m/');
                }
              });
            } else {
              openPreview.textContent = 'Preview transfers';
              openPreview.addEventListener('click', () => showPreview(preview, label, match, row));
            }
            li.append(openPreview);
          }
        } else {
          if (row.missing?.length) appendText(line, `− ${row.missing.join(', ')}`, 'Missing');
          if (row.extra?.length) appendText(line, `+ ${row.extra.join(', ')}`, 'Extra');
        }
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

function canOpenWithTransfers({ transfers }) {
  return transfers?.bank_after != null && transfers.bank_after >= 0 && transfers.extra_ft_needed === 0;
}

function showPreview(dialog, label, match, row) {
  const { moves, bank_after: balance } = row.transfers;
  dialog.querySelector('h2').textContent = `${label} · GW${match.week + 1} squad`;
  dialog.querySelector('p').textContent =
    `Preview after ${moves} ${moves === 1 ? 'transfer' : 'transfers'} · £${balance.toFixed(1)}m left · ${row.ft_next - moves} FT left`;
  const squad = dialog.querySelector('dl');
  squad.replaceChildren();
  for (const [index, name] of ['Goalkeepers', 'Defenders', 'Midfielders', 'Forwards'].entries()) {
    const heading = document.createElement('dt');
    heading.textContent = name;
    const players = document.createElement('dd');
    players.textContent = match.target_squad
      .filter((player) => player.position === index + 1)
      .map((player) => (row.missing.includes(player.name) ? `${player.name} (in)` : player.name))
      .join(', ');
    squad.append(heading, players);
  }
  dialog.showModal();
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

/** @param {DataTransfer | null} data */
function screenshotFile(data) {
  if (!data) return;
  const file = [...data.files].find((item) => item.type.startsWith('image/'));
  if (file) return file;
  for (const type of ['text/uri-list', 'text/plain']) {
    for (const line of data.getData(type).split(/\r?\n/)) {
      const match = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/i.exec(line.trim());
      if (!match) continue;
      try {
        return new File([Uint8Array.from(atob(match[2]), (char) => char.charCodeAt(0))], 'screenshot', {
          type: match[1],
        });
      } catch {
        // A malformed data URL is not a screenshot.
      }
    }
  }
}

const activeSearch = () => finders.get(document.querySelector('[data-team-finder]'));

/** @param {Event} event @param {DataTransfer | null} data */
function searchScreenshot(event, data) {
  const search = activeSearch();
  if (!search) return;
  const file = screenshotFile(data);
  if (!file) return;
  event.preventDefault();
  void search(file);
}

document.addEventListener('paste', (event) => searchScreenshot(event, event.clipboardData));
document.addEventListener('dragover', (event) => {
  if (
    activeSearch() &&
    event.dataTransfer?.types.some((type) => ['Files', 'text/uri-list', 'text/plain'].includes(type))
  ) {
    event.preventDefault();
  }
});
document.addEventListener('drop', (event) => searchScreenshot(event, event.dataTransfer));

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
