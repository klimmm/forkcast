// Finished solver pages, embedded frame sizing, and result messages.
import { fmt, h, icon } from '../ui.js';
import { pill, segmented } from '../studio/kit.js';
import { jobRunner } from '../studio/flags.js';

export const KINDS = { preview: 'Preview', rate: 'Rating' };
const FRAME_MODES = [
  { key: 'fit', label: 'Fit page' },
  { key: 'scroll', label: 'Scroll inside' },
];
const MAX_FRAME_PX = 60000;

export function roundLabel(job) {
  const s = job.summary || {};
  return [s.season, s.gw != null ? fmt.gw(s.gw) : null, s.full ? 'full' : null].filter(Boolean).join(' · ');
}

function pageView(job, frameSettings) {
  const url = job.html_url;
  const frame = h('iframe.report.pv-frame', {
    src: url,
    title: job.label || 'Solver page',
    class: { scroll: frameSettings.mode === 'scroll' },
  });
  let ro = null;
  // Same-origin: in "fit" mode the frame takes the document's height, so the app page scrolls.
  function fit() {
    if (frameSettings.mode !== 'fit') {
      frame.style.height = '';
      return;
    }
    try {
      const d = frame.contentDocument;
      const border = frame.offsetHeight - frame.clientHeight;
      const px = Math.min(MAX_FRAME_PX, Math.max(d.documentElement.scrollHeight, d.body?.scrollHeight || 0) + border);
      if (px > border && Math.abs(px - frame.offsetHeight) > 1) frame.style.height = `${px}px`;
    } catch {
      /* not readable: keep the CSS height */
    }
  }
  frame.addEventListener('load', () => {
    fit();
    try {
      ro?.disconnect();
      ro = new frame.contentWindow.ResizeObserver(fit);
      ro.observe(frame.contentDocument.body);
    } catch {}
  });
  const name = job.summary?.page?.split('/').pop() || `${job.kind}_${job.id}.html`;
  const tools = h(
    'div.pv-tools',
    null,
    pill(KINDS[job.kind] || job.kind, 'info'),
    h('strong.pv-title', null, roundLabel(job) || job.label || job.id),
    h('span.muted.small', { title: fmt.date(job.finished) }, `built ${fmt.ago(job.finished)}`),
    h('span.spacer'),
    segmented({
      items: FRAME_MODES,
      value: frameSettings.mode,
      label: 'Frame size',
      onChange: (m) => {
        frameSettings.mode = String(m);
        frame.classList.toggle('scroll', m === 'scroll');
        fit();
        frameSettings.save();
      },
    }),
    h('a.btn.sm', { href: url, target: '_blank', rel: 'noopener' }, icon('external', { size: 15 }), 'Open in new tab'),
    h('a.btn.sm.ghost', { href: url, download: name }, icon('download', { size: 15 }), 'Download'),
  );
  return h('div.stack.tight', null, tools, frame);
}

export function showPreviewResult(result, job, runnerEl, frameSettings) {
  const log = runnerEl || jobRunner({ job, title: job.label });
  if (!(job.kind in KINDS)) {
    result.setBody(
      h(
        'div.callout.info',
        null,
        icon('info'),
        h(
          'div',
          null,
          `This is a ${job.kind} run, not a preview or rating. `,
          h('a', { href: `#/runs?job=${encodeURIComponent(job.id)}` }, 'Open it in Runs'),
          '.',
        ),
      ),
    );
  } else if (job.status === 'done' && job.html_url) {
    result.setBody(pageView(job, frameSettings), h('details.pv-log', null, h('summary', null, 'Run log'), log));
  } else {
    const cancelled = job.status === 'cancelled';
    result.setBody(
      h(
        'div.callout',
        { class: cancelled ? 'warn' : 'loss' },
        icon('warn'),
        h(
          'div',
          null,
          h('strong', null, cancelled ? 'Cancelled' : 'No page was written'),
          h('div.small', null, job.error || `The run ended with status ${job.status}.`),
        ),
      ),
      log,
    );
  }
}
