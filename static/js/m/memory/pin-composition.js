// Compose pin windows into solver constraints and detect conflicts between rules.

import * as E from '../../plan/engine.js';
import {
  SQUAD,
  capsOf,
  cashOf,
  exactAt,
  ids,
  isExact,
  isRoll,
  kindOf,
  num,
  parseSpans,
  range,
  refusalKey,
  refusedMoves,
  rollKeeps,
  spanString,
} from './pin-windows.js';

/** The last GW up to g in which an exact sale of yours in `list` sells player `id`, or -Infinity: where a buy of him
 *  may start. */
const lastSale = (list, id, g) =>
  Math.max(
    -Infinity,
    ...list
      .filter(
        (p) =>
          p &&
          isExact(p) &&
          num(p.gw) <= g &&
          Number(kindOf(p) === 'slide' ? p.out : kindOf(p) === 'sell' ? p.player : NaN) === id,
      )
      .map((p) => num(p.gw)),
  );

/**
 * Pins (oldest first) → windows over GW from..to: {must_have, exclude (canonical strings), must, excl ([[id, a, b]]),
 * hits {gw: cap} (newest pin's; none in a rolled GW; a GW without one takes the solver's default cap), rolls [gw],
 * caps {gw: n} (at most n transfers: the hold's, a Roll keeping exact moves), chips {gw: chip} (newest; a Wildcard or
 * Free Hit GW takes no hits cap or Roll), debts [gw] (bank may go below 0: the hold's), cash (newest), cells Map(id →
 * Map(gw → {want, pin})), overridden [{pin, by, id, gw, was}] (cells a newer pin took)}.
 */
