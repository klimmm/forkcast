import { h } from '../ui.js';
import { lineChart } from './tables.js';

/** Cumulative predicted and actual points for a committed result. */
export function cumulativePointsChart({ pred, act }, wrapper, height) {
  return h(
    wrapper,
    null,
    h('h3.rs-h', null, 'Cumulative points'),
    lineChart({
      series: [
        { name: 'Predicted', points: pred, dashed: true },
        { name: 'Actual', points: act },
      ],
      xFmt: (x) => `GW${x}`,
      yLabel: 'Points',
      height,
    }),
  );
}
