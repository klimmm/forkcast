// Frozen road pins, deadline locks, and repair of accepted plans from locked tickets.

import { toMs } from '../../ui.js';
import {
  SQUAD,
  heldAt,
  ids,
  isRoll,
  kindOf,
  makePin,
  nowS,
  num,
  parseSpans,
  pinFrozen,
  squadKey,
  weekAt,
} from './pins.js';

/** When your plan was made, in local time, for "Since …" (F1): "10:23" today, "yesterday 18:05", else "Tue 18:05". */
export function sinceText(epoch, now = Date.now()) {
  const ms = Number(epoch) * (Number(epoch) > 1e12 ? 1 : 1000);
  if (!Number.isFinite(ms)) return 'your last plan';
  const d = new Date(ms);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const day0 = (t) => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((day0(now) - day0(ms)) / 864e5);
  if (days === 0) return hm;
  if (days === 1) return `yesterday ${hm}`;
  return `${new Intl.DateTimeFormat('en-GB', { weekday: 'short' }).format(d)} ${hm}`;
}

/** An older document's ticket's GW-A squad (ticket.plan: xi + bench): [id], empty unless all 15 are there. */
export const ticketSquad = (plan) => {
  const s = [...ids(plan?.xi), ...ids(plan?.bench)];
  return s.length === SQUAD ? s : [];
};

/**
 * The road pin of frozen weeks (now only inkRepair and thawPin make one; normalizeAccepted thaws it on read): each
 * frozen GW g held as its squad `squads[g]` (15 must-haves) and chip `chips[g]` ('none': no chip), `locked` (no ask,
 * Adopt or Switch remakes it) and `frozen` [g]; the call's later windows kept. squads: {gw: [id]}, or one
 * squad: GW A's. Frozen weeks are always GW A..g.
 */
export function lockPin(rp, squads, A, key = 'base', chips = null) {
  const by = Array.isArray(squads) ? { [A]: squads } : squads || {};
  const gws = Object.keys(by)
    .map(Number)
    .filter((g) => by[g]?.length)
    .sort((a, b) => a - b);
  const last = gws.length ? gws.at(-1) : A;
  // the frozen GWs are the squads held there; the call's other windows count from the week after (none may overlap a hold)
  const after = (spans) =>
    parseSpans(spans || [])
      .filter(([, , b]) => b > last)
      .map(([p, a, b]) => [p, Math.max(a, last + 1), b]);
  const ch = Object.fromEntries(gws.filter((g) => chips && g in chips).map((g) => [String(g), chips[g] ?? 'none']));
  const pin = makePin({
    ...(rp || {}),
    id: 'road',
    kind: 'road',
    key: rp?.key ?? key,
    label: rp?.label || 'Frozen',
    gw: A,
    must: [...after(rp?.must), ...gws.flatMap((g) => by[g].map((p) => [Number(p), g, g]))],
    excl: after(rp?.excl),
    locked: true,
    yielded: false,
    frozen: gws,
    chips: Object.keys(ch).length ? ch : undefined,
  });
  if (!Object.keys(ch).length) delete pin.chips;
  return pin;
}

/** A frozen road pin's holds: {squads: {gw: [id]}, chips: {gw: chip | 'none'}} (pinFrozen's weeks). */
export function frozenHolds(rp, A) {
  const gws = pinFrozen(rp, A);
  return {
    squads: Object.fromEntries(gws.map((g) => [g, heldAt(rp.must, g)])),
    chips: Object.fromEntries(gws.filter((g) => rp.chips?.[g] != null).map((g) => [g, rp.chips[g]])),
  };
}

/** The frozen road pin `rp` (its GW A `from`) holding only its weeks `keep`, each with squad and chip, as a pin of the
 *  plan whose GW A is `A` (thawPin). */
function frozenPart(rp, keep, from, A = from) {
  const { squads, chips } = frozenHolds(rp, from);
  return lockPin(
    { ...rp, must: [], excl: [], chips: undefined },
    Object.fromEntries(keep.map((x) => [x, squads[x]])),
    A,
    rp.key,
    Object.fromEntries(keep.filter((x) => x in chips).map((x) => [x, chips[x]])),
  );
}

/** A frozen road pin with GW g on unfrozen: the holds of g on go; with none left, the pin is the call's again
 *  (unlocked, its GW-A squad its hold) or null when it held nothing else. */
export function thawPin(rp, g, A) {
  if (!rp?.locked) return rp ?? null;
  const keep = pinFrozen(rp, A).filter((x) => x < g);
  if (keep.length) return frozenPart(rp, keep, A);
  const { squads } = frozenHolds(rp, A);
  const { frozen: _frozen, chips: _c, ...rest } = rp;
  return makePin({ ...rest, must: (squads[A] || []).map((p) => [p, A, A]), excl: [], locked: false });
}

/**
 * The first frozen GW `pin` would change (the frozen road pin `rp`'s weeks), else null: someone brought in that a
 * frozen week's squad hasn't or kept out it has; a Roll, hits rule or chip of a frozen GW; a Roll of a frozen GW whose
 * squad differs from the one before.
 */
