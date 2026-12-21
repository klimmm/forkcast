// Mobile HTTP transport, browser identity, and connection status.

import { ApiError, qs } from '../api.js';

// ---------------------------------------------------------------- storage (try/catch: private mode, quota)

const CLIENT_KEY = 'fc:client';
const CLIENT_ID = /^[0-9a-f]{32}$/;

/** This computer's own host names. */
export const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

const page = globalThis.location;
const preview = LOOPBACK.has(page?.hostname ?? '') ? new URLSearchParams(page.search).get('draftPreview') : null;
// Keep the imported seed, saved plan, and offline snapshot under a separate client for this preview.
const storagePrefix = preview && CLIENT_ID.test(preview) ? `fc:draft:${preview}:` : '';
const storage = () => (storagePrefix ? sessionStorage : localStorage);

export const local = {
  get(k) {
    try {
      return storage().getItem(storagePrefix + k);
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      if (v == null) storage().removeItem(storagePrefix + k);
      else storage().setItem(storagePrefix + k, v);
      return true;
    } catch {
      return false;
    }
  },
  json(k) {
    try {
      return JSON.parse(local.get(k));
    } catch {
      return null;
    }
  },
  /** Keys starting with `prefix` (app.js signOut clears one team's). */
  keys(prefix = '') {
    try {
      const store = storage();
      return Array.from({ length: store.length }, (_, i) => store.key(i)).flatMap((key) =>
        key?.startsWith(storagePrefix + prefix) ? [key.slice(storagePrefix.length)] : [],
      );
    } catch {
      return [];
    }
  },
};

const SCALE_KEY = 'fc:forecast-scaling';
export const scalingOn = () => local.get(SCALE_KEY) === '1';
export const setScaling = (on) => local.set(SCALE_KEY, on ? '1' : '0');

// ---------------------------------------------------------------- who is asking

let clientMemo = null; // without storage the id lasts as long as the page

/** The anonymous client id: 128 random bits as hex, stored under fc:client. */
export function clientId() {
  const kept = local.get(CLIENT_KEY);
  if (kept && CLIENT_ID.test(kept)) return kept;
  if (!clientMemo) {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes); // works outside a secure context (plain-HTTP LAN), unlike randomUUID
    clientMemo = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  local.set(CLIENT_KEY, clientMemo);
  return clientMemo;
}

/** A front end's release name as the server reports it ("v1.3.1"), else null (the tree's own, unreleased). */
export const releaseName = (v) => (typeof v === 'string' && /^v\d+(\.\d+)*$/.test(v) ? v : null);

/** The release the server serves now (X-Forkcast-Release on every reply, read off a HEAD of the page): null for the
 *  tree's own front end, undefined when the server doesn't answer within RELEASE_TIMEOUT_MS. */
export async function servedRelease() {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), RELEASE_TIMEOUT_MS);
  try {
    const r = await fetch('/m/', { method: 'HEAD', cache: 'no-store', signal: stop.signal });
    return releaseName(r.headers.get('X-Forkcast-Release'));
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}
const RELEASE_TIMEOUT_MS = 3000;

/** The release the last bundle reply named (its X-Forkcast-Release, as servedRelease's: server.py sends it on every
 *  reply), so a page open needs no HEAD for it (owner, 2026-11-12, "why these needed separate requests"): null for
 *  the tree's own front end, undefined before one answered. Only the bundle's: a kept reply (the browser's cache, the
 *  Render forwarder's KEPT) names the release it was kept under. */
let heard;
export const heardRelease = () => heard;

export const TIMEOUT_MS = 10000;

function fail(code, message, { status = 0, detail = '', path = '', retryAfter = null } = {}) {
  return Object.assign(new ApiError(message, { status, detail, path, retryAfter }), { code });
}

/** One /api call → its unwrapped `data`. query drops null/''/false (qs); body is sent as JSON. cache: the browser's
 *  (fetch's own), 'no-store' unless the reply is one kept for ever (getAllCards). hear: its
 *  release noted (heardRelease). */
