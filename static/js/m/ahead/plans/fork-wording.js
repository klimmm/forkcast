// Descriptions of fork constraints and solve purposes for the solve log.

import { isRoll } from '../../memory.js';
import { range } from '../../memory/pins.js';
import { memOf, num, valuesFor, weekOf } from '../core.js';
import { derivedPin } from '../edits.js';

// (a solve's rules in words: what its values ask beyond `base`'s, by player and week)
export function rulesWords(P, gw, values, base, freed = null) {
  const set = (v) =>
    new Set(
      String(v ?? '')
        .split(',')
        .filter(Boolean),
    );
  const nm = (id) => P.L?.name?.(Number(id)) ?? id,
    squad = new Set((weekOf(P, gw)?.squad ?? []).map(Number));
  const span = (x) => {
    const [id, w] = x.split('@');
    const [a, b] = (w ?? '').split('-');
    return { id, at: a === b || !b ? `GW${a}` : `GW${a}-${b}` };
  };
  const out = [];
  // (a week before GW gw kept as your plan has it, forkValues' "Your weeks before", is the plan as it stands, no rule:
  // owner, 2026-11-09, "what difference between 'no transfer, ahead' and 'keep 15 players gw11'")
  // (…over a run of weeks too, "keep 15 players GW11-12": each of them before GW gw with him in your plan's squad)
  const asPlanned = (x) => {
    const [id, w] = x.split('@');
    const [a, b = a] = (w ?? '').split('-').map(Number);
    return a <= b && b < gw && range(a, b).every((y) => (weekOf(P, y)?.squad ?? []).map(Number).includes(Number(id)));
  };
  for (const [k, on, off] of [
    ['must_have', 'keep', 'buy'],
    ['exclude', 'sell', 'not'],
  ]) {
    const now = set(values?.[k]),
      was = set(base?.[k]);
    for (const x of now)
      if (!was.has(x) && !(k === 'must_have' && asPlanned(x))) {
        const s = span(x);
        out.push(`${squad.has(Number(s.id)) ? on : off} ${nm(s.id)} ${s.at}`);
      }
    for (const x of was)
      if (!now.has(x)) {
        const s = span(x);
        out.push(`drop ${k === 'must_have' ? 'keep' : 'not'} ${nm(s.id)} ${s.at}`);
      }
  }
  // (rolls added and dropped both, in runs of weeks: "roll GW10, drop roll GW11-13"; owner, 2026-11-03, "what
  // difference in these": GW10's Roll choice, your GW11-13 rolls dropped, read "the plan as it stands")
  const roll = set(values?.no_buys_gw),
    rolled = set(base?.no_buys_gw);
  const runs = (gs) =>
    [...gs]
      .map(Number)
      .sort((a, b) => a - b)
      .reduce((rs, g) => {
        const last = rs.at(-1);
        if (last?.[1] === g - 1) last[1] = g;
        else rs.push([g, g]);
        return rs;
      }, [])
      .map(([a, b]) => (a === b ? `GW${a}` : `GW${a}-${b}`));
  // (a week the hold rolls by itself, "no transfers unless you add them", is no rule of yours: freed it is `freed`'s
  // words, "Forkcast's transfers GW13-14", or none; "drop roll" only for a Roll you set (a + of a suggestion: pinRoll);
  // owner, 2026-11-09, "my plan not have such rules")
  const own = new Set(P.pins.filter((p) => isRoll(p) && !derivedPin(p)).map((p) => String(p.gw)));
  const dropped = [...rolled].filter((g) => !roll.has(g));
  // (…a solve that commits one week (`to`, every choice's: forkValues): no words for the weeks it frees, its kind ("The
  // week's plan", "No transfer") says what it picks and every such solve looks ahead alike; owner, 2026-11-09, "why
  // forkast transfers gw12-14 if it solves full 4 gw window each time", "what the fuck means 'Forkcast picks GW13, plans
  // GW14-16 to judge it'")
  // (a week capped at your own moves, values.max_buys_gw (Make the swap's: buys GW13 ≤ 1, the swap), is no week Forkcast
  // picks in)
  const capped = new Set(
    String(values?.max_buys_gw ?? '')
      .split(',')
      .filter(Boolean)
      .map((t) => Number(t.split(':')[0])),
  );
  const to = num(values?.to),
    hold = dropped
      .filter((g) => !own.has(g))
      .map(Number)
      .filter((g) => !capped.has(g));
  const freedWords = !freed || to != null ? [] : runs(hold).map((at) => `${freed} ${at}`);
  const rolls = [
    ...runs([...roll].filter((g) => !rolled.has(g))).map((at) => `roll ${at}`),
    ...runs(dropped.filter((g) => own.has(g))).map((at) => `drop roll ${at}`),
    ...freedWords,
  ];
  // (a verb's run over one week grouped, its players named up to three: "keep 15 players GW10")
  const by = new Map();
  for (const x of out) {
    const [, v, rest] = /^(\S+(?: \S+)?) (.+) (GW[\d-]+)$/.exec(x)
      ? [undefined, x.replace(/ .+$/, ''), x]
      : [undefined, x, x];
    const g = /GW[\d-]+$/.exec(x)?.[0] ?? '';
    const k = `${v} ${g}`;
    by.set(k, [...(by.get(k) ?? []), rest]);
  }
  // (a transfer refused as its toast says it, "not Hill for Murillo GW10"; the rolls after the players, never counted among them)
  const was = set(base?.not_for),
    refused = [...set(values?.not_for)]
      .filter((x) => !was.has(x))
      .map((x) => {
        const at = x.indexOf(':'),
          gw = x.slice(0, at);
        const pairs = x
          .slice(at + 1)
          .replace(/^=/, '')
          .split('+')
          .map((p) => {
            const [o, i] = p.split(':');
            return `${nm(i)} for ${nm(o)}`;
          });
        return `not ${pairs.join(' + ')} GW${gw}`;
      });
  return [
    ...[...by].map(([k, xs]) =>
      xs.length > 3 ? `${k.split(' ')[0]} ${xs.length} players ${k.split(' ').at(-1)}` : xs.join(', '),
    ),
    ...refused,
    ...rolls,
  ].join(', ');
}
// (what a solve asks beyond the plan as it stands, then your own rules it is solved under, apart: two lines in the same
// words the same solve; owner, 2026-11-03, "why these are different solves": GW11's preparation after each ✕ of yours
// read alike, the ✕ hidden in the plan as it stands)
function solveWords(ctx, P, ask) {
  let now = {},
    free = {};
  try {
    now = valuesFor(ctx);
    free = memOf(ctx).values({ drop: P.pins.filter((p) => !derivedPin(p)).map((p) => p.id) });
  } catch {
    /* no plan memory: its rules whole */
  }
  // (a one-week solve with nothing beyond its kind: no words; else nothing asked is the plan as it stands)
  const asked =
      rulesWords(P, ask.gw, ask.values, now, "Forkcast's transfers") ||
      (ask.values?.to != null ? '' : 'the plan as it stands'),
    yours = rulesWords(P, ask.gw, now, free);
  return yours ? `${asked} · your rules: ${yours}` : asked;
}
/** A fork's ask in the ?solves=1 panel's words, solved (forkPump) or answered with no solve (forkAsk: ANSWERED). */
export function forkSaid(ctx, P, ask, prep) {
  return {
    gw: ask.gw,
    kind: ask.said
      ? `${ask.said}${prep ? ', ahead' : ''}`
      : ask.ahead
        ? ({ take: 'Make the swap', root: 'After the swap' }[ask.kind] ?? 'A tap, ahead')
        : ask.root
          ? "The week's plan"
          : ask.side
            ? 'Show another'
            : `A choice${prep ? ', ahead' : ''}`,
    what: solveWords(ctx, P, ask),
    key: ask.key,
  };
}
