// Measure the Ahead header, ticket and pitch against the viewport.

import { h } from '../../ui.js';
import { COPY } from '../calls.js';
import { cssPx, pitchLeast } from './pitch-layout.js';
import { factsWords, itbWords } from './pieces.js';

/** The widest facts a week with no transfer has (factsWords): the most free transfers, a two-digit bank and the
 *  season's last GW, "5 FT · £99.9m ITB · 5 FT in GW38" (fitBlock's probe, never seen). */
const FACTS_PROBE = { gw: 37, ft: 5, next: 5, bank: 99.9 };

export function viewportFit(V, { paintDeadline, paintPlanStatus }) {
  const outerH = (x) => {
    const s = getComputedStyle(x);
    return x.getBoundingClientRect().height + parseFloat(s.marginTop) + parseFloat(s.marginBottom);
  };
  /** The week line as it renders at its width: one strip (the status is on the pitch: statusTok), doors at its right
   *  end, the week's facts (fitFacts), the checks, then "Out: …" or GW A's lineup notice (renderLine). Each is probed,
   *  so the pitch is fitted for the tallest week line and every week keeps that height (--ah-bar-h, m-ahead.css): the
   *  pitch never moves on a GW switch. Taller (larger text size): the line as drawn, doors under it (owner,
   *  2026-10-22). */
  function fitBlock() {
    const { barNode, doorStubs, factSpans, strip } = V;
    const real = strip.querySelector(':scope > .ah-block:not(.ah-fitprobe)');
    strip.style.removeProperty('--ah-bar-h');
    const { gw, bank } = FACTS_PROBE,
      sep = '\u00a0·\u00a0';
    const facts = () => factSpans(factsWords(FACTS_PROBE), true),
      wln = h(
        'span.ah-wln',
        null,
        h('span.ah-bn.ah-cw', null, COPY.planningWeek(gw, 10, 10, 'plan')),
        h('span.ah-wclock.m-num', null, `${sep}0:00`),
      );
    const checks = [
      h(
        'span.ah-blead',
        null,
        h('span.ah-fact', null, COPY.ftNow(FACTS_PROBE.ft)),
        ' · ',
        h('span.ah-fact', null, itbWords(bank)[0]),
        sep,
      ),
      h('span.ah-brest', null, wln),
    ];
    const probes = [facts(), checks].map((two) => {
      const b = h(
        'section.ah-block.ah-fitprobe',
        { 'aria-hidden': 'true' },
        barNode({
          one: h('span.ah-bt.ah-bst', null, h('span.ah-tl', null, COPY.noTransferMade)),
          two,
          doors: doorStubs(),
        }),
      );
      b.style.width = `${strip.clientWidth}px`;
      strip.append(b);
      return b;
    });
    const hgt = (x) => x.getBoundingClientRect().height;
    const v = Math.max(...probes.map((b) => hgt(b)), real ? hgt(real) : 0);
    const bar = real?.querySelector(':scope > .ah-pbar');
    strip.style.setProperty('--ah-bar-h', `${Math.max(...probes.map((b) => hgt(b.firstChild)), bar ? hgt(bar) : 0)}px`);
    for (const b of probes) b.remove();
    return v;
  }
  /** The header's height with its GW line as the deadline draws it, without the total's passing extras (≈, an edit's
   *  change: keepGwLine); a re-plan's progress stays on one line (paintPlanStatus). */
  function fitHead() {
    const { S, gwline, head, keepGwLine } = V;
    const busy = gwline.classList.contains('ah-planning');
    if (busy && S.dl) paintDeadline(S.dl.g, S.dl.A);
    gwline.classList.add('ah-bare');
    keepGwLine();
    const v = outerH(head);
    gwline.classList.remove('ah-bare');
    if (busy) paintPlanStatus();
    keepGwLine();
    return v;
  }
  function fitPitch() {
    const { ctl, el, head, pitchHost, remProbe, slot, strip } = V;
    const W = el.clientWidth,
      H = el.clientHeight,
      rem = remProbe.getBoundingClientRect().height;
    const drawn = !!strip.querySelector(':scope > .ah-block > .ah-pbar:not(.ah-pbake)');
    const pm = pitchHost.querySelector(':scope > .pm');
    if (!W || !H || ctl.hidden) return;
    const viewport = `${W}x${H}@${rem}`;
    const ticket = strip.offsetHeight + V.rail.parentElement.offsetHeight;
    const key = `${viewport}|${ticket}|${head.offsetHeight}|${slot.offsetHeight}|${drawn}|${!!pm}|${getComputedStyle(pitchHost).marginTop}`;
    if (key === V.fitKey) return;
    V.fitKey = key;
    V.fitDrawn = drawn && !!pm;
    const s = getComputedStyle(el);
    const [gap] = cssPx(el, 'var(--ah-stack-gap)');
    const above =
      parseFloat(s.paddingTop) +
      fitHead() +
      outerH(slot) +
      ticket +
      2 * gap +
      parseFloat(getComputedStyle(pitchHost).marginTop) +
      parseFloat(s.paddingBottom);
    el.style.setProperty('--ah-pitch-fit', `${Math.floor(H - above)}px`);
    // pitchLeast from the width's and text size's tokens as resolved here (W, rem)
    if (!pm) return;
    const [chrome, hlo, plate, foot] = cssPx(
      pm,
      'var(--pm-chrome)',
      'var(--pm-hlo)',
      'var(--pm-plate)',
      'var(--pm-foot)',
    );
    el.style.setProperty('--ah-pitch-least', `${Math.ceil(pitchLeast({ chrome, hlo, plate, foot }))}px`);
  }
  return { outerH, fitBlock, fitHead, fitPitch };
}