export function frozenClash(rp, pin, A) {
  const gws = pinFrozen(rp, A);
  if (!gws.length || !pin) return null;
  for (const g of gws) {
    const squad = new Set(heldAt(rp.must, g));
    if (heldAt(pin.must, g).some((id) => !squad.has(id)) || heldAt(pin.excl, g).some((id) => squad.has(id))) return g;
    const own = num(pin.gw) === g && (isRoll(pin) || ['hits', 'chip'].includes(kindOf(pin)));
    if (
      own ||
      Object.keys(pin.hits || {})
        .map(Number)
        .includes(g) ||
      (pin.chips && g in pin.chips && pin.chips[g] !== (rp.chips?.[g] ?? 'none'))
    )
      return g;
  }
  return null;
}

/** GW A's deadline has passed (the bundle's meta.deadline_epoch): FPL has GW A, Forkcast edits it no more (ahead.isLive,
 *  inkClash). */
export const deadlinePassed = (meta, now = Date.now()) => {
  const ms = toMs(meta?.deadline_epoch);
  return Number.isFinite(ms) && now >= ms;
};

/** The GWs frozen in a document (accepted.frozen within A..end; an older document's lock, accepted.locked_at or a ticket
 *  all ticked: GW A), ascending. */
export function frozenWeeks(acc, A, end = A, ticket = null) {
  const f = Array.isArray(acc?.frozen)
    ? acc.frozen
        .map(Number)
        .filter((g) => g >= A && g <= end)
        .sort((a, b) => a - b)
    : [];
  if (f.length) return f;
  return acc?.locked_at || ticket?.locked ? [A] : [];
}

/** When each of the `frozen` GWs froze, {gw: {at (epoch s), version (roads)}}: accepted.frozen_at, else an older
 *  document's locked_at (version unknown); none for a week with neither. */
export function frozenOnOf(acc, frozen = []) {
  const at = (g) => acc?.frozen_at?.[g] ?? (acc?.locked_at ? { at: acc.locked_at, version: null } : null);
  return Object.fromEntries(frozen.map((g) => [g, at(g)]).filter(([, x]) => x));
}
/** GW g's freeze in words (frozenOn: Plan.frozenOn): {at: "Tue 21:40" (sinceText) | null, newer: the plan's roads are
 *  not the ones it froze on}: COPY.frozenEdit's time. */
export function frozenSince(frozenOn, g, version = null) {
  const f = frozenOn?.[g];
  return { at: f?.at ? sinceText(f.at) : null, newer: !!f?.version && !!version && f.version !== version };
}

/**
 * Ink = what the ticket says: a document with a locked ticket (every step ticked: those transfers are in FPL) but
 * another GW-A squad in its plan, road pin or transfer call → its accepted repaired: the road pin holds the ticket's
 * squad (locked), the call is the model's plan when its GW A is that squad, the plan that road (else null: it re-plans);
 * null when consistent. model: memory's model plan. The read thaws the lock it writes.
 */
export function inkRepair(
  doc,
  {
    A,
    model,
    nameOf = (id) => `#${id}`,
  } = /** @type {{A?: number, model?: {weeks?: {gw: number, xi?: number[], bench?: number[]}[]}, nameOf?: (id: number) => string}} */ ({}),
) {
  const acc = doc?.accepted,
    t = doc?.ticket;
  const squad = ticketSquad(t?.plan);
  if (!acc || !t?.locked || !squad.length || Number(t.plan.gw ?? A) !== A) return null;
  const key = [...squad].sort((a, b) => a - b).join(',');
  const items = Array.isArray(acc.pins?.items) ? acc.pins.items : [];
  const rp = items.find((p) => p.id === 'road');
  const pinOk =
    rp?.locked &&
    heldAt(rp.must, A)
      .sort((a, b) => a - b)
      .join(',') === key;
  const planOk = !acc.plan?.weeks || squadKey(weekAt(acc.plan, A)) === key;
  if (pinOk && planOk && acc.locked_at) return null;
  const match = model?.weeks && squadKey(weekAt(model, A)) === key ? ['base', model] : null;
  const call = (acc.roads_taken || []).find((x) => x.call === 'transfer');
  const keyOf = match?.[0] ?? call?.road ?? 'yours';
  const pin = lockPin(
    rp &&
      heldAt(rp.must, A)
        .sort((a, b) => a - b)
        .join(',') === key
      ? rp
      : null,
    squad,
    A,
    keyOf,
  );
  const others = items.filter((p) => p.id !== 'road');
  const out = {
    ...acc,
    locked_at: acc.locked_at ?? nowS(),
    locked_by: acc.locked_by ?? 'ticket',
    pins: { ...(acc.pins || {}), items: [pin, ...others] },
  };
  if (match && call?.road !== match[0]) {
    const ins = ids(weekAt(match[1], A).in);
    const label = ins.length ? `${ins.map(nameOf).join(' + ')} in` : 'Roll';
    // a call the repair names is as old as the plan (editedAt: a repair on load is no use of the team)
    out.roads_taken = [
      ...(acc.roads_taken || []).filter((x) => x.call !== 'transfer'),
      { ...(call || { call: 'transfer', at: num(acc.at) ?? nowS() }), road: match[0], label, not: [] },
    ];
    out.verdicts = (acc.verdicts || []).filter((v) => v.call !== 'transfer');
  }
  if (!planOk || !pinOk) out.plan = null;
  return out;
}