export function composePins(list = [], { from = 1, to = E.LAST_ROUND } = {}) {
  const cells = new Map();
  const overridden = [];
  const chips = {};
  for (const pin of list) {
    for (const [g, c] of Object.entries(pin?.chips || {})) {
      if (Number(g) < from || Number(g) > to) continue;
      if (E.CHIPS.includes(c)) chips[g] = c;
      else delete chips[g];
    }
  }
  // A Free Hit week's fifteen is that week's alone (FPL gives the squad before it back the week after), so what you own
  // is decided around it, never in it (owner, 2026-10-12). There a must-have binds only from a pin made for that week,
  // never one carried in or running past it; only a veto, a Never or a window of that week alone keeps anyone out.
  const fh = (g) => chips[g] === 'fh';
  const fhIn = (pin, g, a, b) => g === a && (b === g || kindOf(pin) === 'wish');
  const fhOut = (pin, g, a, b) => (a === g && b === g) || ['veto', 'never'].includes(kindOf(pin));
  // a pin holding a whole squad in a GW (taken road at GW A, a held week): 15 must-haves. A newer ask bringing someone
  // else in releases it there. gw → {pin, ids}
  const holds = new Map();
  const release = (g) => {
    const hd = holds.get(g);
    for (const id of hd.ids)
      if (cells.get(id)?.get(g)?.pin === hd.pin && cells.get(id).get(g).want === 'in') cells.get(id).delete(g);
    holds.delete(g);
  };
  const hits = {};
  const rolls = new Set();
  const caps = {}; // gw → at most n transfers (the hold's: exact moves after a planner week, holdOf)
  const refused = []; // [g, out, in]: the transfers you refused (pinNotFor)
  const debts = new Set(); // bank may go below 0 (the hold's, holdOf)
  const implied = []; // [id, gw, pin]: what an exact sale implies before its week (the seller kept, the buy not yet)
  for (const pin of list) {
    if (!pin || pin.awaitingBuyer) continue;
    const put = (id, g, want) => {
      if (!cells.has(id)) cells.set(id, new Map());
      const cur = cells.get(id).get(g);
      if (cur && cur.want !== want && cur.pin !== pin.id)
        overridden.push({ pin: cur.pin, by: pin.id, id, gw: g, was: cur.want });
      cells.get(id).set(g, { want, pin: pin.id });
    };
    const kind = kindOf(pin);
    const hold = kind === 'hold';
    const gw = Number(pin.gw);
    // Moves made in a Free Hit change only its temporary squad, including
    // older saved move pins with spans extending past the chip.
    const temporary = fh(gw) && ['sell', 'slide', 'wish'].includes(kind);
    const spans = (raw) =>
      temporary
        ? parseSpans(raw)
            .filter(([, a, b]) => a <= gw && gw <= b)
            .map(([id]) => [id, gw, gw])
        : parseSpans(raw);
    const ins = new Map(); // gw → this pin's must-haves that week
    for (const [id, a, b] of spans(pin.must || [])) {
      for (const g of range(Math.max(a, from), Math.min(b, to)))
        if (!fh(g) || (!hold && fhIn(pin, g, a, b))) (ins.get(g) || ins.set(g, new Set()).get(g)).add(id);
    }
    for (const [g, ids] of ins)
      if (holds.has(g) && holds.get(g).pin !== pin.id && [...ids].some((id) => !holds.get(g).ids.has(id))) release(g);
    for (const [g, ids] of ins) for (const id of ids) put(id, g, 'in');
    for (const [id, a, b] of spans(pin.excl || []))
      for (const g of range(Math.max(a, from), Math.min(b, to)))
        if (!fh(g) || (!hold && fhOut(pin, g, a, b))) put(id, g, 'out');
    // your exact sale from GW g (a pick, isExact) is made in g, never sooner: the player sold stays yours in g − 1 and
    // the one bought is not before g (holdOf); "not before g" runs from his last exact sale of yours before g. A Free
    // Hit in g − 1: still yours in the last week before it, and the buy free to be in the Free Hit's fifteen
    const g1 = !temporary && kind === 'sell' && isExact(pin) ? gw - 1 : -1;
    if (g1 >= from && g1 <= to) {
      let own = g1;
      while (own >= from && fh(own)) own--;
      if (own >= from) {
        put(Number(pin.player), own, 'in');
        implied.push([Number(pin.player), own, pin.id]);
      }
      for (const g of range(Math.max(from, lastSale(list, Number(pin.in), g1)), g1))
        if (!fh(g)) {
          put(Number(pin.in), g, 'out');
          implied.push([Number(pin.in), g, pin.id]);
        }
    }
    for (const [g, ids] of ins) if (ids.size >= SQUAD) holds.set(g, { pin: pin.id, ids });
    for (const [g, n] of capsOf(pin, from, to)) hits[g] = n;
    if (isRoll(pin)) {
      // a Roll keeping your exact moves caps its GW at those still yours, as the hold does (holdOf); none left: "no
      // transfers"
      const g = num(pin.gw) ?? 0,
        keep = Math.min(rollKeeps(pin), exactAt(list, g).length);
      if (g >= from && g <= to) {
        if (keep) caps[g] = keep;
        else rolls.add(g);
      }
    }
    if (kindOf(pin) === 'notfor') refused.push(pin);
    if (kindOf(pin) === 'wish' && pin.purchaseRefusals) refused.push(...pin.purchaseRefusals);
    for (const g of pin.rolls || []) if (Number(g) >= from && Number(g) <= to) rolls.add(Number(g)); // the hold's (holdOf)
    for (const g of pin.debts || []) if (Number(g) >= from && Number(g) <= to) debts.add(Number(g)); // the hold's (holdOf)
    if (!isRoll(pin))
      for (const [g, n] of Object.entries(pin.caps || {}))
        if (Number(g) >= from && Number(g) <= to) caps[Number(g)] = Number(n);
  }
  // a Wildcard or Free Hit week: no hits cap and no Roll (every transfer is free there)
  for (const [g, c] of Object.entries(chips))
    if (c === 'wc' || c === 'fh') {
      delete hits[g];
      rolls.delete(Number(g));
      delete caps[g];
    }
  for (const g of rolls) delete caps[g]; // a Roll is the tightest cap
  // a rolled GW makes no transfer, so no hit: no cap is sent (the bake's roll road is solved with none)
  for (const g of rolls) delete hits[g];
  // (…and in a week of no transfers, what an exact sale implies before it: no one is sold or bought there anyway; owner,
  // 2026-11-09, "fix bug": a half solve sent --must-have=Tavernier@11-11 under --no-buys-gw=11)
  for (const [id, g, by] of implied) if (rolls.has(g) && cells.get(id)?.get(g)?.pin === by) cells.get(id).delete(g);
  const cash = cashOf(list);
  const must = [],
    excl = [];
  for (const [id, byGw] of cells) for (const [g, { want }] of byGw) (want === 'in' ? must : excl).push([id, g, g]);
  // (the must-haves sent to the solver: a squad held whole in a week capped at exactly your own moves there (a Roll
  // keeping them, caps[g]) or with no transfers is the week before's but for those moves, so only their buys are sent,
  // never the other fourteen; `must` and `cells` keep them all, as your plan's record; owner, 2026-11-09, "why it pass
  // full team in must haves instead of passing only the swap")
  const implicit = new Set();
  for (const [g, hd] of holds) {
    const ex = exactAt(list, g),
      buys = new Set(ex.map((p) => Number(p.in)));
    if (!(rolls.has(Number(g)) || (caps[g] != null && Number(caps[g]) === ex.length))) continue;
    for (const id of hd.ids)
      if (!buys.has(id) && cells.get(id)?.get(g)?.pin === hd.pin && cells.get(id).get(g).want === 'in')
        implicit.add(`${id}@${g}`);
  }
  // (an exact move of yours in a week, its sale and buy that week both standing: sent as the transfer itself, --for-gw
  // GW:out:in (main.py), never as a must-have and an exclusion; owner, 2026-11-09, "replace '--must-have=Vuskovic@11-11
  // --exclude=Thomas@11-11' with --for-gw=11:Thomas:Vuskovic")
  const made = [];
  for (const p of list.filter((x) => x && isExact(x))) {
    const g = num(p.gw),
      [out, inn] = kindOf(p) === 'slide' ? [Number(p.out), Number(p.player)] : [Number(p.player), Number(p.in)];
    if (
      g == null ||
      g < from ||
      g > to ||
      fh(g) ||
      cells.get(inn)?.get(g)?.want !== 'in' ||
      cells.get(out)?.get(g)?.want !== 'out'
    )
      continue;
    made.push(`${g}:${out}:${inn}`);
    implicit.add(`${inn}@${g}`);
  }
  const outsMade = new Set(
    made.map((t) => {
      const [g, o] = t.split(':');
      return `${o}@${g}`;
    }),
  );
  const sent = must.filter(([id, g]) => !implicit.has(`${id}@${g}`));
  const sentExcl = excl.filter(([id, g]) => !outsMade.has(`${id}@${g}`));
  const must_have = spanString(must),
    exclude = spanString(excl);
  // a refused transfer binds in its own week of the window: never in a Wildcard or Free Hit (a rebuild has no transfers),
  // a squad held whole, a week of no transfers (the roll a Show another's next card counts against is the solve it was,
  // so its tap waits on none: owner, 2026-11-05, "why it never presolves next moves"), or a week your rules make that
  // very move (pinConflicts takes such a refusal back)
  const notFor = [
    ...new Set(
      refused
        .filter(
          (p) =>
            p.gw >= from &&
            p.gw <= to &&
            !['wc', 'fh'].includes(chips[p.gw]) &&
            !holds.has(p.gw) &&
            !rolls.has(p.gw) &&
            !refusalMade(cells, p),
        )
        .map((p) => {
          const existing = made.filter((t) => t.startsWith(`${p.gw}:`)).map((t) => t.slice(t.indexOf(':') + 1));
          const pairs = new Set([...existing, ...refusalKey(refusedMoves(p)).split('+')]);
          return `${p.gw}:=${[...pairs].sort().join('+')}`;
        }),
    ),
  ].sort();
  return {
    must_have,
    sent_must: spanString(sent),
    exclude,
    sent_exclude: spanString(sentExcl),
    for_gw: [...new Set(made)].sort().join(','),
    must: parseSpans(must_have),
    excl: parseSpans(exclude),
    hits,
    notFor,
    not_for: notFor.join(','),
    rolls: [...rolls].sort((a, b) => a - b),
    caps,
    debts: [...debts].sort((a, b) => a - b),
    chips,
    cash,
    cells,
    overridden,
  };
}

