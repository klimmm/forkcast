// Refit the Ahead screen and resume held rendering when it becomes visible.

import { fitFixtures } from '../../plan/pitch.js';

export function observeScreen(V, { fitRail, fitRows, shell }) {
  const {
    S,
    covered,
    ctl,
    ctx,
    el,
    fitFacts,
    fitPitch,
    head,
    keepGwLine,
    pitchHost,
    redeck,
    remProbe,
    render,
    revealWeek,
    slot,
    strip,
  } = V;

  // a new width (rotation, text size) refits the GW line (keepGwLine) and the week line's facts (fitFacts); the choices
  // are placed over the cards again (renderDecks) in this same frame, before paint, the pitch's own fixtures fitted
  // first (a two-line fixture moves the rows: m-ahead.css --pm-x-*; pitch.js's observer refits them after, to the same
  // lines). A task later, the first frame of a new text size showed plates over the cards (owner, 2026-10-26)
  const refitPitch = globalThis.ResizeObserver
    ? new ResizeObserver(() => {
        fitPitch();
        keepGwLine();
        fitFacts();
        // the switcher rests under the header as drawn (m-ahead.css .ah-ctl), its GW line on two lines where the deadline
        // alone wraps (a larger text size)
        ctl.style.setProperty('--ah-head-h', `${head.getBoundingClientRect().height}px`);
        const pm = pitchHost.querySelector(':scope > .pm');
        if (pm) fitFixtures(pm);
        fitRail();
        fitRows(strip);
        revealWeek(ctx.store.get('gw'));
        if (!pitchHost.classList.contains('historical')) redeck();
      })
    : null;
  refitPitch?.observe(el);
  refitPitch?.observe(pitchHost.parentElement);
  refitPitch?.observe(remProbe);
  refitPitch?.observe(slot);
  refitPitch?.observe(strip);
  // the header's height (its GW line wrapping or not: a new countdown, deadline or re-plan status) refits the pitch
  // (fitPitch's key) and places the switcher under it
  refitPitch?.observe(head);
  globalThis.document?.fonts?.ready?.then(() => {
    if (ctl.isConnected) {
      V.fitKey = '';
      fitPitch();
      setTimeout(redeck, 0);
    }
  });
  const uncovered = new MutationObserver(() => {
    if (S.held && !covered() && !S.down.size) {
      S.held = false;
      render();
    }
  });
  if (shell) uncovered.observe(shell, { attributes: true, attributeFilter: ['class'] });

  return {
    uncovered,
    disconnect() {
      refitPitch?.disconnect();
      uncovered.disconnect();
    },
  };
}