export async function request(
  method,
  path,
  {
    query,
    body,
    timeout = TIMEOUT_MS,
    signal,
    cache = 'no-store',
    hear = false,
  } = /** @type {{query?: Record<string, unknown>, body?: unknown, timeout?: number, signal?: AbortSignal, cache?: RequestCache, hear?: boolean}} */ ({}),
) {
  const headers = { Accept: 'application/json', 'X-Forkcast-Client': clientId() };
  /** @type {RequestInit} */
  const init = { method, headers, cache };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, timeout);
  const forward = () => ctrl.abort();
  if (signal?.aborted) ctrl.abort();
  signal?.addEventListener('abort', forward, { once: true });
  init.signal = ctrl.signal;
  let res, text;
  try {
    const pointsRequest = /^\/api\/m\/(bundle|seeds|solve)(?:\/|$)/.test(path);
    res = await fetch(path + qs(pointsRequest && !scalingOn() ? { ...query, raw: 1 } : query), init);
    text = await res.text();
  } catch (e) {
    if (signal?.aborted) throw fail('aborted', 'Cancelled', { path });
    throw timedOut
      ? fail('timeout', BUSY, { detail: `no answer in ${timeout / 1000} s`, path })
      : fail('unreachable', UNREACHABLE, { detail: String(e), path });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', forward);
  }
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    throw fail('http', `${method} ${path} returned HTTP ${res.status} that is not JSON`, {
      status: res.status,
      detail: text.slice(0, 500),
      path,
    });
  }
  if (!res.ok || payload?.ok !== true) {
    throw fail('http', payload?.error || `${method} ${path} failed with HTTP ${res.status}`, {
      status: res.status,
      detail: payload?.detail || '',
      path,
      retryAfter: payload?.retry_after ?? null,
    });
  }
  if (hear) heard = releaseName(res.headers.get('X-Forkcast-Release'));
  return payload.data;
}

export const get = (path, query, opts) => request('GET', path, { ...opts, query });
export const post = (path, body, opts) => request('POST', path, { ...opts, body: body ?? {} });

// ---------------------------------------------------------------- copy

// the server away says so plainly; nothing claims "your plan is unchanged" (a new user has none)
const UNREACHABLE = "Forkcast can't reach its server. Try again in a minute.";
const BUSY = 'Busy right now. Try again in a minute.'; // ACCESS_V2 quotas: the server's 429
/** Any other error: one human sentence; the technical message goes to the console. */
const SERVER_ERROR = "Something went wrong on Forkcast's side. Try again in a minute.";
/** The answers that mean Forkcast's server can't serve right now (no answer, a timeout, or a 503 / 504 from in front of
 *  it): the app is off line until one works (app.js loader); its copy is UNREACHABLE. */
export const isDown = (err) =>
  !!err && (err.code === 'unreachable' || err.code === 'timeout' || err.status === 503 || err.status === 504);
/** An isDown failure turns the app off line only after another just before it (misses) or after an ordinary call's
 *  whole wait without an answer (TIMEOUT_MS, 10 s): one lost request keeps the last good state (no banner, edits on)
 *  until the loader's next try. */
export const offlineNow = (misses, waitedMs) => misses >= 1 || waitedMs >= TIMEOUT_MS;

/** The one-line copy for an error (§5.1 Connect errors, §7.9). */
export function plain(err, { entry } = /** @type {{entry?: number|string}} */ ({})) {
  if (!err) return '';
  // a server that answers slowly is busy, not away: a request that ran out of time, or a 504 in front of it; still off
  // line by offlineNow's rule (isDown)
  if (err.code === 'timeout' || err.status === 504) return BUSY;
  if (isDown(err)) return UNREACHABLE;
  if (err.status === 429) return BUSY;
  if (err.status === 404 && entry != null && /entry/i.test(err.message || ''))
    return `No FPL team with ID ${entry}. Check the number in your FPL web address.`;
  if (err.status === 502) return "FPL didn't answer. Try again in a minute.";
  console.warn('Forkcast:', err.message || String(err), err.detail || '');
  return SERVER_ERROR;
}
