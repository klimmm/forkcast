// Pitch measurements, hit boxes and text fitting shared by Ahead renderers.

import { h } from '../../ui.js';

/** A number never cut on the pitch (a place header's: `v` its number's box inside `el`): its "xP" first (as a plate's:
 *  fitFixtures), then its chip and −4 marks (its label and its place keep them), then a smaller size (m-ahead.css .noxp
 *  .nomark .tight). A token beside the goal the same, its words' boxes too, its name among them (`v` a list:
 *  renderDecks). A plate the same by its own `steps` (PLATE_TRIMS), `v` then whether it is over its room. → whether it
 *  fits */
/** A place's note's words, a hyphened name kept on one line (.ah-nw: "Calvert-/Lewin" in a card-wide note, a name
 *  broken; fitBlocks then makes room for it) → [text | span] */
export const whole = (t) =>
  String(t)
    .split(/(\S*-\S*)/)
    .map((x, i) => (i % 2 ? h('span.ah-nw', null, x) : x));
export const fitNum = (el, v, steps = ['noxp', 'nomark', 'tight']) => {
  const over = typeof v === 'function' ? v : () => [v].flat().some((x) => !!x && x.scrollWidth > x.clientWidth + 0.5);
  el.classList.remove(...steps);
  for (const k of steps) if (over()) el.classList.add(k);
  return !over();
};
/** One look across `els` (a place's dealt headers; a pitch's plates and its tokens beside the goal): each class of `ks`
 *  ("noxp", "tight": fitNum's trims) one of them took, every one takes (a place's: design_marks/design.md §3; the
 *  pitch's "xP", all or none: owner, 2026-10-26; renderDecks). → the classes taken */
export const oneLook = (els, ks) => {
  const on = ks.filter((k) => els.some((x) => x.classList.contains(k)));
  for (const x of els) x.classList.add(...on);
  return on;
};
/** The least type of a place's header, px: its last trim (headScale) goes no smaller. */
export const HEAD_LEAST = 8;
/** A place's header's trims (fitNum's), before its type gets smaller (scaleHeads): a plate's, then its spacing (.snug:
 *  its padding and gap, its take's word's padding), which at 320 wide frees the 2 px "−0.4" lacked beside "Swap" at its
 *  least type. */
export const HEAD_TRIMS = ['noxp', 'nomark', 'tight', 'snug'];
/** A place's header's number, never cut; "planning…" in its place gives way at its end, as a plate's (m-ahead.css
 *  .ah-pv.wait), never trimming the place's headers. */
export const HEAD_NUM = '.ah-pv:not(.wait)';
/** A place's header still over its card after its own trims (fitNum's): the scale of its whole type, its number and its
 *  take's word alike (m-ahead.css --ph-k), that fits `need` px of that type in `room` px, never under HEAD_LEAST in its
 *  smallest type (`px`, at scale 1); 1 where it fits (owner, 2026-10-25: "never its number nor its Swap"). Pure. */
export const headScale = (need, room, px) => (need <= room + 0.5 ? 1 : Math.max(HEAD_LEAST / px, room / need));
/** A plate's own trims, each never hiding who comes in (owner, 2026-10-25: each plate fits on its own; cramped quiet
 *  plates become number-only handles, .only; the black best always shows its full name; a name still too long is
 *  shortened like the cards'; no shirts): its "xP", then its chip and −4 marks (its place keeps them), then a smaller
 *  type (m-ahead.css .ah-sp.noxp .nomark .tight; fitNum, renderDecks). Its "xP" is off on all or none beside the goal
 *  (owner, 2026-10-26; renderDecks' oneXp). */
export const PLATE_TRIMS = ['noxp', 'nomark', 'tight'];
/** The week's status's trims beside the goal (renderDecks fits): its own spacing first (.snug), then a token's. */
export const ST_TRIMS = ['snug', 'noxp', 'nomark', 'tight'];
/** The least of a buy's name a shortened plate shows (m-ahead.css .ah-sp.cut: a few letters and "…", as the cards'
 *  "Calvert-L..."), in its type's ems; under it the best shows its number alone, ink (.only: renderDecks). */
export const NAME_LEAST = 3;

/** How far up a target over card c, `m` px wider on each side, may reach (owner, 2026-10-20): to 44 px over his card,
 *  only over free turf, never onto another card, a corner pill or a token (`walls`), nor above the pitch (the keeper's:
 *  the week line is over it). c and walls are boxes on the pitch ({n, x, y, w, h}: mount's cardBoxes). → its top, on
 *  the pitch */
export const reachOf = (c, walls, m = 2) =>
  Math.max(
    0,
    c.y - 44,
    ...walls
      .filter((q) => q.n !== c.n && q.x < c.x + c.w + m && q.x + q.w > c.x - m && q.y < c.y)
      .map((q) => q.y + q.h + 2),
  );
/** The least room over a card for a tab (its one line) and for edges (their slivers), px; the most of the gap beside a
 *  card a sliver of his took each side once, px . */
export const TAB_MIN = 16,
  EDGE_MIN = 6;
/** The least room over a card for a plate (renderDecks: its one line at its .tight 10 px type), px; under it its number
 *  alone (.only), as short as the room. */
export const PLATE_MIN = 14;
/** Boxes a and b on the pitch ({x, y, w, h}) meet, b taken `down` px taller (a target under it). */
export const boxesMeet = (a, b, down = 0) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h + down && b.y < a.y + a.h;
/** The least height of the pitch (m-ahead.css .ah-pitch, the bench inside it) at which no card meets another row's nor
 *  a sub's label (his order, "1"; the keeper's none: .pm-blp): the bench's chrome (--pm-chrome), five cards at the
 *  tile's floor (--pm-hlo: four rows and the bench), a plate more in each row (a fixture on a line of its own where the
 *  tile can't flatten: every row's, so the pitch is one height every week) and the forwards' foot (--pm-foot). At that
 *  height or more the rows' gaps (--pm-gaps) are never under 0, so no row drops to its ROW_TOP share (--pm-floor) and
 *  the forwards' cards end --pm-foot over the field's foot, less a sub's two-line card's plate: over the bench's panel.
 *  Each in px, as it resolves on the pitch (fitPitch) → px */
export const pitchLeast = ({ chrome, hlo, plate, foot }) => chrome + 5 * hlo + 4 * plate + foot;
/** CSS lengths as they resolve inside `host` (the pitch's tokens, m-ahead.css: 'var(--pm-tab)', …), each the height of
 *  an absolutely placed probe there, read in one layout → [px, …] */
export const cssPx = (host, ...lengths) => {
  const probes = lengths.map((v) => h('span', { style: { position: 'absolute', height: v } }));
  host.append(...probes);
  const px = probes.map((p) => p.getBoundingClientRect().height);
  for (const p of probes) p.remove();
  return px;
};
