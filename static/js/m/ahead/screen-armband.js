// Ahead captain and vice-captain drag, drop, and starter picker.

import { h, fmt, append, xpNum } from '../../ui.js';
import { COPY, captainGap } from '../calls.js';
import { inputs, plan, weekOf } from './core.js';
import { captain, vice } from './edits.js';
import { inkAt } from './buys.js';

export function armbandPart(V, { underMarks, unfill, releaseSoon }) {
  function dragBadge(st, e) {
    const { S, ctx, el, gwNow, learn, pitchHost } = V;
    const P = plan(ctx);
    const w = weekOf(P, gwNow(P));
    if (!st.flying) {
      st.flying = true;
      S.drag.used = true;
      clearTimeout(st.chip);
      unfill(st);
      learn('pitch');
      try {
        pitchHost.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic pointer */
      }
      st.gap = h('span.ah-ghostgap');
      const vice = st.badge === 'v';
      st.ghost = h(
        'div.ah-dragghost.badge',
        { 'aria-hidden': 'true' },
        st.gap,
        h(vice ? 'span.pm-badge.v' : 'span.pm-badge.c', null, vice ? 'V' : w.chip === 'tc' ? '3×' : 'C'),
      );
      document.body.append(st.ghost);
    }
    st.ghost.style.transform = `translate(${e.clientX - 12}px, ${e.clientY - 28}px)`;
    const under = underMarks(e.clientX, e.clientY)?.closest?.('.pm-pl[data-id]');
    const id = under instanceof HTMLElement && pitchHost.contains(under) ? Number(under.dataset.id) : null;
    st.target = id !== null && w.xi.includes(id) ? id : null;
    for (const n of pitchHost.querySelectorAll('.pm-pl.ah-captarget')) n.classList.remove('ah-captarget');
    if (st.target !== null) under.classList.add('ah-captarget');
    // the armband on him against the captain now: the pooled forecast (calls.captainGap), never a run count; "≈" when
    // the call is weak. The V's: who it lands on, no number (COPY.viceTo: on the captain the armbands swap)
    if (st.badge === 'v') {
      const nm = st.target === null ? null : P.L.name(st.target);
      st.gap.textContent =
        st.target === null
          ? COPY.viceDrop
          : st.target === w.vice
            ? COPY.viceStays
            : st.target === w.captain
              ? COPY.viceSwap(nm)
              : COPY.viceTo(nm);
    } else {
      const cg =
        st.target !== null && st.target !== w.captain ? captainGap(inputs(ctx), w, st.target, w.captain) : null;
      const gap =
        st.target === null ? null : st.target === w.captain ? COPY.capNow : COPY.capGap(cg.delta, P.L.name(w.captain));
      st.gap.textContent = st.target !== null ? `${P.L.name(st.target)} · ${gap}` : 'Drop the armband on a starter';
    }
    // centred on the badge, kept 8 px inside the screen's sides (--gx)
    const box = el.getBoundingClientRect(),
      wd = st.gap.offsetWidth,
      x0 = e.clientX - wd / 2;
    st.gap.style.setProperty('--gx', `${Math.max(box.left + 8, Math.min(x0, box.right - 8 - wd)) - x0}px`);
  }
  /** The armband dropped: on a starter, he is captain (act: a pointerup; a cancelled drag only cleans up). The V's
   *  (owner, 2026-10-13): he is vice (ahead.vice); on the captain the two swap, as FPL's. */
  function dropBadge(st, { act = true } = {}) {
    const { ctx, gwNow, pitchHost } = V;
    st.ghost?.remove();
    for (const n of pitchHost.querySelectorAll('.pm-pl.ah-captarget')) n.classList.remove('ah-captarget');
    releaseSoon(st);
    const P = plan(ctx);
    const g = gwNow(P);
    const w = weekOf(P, g);
    if (!act || st.target === null || !w) return;
    armTo(st.badge, g, w, st.target);
  }
  /** The C's armband (`arm` 'c') or the V's to starter `id` in GW g: the C makes him captain; the V makes him vice, and
   *  on the captain the two swap, as FPL's. The drag's drop and the list's tap (armbandSheet). → bool */
  const armTo = (arm, g, w, id) => {
    const { ctx } = V;
    return arm === 'v'
      ? id === w.captain
        ? captain(ctx, g, w.vice)
        : id !== w.vice && vice(ctx, g, id)
      : id !== w.captain && captain(ctx, g, id);
  };
  /** The armband by a tap on the C or the V (owner, 2026-10-13): GW g's starters by their forecast, each with the
   *  drag's own words (the C's: his gap to the captain now, calls.captainGap; the V's: who it lands on), the one
   *  wearing it checked; a tap moves it (armTo: the edit's toast with Undo). */
  function armbandSheet(arm, g) {
    const { ctx } = V;
    const P = plan(ctx),
      w = weekOf(P, g);
    if (!P || !w) return;
    const isV = arm === 'v',
      on = isV ? w.vice : w.captain;
    // the drag's rule (lineupEdit): GW A under way is FPL's; a lineup is the phone's own, so offline it still moves
    const can = !inkAt(ctx, P, g);
    const xp = (id) => ctx.pitch.xpAt(ctx.data.byId.get(Number(id)), g, ctx.data.xpGws);
    const words = (id) => {
      const nm = P.L.name(id);
      if (isV) return id === w.vice ? COPY.viceStays : id === w.captain ? COPY.viceSwap(nm) : null;
      if (id === w.captain) return COPY.capNow;
      const cg = captainGap(inputs(ctx), w, id, w.captain);
      return COPY.capGap(cg.delta, P.L.name(w.captain));
    };
    const title = COPY.armIn(arm, g);
    ctx.sheets.open({
      title,
      detent: 'medium',
      fit: true,
      cls: 'cs',
      label: title,
      build(body, sheet) {
        append(
          body,
          h(
            'div.ah-list',
            { role: 'group', 'aria-label': title },
            [...w.xi]
              .sort((a, b) => (xp(b) ?? -Infinity) - (xp(a) ?? -Infinity))
              .map((id) => {
                const fact = words(id);
                return h(
                  'button.ah-lrow',
                  {
                    type: 'button',
                    disabled: !can || id === on,
                    'aria-pressed': id === on ? 'true' : null,
                    'aria-label': `${P.L.name(id)}, ${fmt.pts(xp(id))} points${fact ? `, ${fact}` : ''}`,
                    onClick: () => {
                      if (armTo(arm, g, w, id)) sheet.close();
                    },
                  },
                  h(
                    'span.mk.rs-automk',
                    { class: { on: id === on }, 'aria-hidden': 'true' },
                    id === on ? (isV ? 'V' : 'C') : '',
                  ),
                  h('span.nm', null, h('b', null, P.L.name(id)), fact ? h('span', null, fact) : null),
                  h('span.rt.m-num', null, xpNum(fmt.pts(xp(id)))),
                );
              }),
          ),
          can ? null : h('p.m-foot', null, COPY.live(g)),
        );
      },
    });
  }

  return { dragBadge, dropBadge, armTo, armbandSheet };
}
