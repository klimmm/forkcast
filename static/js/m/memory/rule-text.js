// Labels and descriptions for the mobile planner's rules.

import * as E from '../../plan/engine.js';
import { chipName } from '../../ui.js';
import { COPY } from '../calls.js';
import { kindOf, num, pinFrozen, rollKeeps, scopeOf, span } from './pins.js';

/**
 * A rule in words, for the "Your rules" chips and sheet (RULES_V2 §4): {icon (ui.js ICONS name), text (the chip),
 * desc, removable, scope ('gw' | 'all' for a Keep or a veto)}. nameOf(id) names players; start / end: the plan's first
 * and last GW.
 */
export function ruleText(
  p,
  nameOf = (id) => `#${id}`,
  {
    end,
    start,
    cap = null,
    hold = false,
  } = /** @type {{end?: number, start?: number, cap?: number, hold?: boolean}} */ ({}),
) {
  const r = ruleWords(p, nameOf, { end, start, cap, hold });
  // a rule the alternative you picked came with (never hidden inside the call)
  return p?.via
    ? { ...r, desc: `${r.desc} It came with the alternative you picked; picking another takes it back.`, via: true }
    : r;
}

function ruleWords(
  p,
  nameOf,
  {
    end,
    start,
    cap = null,
    hold = false,
  } = /** @type {{end?: number, start?: number, cap?: number, hold?: boolean}} */ ({}),
) {
  const nm = (id) => nameOf(Number(id));
  const to = end ?? Math.max(...[...(p.must || []), ...(p.excl || [])].map(([, , b]) => b), Number(p.gw) || 0);
  const kind = kindOf(p);
  const g = num(p.gw);
  switch (kind) {
    case 'road':
      if (p.locked) {
        const f = pinFrozen(p, g),
          many = f.length > 1;
        return {
          icon: 'lock',
          text: `${span(f)} frozen`,
          desc: `${span(f)} ${many ? 'are' : 'is'} as you froze ${many ? 'them' : 'it'}. Turn off Freeze GW${f[0]} to change ${many ? 'them' : 'it'}.`,
          removable: false,
        };
      }
      return {
        icon: 'check',
        text: `GW${g}: ${p.label || 'your pick'}`,
        desc: `The move you picked for GW${g}.`,
        removable: true,
      };
    case 'veto':
    case 'never': {
      const sc = scopeOf(p, { start, end: to });
      const one = /^GW\d+$/.test(sc);
      return {
        icon: 'ban',
        text: `Not ${nm(p.player)}${sc ? ` · ${sc}` : ''}`,
        scope: one ? 'gw' : 'all',
        removable: true,
        desc: one
          ? `The plan doesn't buy ${nm(p.player)} in ${sc}; it may later.`
          : `The plan never buys ${nm(p.player)}${g ? ` in ${COPY.range(g, to)}` : ''}.`,
      };
    }
    case 'notfor':
      if (p.moves)
        return {
          icon: 'ban',
          text: p.label,
          removable: true,
          desc: p.moves.map((m) => `${nm(m.out)} → ${nm(m.in)}`).join(', '),
        };
      return {
        icon: 'ban',
        text: `Not ${nm(p.player)} for ${nm(p.out)} · GW${g}`,
        removable: true,
        desc: `The plan doesn't swap ${nm(p.out)} for ${nm(p.player)} in GW${g}. ${nm(p.player)} can still come for someone else, and ${nm(p.out)} can still go for someone else.`,
      };
    case 'keep': {
      const sc = scopeOf(p, { start, end: to });
      const one = /^GW\d+$/.test(sc);
      // a Keep's whole window reads as its scope button does, its span ("GW6–9", COPY.span), never "all weeks"; "holds"
      // is the plan's own choice, never a rule of yours
      const win =
        !sc || sc === 'all weeks' || sc.startsWith('from') ? span([Math.max(g ?? 0, start ?? 0) || to, to]) : sc;
      return {
        icon: 'lock',
        text: `Keep ${nm(p.player)}${sc ? ` · ${sc === 'all weeks' ? win : sc}` : ''}`,
        scope: one ? 'gw' : 'all',
        removable: true,
        desc: one
          ? `The plan keeps ${nm(p.player)} in ${sc}; it may sell him in another week.`
          : `Forkcast never sells ${nm(p.player)} in ${win}.`,
      };
    }
    case 'sell':
      // an exact sale has the name its row and toasts give it ("Saka → B.Fernandes · GW9", ahead.rowName); a sale with
      // no buy stays "Sell Saka from GW9"
      return {
        icon: 'arrow',
        text: p.in != null ? `${nm(p.player)} → ${nm(p.in)} · GW${g}` : `Sell ${nm(p.player)} from GW${g}`,
        desc:
          p.in != null
            ? `${nm(p.player)} goes in GW${g} and ${nm(p.in)} comes in.`
            : `${nm(p.player)} goes in GW${g}; the plan picks his replacement.`,
        removable: true,
      };
    case 'wish': {
      // a Wildcard or Free Hit week's pick (ahead.wishPin's `chip`): him in that week's squad alone
      if (p.chip)
        return {
          icon: 'plus',
          text: `${nm(p.player)} in your GW${g} ${chipName(p.chip)}`,
          desc: `${nm(p.player)} is in your GW${g} ${chipName(p.chip)} squad; the chip picks the rest.`,
          removable: true,
        };
      const last = p.must?.find(([id]) => Number(id) === Number(p.player))?.[2] ?? g;
      return {
        icon: 'plus',
        text: last > g ? `${nm(p.player)} from GW${g}` : `${nm(p.player)} in GW${g}`,
        desc:
          last > g
            ? `The plan brings ${nm(p.player)} in by GW${g} and keeps him through GW${last}.`
            : `The plan includes ${nm(p.player)} in GW${g}.`,
        removable: true,
      };
    }
    case 'slide':
      return {
        icon: 'swap',
        text: p.label || `${nm(p.out)} → ${nm(p.player)} in GW${g}`,
        desc: `That move is made in GW${g}.`,
        removable: true,
      };
    case 'chip': {
      const [cg, c] = Object.entries(p.chips || {})[0] || [g, null];
      return c && c !== 'none'
        ? {
            icon: 'play',
            text: `${c.toUpperCase()} · GW${cg}`,
            desc: `${chipName(c)} is planned for GW${cg}.`,
            removable: true,
          }
        : { icon: 'stop', text: `No chip · GW${cg}`, desc: `No chip in GW${cg}.`, removable: true };
    }
    case 'roll':
      // a suggested plan's + (see pinRoll); one may keep your exact moves there
      return {
        icon: 'reset',
        text: COPY.rollRule(g, rollKeeps(p)),
        removable: true,
        desc: rollKeeps(p)
          ? `Forkcast adds no transfers of its own in GW${g}.`
          : `Forkcast makes no transfers in GW${g}: the free transfer rolls on.`,
      };
    case 'hits': {
      // a restriction of the solver's default (cap: meta.hit_cap), which the GW takes again without it
      const [[cg, n] = [g, p.max_hits || 1]] = Object.entries(p.hits || {});
      // under the hold the week goes back to Off without it (holdOf), never "(default)"
      const without = hold
        ? ` Without it: no transfers in GW${cg}.`
        : cap != null
          ? ` Without it: ${COPY.defaultHits(cap, cg).replace(/^U/, 'u')}.`
          : '';
      if (!num(n))
        return {
          icon: 'minus',
          text: `${COPY.segFreeOnly} · GW${cg}`,
          desc: `${COPY.gwNote.free(cg)}${without}`,
          removable: true,
        };
      return {
        icon: 'minus',
        text: `Up to −${E.HIT_COST * n} · GW${cg}`,
        desc: `${COPY.hitsUpTo(n, cg)} only: the plan takes a hit only where its count says it pays.${without}`,
        removable: true,
      };
    }
    case 'cash':
      return {
        icon: 'info',
        text: `Bank as FPL shows`,
        desc: 'Your plan starts from the bank FPL showed you.',
        removable: true,
      };
    default:
      return { icon: 'info', text: p.label || kind || 'rule', desc: p.label || '', removable: true };
  }
}