const refusalMade = (cells, p) =>
  refusedMoves(p).every((m) => makesMove(cells, num(p.gw), Number(m.out), Number(m.in)));

/** Your rules (composePins' cells) put `out` out of GW g and `inn` in it. */
const makesMove = (cells, g, out, inn) =>
  cells.get(out)?.get(g)?.want === 'out' && cells.get(inn)?.get(g)?.want === 'in';

/** The players `pin` moves in GW g on a plan whose squad going into g is `into` ([id]), once the pin's own g − 1 holds:
 *  its cells in g that take a player the other way from that squad (a sale from g of one it has; a Wish or slide
 *  arriving in g of one it hasn't). A Keep moves nobody. → [id] */
export function movedAt(pin, g, into) {
  const cells = composePins([pin], { from: g - 1, to: g }).cells;
  const have = new Set(ids(into));
  for (const [id, byGw] of cells) {
    const w = byGw.get(g - 1)?.want;
    if (w === 'in') have.add(id);
    else if (w === 'out') have.delete(id);
  }
  const out = [];
  for (const [id, byGw] of cells) {
    const c = byGw.get(g);
    if (c && (c.want === 'in') !== have.has(id)) out.push(id);
  }
  return out;
}

/**
 * What adding `pin` would override in the pins already there: [{pin (the older Pin), id, was, gws}]. Windows clash
 * where they meet (a newer cell takes an older one the other way). A Roll of GW g clashes, either way round, with an
 * ask that moves someone in g (movedAt) on your plan (`into(g)`: memory.squadInto; `was` 'roll': an older Roll); an
 * ask for a player as that squad has him moves nobody in g. A Roll keeping k exact moves clashes with none while they
 * are at most k. No `into`: no Roll clash is judged.
 */
