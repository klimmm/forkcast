import { fmt, h, posCode, statusInfo } from '../../ui.js';
import { COPY, newsReason, priceProgress } from '../calls.js';

/** WhoScored's predicted lineup for the next deadline's GW (data_io/data.py ws_preview), as the card words it. */
const PREVIEW = {
  S: 'Predicted to start',
  B: 'Predicted bench',
  O: 'Predicted out',
  D: 'Predicted doubtful',
  DS: 'Predicted doubtful',
};

/** His current price, FPL's chip beside it (calls.priceProgress; none without a projection), a £↓ after that where a
 *  drop takes the sale of `entry`, his row in your team, down as well. */
function priceFact(row, entry) {
  if (!Number.isFinite(row.price)) return null;
  const c = priceProgress(row, entry);
  return [
    fmt.money(row.price),
    c ? h(`span.ps-pg.t${c.tone}`, { role: 'img', 'aria-label': COPY.progressSaid(c.text) }, c.text) : null,
    c?.sale ? h('span.ps-sl', { role: 'img', 'aria-label': COPY.saleSaid(c.sale) }, COPY.saleDrops) : null,
  ];
}

/** The header's facts, "ARS · MID · £9.6m +26.4% · 38.2% owned": each only when the data has it (ownership from the
 *  card, once it lands). */
export function headerSub(row, pos, card, entry) {
  const sel = card?.now?.sel_pct ?? row.sel_pct;
  // each fact unbroken (m-ahead.css .ps-sub): a line wraps between facts, never inside "22.6% owned"; no form (owner,
  // 2026-10-16)
  return [row.club, posCode(pos), priceFact(row, entry), Number.isFinite(sel) ? `${fmt.pct(sel)} owned` : null]
    .filter(Boolean)
    .map((x) => h('span', null, x));
}

/** His status, up to two lines: FPL's availability ("75% · ankle injury"; amber, red at 25% or less or out) and, with
 *  `lineup`, WhoScored's predicted lineup ("Predicted bench GW6 · WhoScored"); "Available" when neither says anything
 *  (`available` false: null then, and for a predicted start alone; `name`: each line says whose). The player sheet asks
 *  for FPL's flag alone (owner, 2026-10-13). */
/** A player's FPL flag: {tone: 'red' (out, or 25% or less) | 'amber', short: "75%" (FPL's word where it gives no
 *  chance: "Injured"), reason: "thigh injury" | ''} | null (all clear). */
export function statusOf(row) {
  const st = statusInfo(row.status, row.chance);
  if (st.tone === 'ok' && st.chance !== 0) return null;
  const c = st.chance ?? (st.tone === 'bad' ? 0 : null);
  return {
    tone: st.tone === 'bad' || (c != null && c <= 25) ? 'red' : 'amber',
    short: c != null ? `${c}%` : st.label.split(' · ')[0],
    reason: newsReason(row),
  };
}

export function statusLines(row, P, { available = true, name = null, lineup = true } = {}) {
  const lines = [];
  const fl = statusOf(row);
  if (fl)
    lines.push(
      h(
        'p.ps-st',
        { class: fl.tone },
        h('i.dot', { 'aria-hidden': 'true' }),
        [name, fl.short, fl.reason || null].filter(Boolean).join(' · '),
      ),
    );
  const pre = lineup ? PREVIEW[row.ws_preview] : null;
  if (pre)
    lines.push(
      h(
        'p.ps-st.ws',
        { class: row.ws_preview === 'S' ? 'ok' : 'grey' },
        h('i.dot', { 'aria-hidden': 'true' }),
        [name, `${pre} GW${P.A}`, 'WhoScored'].filter(Boolean).join(' · '),
      ),
    );
  // Why sheet's buy: only a status not all clear (FPL flag, or a lineup he doesn't start in)
  if (!available && lines.every((p) => p.classList.contains('ok'))) return null;
  if (!lines.length) lines.push(h('p.ps-st.ok', null, h('i.dot', { 'aria-hidden': 'true' }), 'Available'));
  return h('div.ps-status', null, lines);
}
