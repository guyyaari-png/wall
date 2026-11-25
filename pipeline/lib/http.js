// Polite HTTP client for the pipeline.
// - Identifying User-Agent on every request.
// - One request at a time per host, with a minimum gap between requests
//   (raised to the site's Crawl-delay when robots.txt asks for one).
// - Optional robots.txt check (used for custom careers-site readers).
// - Detects bot-protection challenge pages and fails loudly instead of
//   trying to get around them.

const CONTACT = process.env.WALL_CONTACT_URL || process.env.DONE_CONTACT_URL || 'https://github.com';
export const USER_AGENT = `wall-jobs-bot/1.0 (student job board; +${CONTACT})`;
const UA_TOKEN = 'wall-jobs-bot';

const DEFAULT_GAP_MS = Number(process.env.WALL_HOST_GAP_MS ?? 1000);
const TIMEOUT_MS = 30_000;
const MAX_CRAWL_DELAY_MS = 15_000;

const hostQueues = new Map(); // host -> promise chain tail
const hostGap = new Map(); // host -> ms between requests
const hostLast = new Map(); // host -> timestamp of last request end
const robotsCache = new Map(); // origin -> Promise<rules|null>

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class HttpError extends Error {
  constructor(message, { status, url } = {}) {
    super(message);
    this.status = status;
    this.url = url;
  }
}

function runOnHost(host, task) {
  const prev = hostQueues.get(host) || Promise.resolve();
  const next = prev.catch(() => {}).then(async () => {
    const gap = hostGap.get(host) ?? DEFAULT_GAP_MS;
    const wait = (hostLast.get(host) ?? 0) + gap - Date.now();
    if (wait > 0) await sleep(wait);
    try {
      return await task();
    } finally {
      hostLast.set(host, Date.now());
    }
  });
  hostQueues.set(host, next);
  return next;
}

export function detectChallenge(status, body = '') {
  const head = body.slice(0, 4000);
  if (status === 247 || /winsocks\(\)|rbzns/.test(head)) return 'Reblaze bot challenge';
  if (/_Incapsula_Resource/.test(head)) return 'Incapsula bot challenge';
  if (/cf-chl|challenge-platform\/h\/[a-z]\/orchestrate|Just a moment\.\.\./.test(head)) return 'Cloudflare bot challenge';
  if (/Access Denied[\s\S]{0,400}errors\.edgesuite\.net/.test(head)) return 'Akamai access denied';
  return null;
}

async function rawFetch(url, { method = 'GET', headers = {}, body } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method,
      body,
      redirect: 'follow',
      signal: ctrl.signal,
      headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'he-IL,he;q=0.9,en;q=0.8', ...headers },
    });
    const text = await res.text();
    return { status: res.status, ok: res.ok, text, url: res.url };
  } catch (err) {
    throw new HttpError(`network error: ${err.name === 'AbortError' ? 'timeout' : err.message}`, { url });
  } finally {
    clearTimeout(timer);
  }
}

// ---------- robots.txt ----------

export function parseRobots(text, agent = UA_TOKEN) {
  const groups = [];
  let current = null;
  let lastWasAgent = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*/, '').trim();
    if (!line) continue;
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === 'user-agent') {
      if (!lastWasAgent || !current) {
        current = { agents: [], rules: [], crawlDelay: null };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (key === 'allow' || key === 'disallow') {
      if (value) current.rules.push({ allow: key === 'allow', path: value });
    } else if (key === 'crawl-delay') {
      const n = Number(value);
      if (Number.isFinite(n)) current.crawlDelay = n;
    }
  }
  const a = agent.toLowerCase();
  const own = groups.filter((g) => g.agents.some((x) => x !== '*' && a.includes(x)));
  const chosen = own.length ? own : groups.filter((g) => g.agents.includes('*'));
  return {
    rules: chosen.flatMap((g) => g.rules),
    crawlDelay: chosen.map((g) => g.crawlDelay).find((d) => d != null) ?? null,
  };
}

function ruleMatches(rulePath, path) {
  const anchored = rulePath.endsWith('$');
  const pattern = rulePath
    .replace(/\$$/, '')
    .split('*')
    .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp('^' + pattern + (anchored ? '$' : '')).test(path);
}

export function robotsAllows(robots, pathWithQuery) {
  if (!robots) return true;
  let best = null;
  for (const r of robots.rules) {
    if (!ruleMatches(r.path, pathWithQuery)) continue;
    // Longest match wins; on a tie, Allow wins (RFC 9309).
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
  }
  return best ? best.allow : true;
}

async function getRobots(origin) {
  if (!robotsCache.has(origin)) {
    robotsCache.set(
      origin,
      (async () => {
        const host = new URL(origin).host;
        const res = await runOnHost(host, () => rawFetch(origin + '/robots.txt', { headers: { Accept: 'text/plain' } }));
        const challenge = detectChallenge(res.status, res.text);
        if (challenge) throw new HttpError(`${challenge} on robots.txt (not bypassed)`, { status: res.status, url: origin });
        if (res.status >= 400 && res.status < 500) return null; // no robots.txt -> everything allowed
        if (!res.ok) throw new HttpError(`robots.txt HTTP ${res.status}`, { status: res.status, url: origin });
        const robots = parseRobots(res.text);
        if (robots.crawlDelay) {
          hostGap.set(host, Math.min(MAX_CRAWL_DELAY_MS, Math.max(DEFAULT_GAP_MS, robots.crawlDelay * 1000)));
        }
        return robots;
      })(),
    );
  }
  return robotsCache.get(origin);
}

// ---------- public API ----------

/**
 * Fetch a URL politely. Options:
 *  - robots: true to check robots.txt first (custom readers)
 *  - method, headers, body
 * Returns the response body as text. Throws HttpError on failure.
 */
export async function fetchText(url, opts = {}) {
  const u = new URL(url);
  if (opts.robots) {
    const robots = await getRobots(u.origin);
    if (!robotsAllows(robots, u.pathname + u.search)) {
      throw new HttpError(`blocked by robots.txt: ${u.pathname}`, { url });
    }
  }
  let attempt = 0;
  for (;;) {
    const res = await runOnHost(u.host, () => rawFetch(url, opts));
    const challenge = detectChallenge(res.status, res.text);
    if (challenge) throw new HttpError(`${challenge} (not bypassed)`, { status: res.status, url });
    if (res.ok) return res.text;
    const retryable = res.status === 429 || res.status >= 500;
    if (retryable && attempt < 1) {
      attempt++;
      await sleep(5000);
      continue;
    }
    throw new HttpError(`HTTP ${res.status}`, { status: res.status, url });
  }
}

export async function fetchJson(url, opts = {}) {
  const text = await fetchText(url, { ...opts, headers: { Accept: 'application/json', ...(opts.headers || {}) } });
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(`invalid JSON (${text.slice(0, 60).replace(/\s+/g, ' ')}…)`, { url });
  }
}

export const http = { fetchText, fetchJson };