export function pinConflicts(
  list,
  pin,
  { into = null, ...opts } = /** @type {{into?: (gw: number) => number[], from?: number, to?: number}} */ ({}),
) {
  const others = (list || []).filter((p) => p.id !== pin.id);
  const by = new Map();
  const add = (older, id, was, g) => {
    const k = `${older?.id}|${id}`;
    if (!by.has(k)) by.set(k, { pin: older ?? null, id, was, gws: [] });
    by.get(k).gws.push(g);
  };
  const c = composePins([...others, pin], opts);
  for (const o of c.overridden) {
    if (o.by === pin.id)
      add(
        others.find((p) => p.id === o.pin),
        o.id,
        o.was,
        o.gw,
      );
  }
  // (a transfer you refused, now one you ask for: the refusal goes)
  for (const q of others)
    if (kindOf(q) === 'notfor' && refusalMade(c.cells, q)) add(q, Number(refusedMoves(q)[0].in), 'out', num(q.gw));
  if (into) {
    const inWindow = (g) => g !== null && g >= (opts.from ?? 1) && g <= (opts.to ?? E.LAST_ROUND);
    const g0 = num(pin.gw);
    const kept = (r, q, g, list) => isExact(q) && num(q.gw) === g && exactAt(list, g).length <= rollKeeps(r);
    // the squad a Roll of GW g leaves: going into g with the exact moves it keeps made, so a later sale of a player one
    // of them buys holds him
    const leaves = (r, g, list) => {
      const s = new Set(ids(into(g)));
      for (const q of list.filter((x) => !isRoll(x) && kept(r, x, g, list))) {
        const [out, inn] = q.kind === 'slide' ? [q.out, q.player] : [q.player, q.in];
        s.delete(Number(out));
        if (inn != null) s.add(Number(inn));
      }
      return [...s];
    };
    if (isRoll(pin) && inWindow(g0))
      for (const q of others.filter((x) => !isRoll(x) && !kept(pin, x, g0, others)))
        for (const id of movedAt(q, g0, leaves(pin, g0, others))) add(q, id, 'moves', g0);
    if (!isRoll(pin))
      for (const r of others.filter(isRoll)) {
        const g = num(r.gw);
        if (inWindow(g) && !kept(r, pin, g, [...others, pin]))
          for (const id of movedAt(pin, g, leaves(r, g, [...others, pin]))) add(r, id, 'roll', g);
      }
  }
  return [...by.values()];
}

/**
 * Which way a change of your pins (`before` → `after`, each oldest first) moves the planner's freedom over GW
 * from..to: 'restrict' (every window and Roll of `before` still holds and no GW allows more hits), 'relax' (the other
 * way round), else null: nothing changed, windows went both ways, or a chip or the cash differs. An edit's verdict
 * reads the planner's count against it (calls.changeText).
 */
export function pinsDir(before, after, { from = 1, to = E.LAST_ROUND } = {}) {
  const a = composePins(before, { from, to }),
    b = composePins(after, { from, to });
  const chipsKey = (c) => JSON.stringify(Object.entries(c.chips).sort());
  if (a.cash !== b.cash || chipsKey(a) !== chipsKey(b)) return null;
  // every cell of x is the same cell in y (y keeps all of x's windows)
  const within = (x, y) =>
    [...x.cells].every(([id, byGw]) => [...byGw].every(([g, { want }]) => y.cells.get(id)?.get(g)?.want === want));
  // a GW with no hits rule takes the solver's default cap, at least any rule's (a rule restricts)
  const capAt = (x, g) => (x.rolls.includes(g) ? 0 : (x.hits[g] ?? Infinity)); // a rolled GW takes no hit
  const fewerHits = (x, y) => range(from, to).every((g) => capAt(x, g) <= capAt(y, g));
  // a Roll and a cap on transfers (a Roll keeping your moves, the hold's) are restrictions: y allows no more transfers
  // than x in any GW
  const buysAt = (x, g) => (x.rolls.includes(g) ? 0 : (x.caps[g] ?? Infinity));
  const fewerBuys = (x, y) => range(from, to).every((g) => buysAt(x, g) <= buysAt(y, g));
  const tighter = within(a, b) && fewerHits(b, a) && fewerBuys(b, a),
    looser = within(b, a) && fewerHits(a, b) && fewerBuys(a, b);
  return tighter === looser ? null : tighter ? 'restrict' : 'relax';
}

/** The players your pins (the taken road's too) keep out in any GW from..to: Set(id). The phone's guessed buy for an
 *  edit (Plan B, Replace, Wish) skips them. */
export function barredAt(list, from, to = from) {
  return new Set(composePins(list || [], { from, to }).excl.map(([id]) => id));
}
