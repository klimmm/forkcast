import { fill, h } from '../ui.js';
import { openFreshSquad, plain, solve } from './api.js';

export async function buildFreshSquad(lookahead, signal, fresh = false) {
  const result = await solve({ entry: null, purpose: 'fresh', values: { lookahead, fresh } }, { signal });
  if (signal?.aborted || result.state === 'superseded') return null;
  if (!result.road || !result.key) {
    throw new Error(result.error?.plain || 'The fresh squad could not be built.');
  }
  return openFreshSquad(result.key, signal);
}

/** Build a seed, then enter through the same loader as a connected team. */
export function freshSquad(back, enter, lookahead, fresh = false) {
  const body = h('div.m-prog');
  let controller;
  const backButton = h(
    'button.m-where',
    {
      type: 'button',
      onClick: () => {
        controller?.abort();
        back();
      },
    },
    'Back to team search',
  );
  const root = h('section', null, backButton, h('div.m-wordmark', null, h('h1', null, 'Fresh squad')), body);

  function failed(message) {
    fill(
      body,
      h('p.m-err', { role: 'alert' }, message),
      h('button.m-secondary', { type: 'button', onClick: load }, 'Retry'),
    );
  }

  async function load() {
    backButton.disabled = false;
    controller = new AbortController();
    const { signal } = controller;
    fill(body, h('p', { role: 'status' }, 'Building your squad…'));
    try {
      const built = await buildFreshSquad(lookahead, signal, fresh);
      if (built && !signal.aborted) {
        backButton.disabled = true;
        await enter(built.entry);
      }
    } catch (error) {
      backButton.disabled = false;
      if (!signal.aborted) failed(plain(error));
    }
  }

  void load();
  return root;
}
