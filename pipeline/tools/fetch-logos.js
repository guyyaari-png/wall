// Downloads each company's and school's own site icon into logos/ and writes
// data/logos.json. Logos are served from our own site, so visitors' browsers
// never contact a third-party logo service.
// Usage: node pipeline/tools/fetch-logos.js [--only id,id] [--force]
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as cheerio from 'cheerio';
import { USER_AGENT, fetchText } from '../lib/http.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT_DIR = path.join(ROOT, 'logos');
const MAX_BYTES = 400 * 1024;
const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;
const force = args.includes('--force');

const EXT = { 'image/png': 'png', 'image/svg+xml': 'svg', 'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

// Pick the best icon declared in the page: apple-touch-icon, then the largest "icon".
export function iconCandidates(html, base) {
  const $ = cheerio.load(html);
  const found = [];
  $('link[rel]').each((_, el) => {
    const rel = String($(el).attr('rel') || '').toLowerCase();
    const href = $(el).attr('href');
    if (!href || !/icon/.test(rel)) return;
    const sizes = String($(el).attr('sizes') || '');
    const size = Math.max(0, ...sizes.split(/\s+/).map((s) => parseInt(s, 10) || 0));
    const score = (rel.includes('apple-touch-icon') ? 1000 : 0) + (/\.svg(\?|$)/i.test(href) ? 600 : 0) + size;
    try { found.push({ url: new URL(href, base).toString(), score }); } catch { /* bad href */ }
  });
  found.sort((a, b) => b.score - a.score);
  found.push({ url: new URL('/favicon.ico', base).toString(), score: 0 });
  return [...new Map(found.map((f) => [f.url, f])).values()].map((f) => f.url);
}

async function download(url) {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, redirect: 'follow', signal: AbortSignal.timeout(20000) });
  if (!res.ok) return null;
  const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!EXT[type]) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length || buf.length > MAX_BYTES) return null;
  return { buf, ext: EXT[type] };
}

async function exists(p) {
  try { await access(p); return true; } catch { return false; }
}

async function logoFor(kind, id, domain, previous) {
  const key = `${kind}-${id}`;
  if (!force && previous && (await exists(path.join(ROOT, previous)))) return previous;
  for (const host of [domain, `www.${domain}`]) {
    const base = `https://${host}/`;
    let html = '';
    try { html = await fetchText(base, { robots: true }); } catch { continue; }
    for (const url of iconCandidates(html, base)) {
      try {
        const got = await download(url);
        if (!got) continue;
        const rel = `logos/${key}.${got.ext}`;
        await writeFile(path.join(ROOT, rel), got.buf);
        return rel;
      } catch { /* try the next candidate */ }
    }
  }
  return null;
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const domains = JSON.parse(await readFile(path.join(ROOT, 'pipeline', 'logo-domains.json'), 'utf8'));
  const schools = JSON.parse(await readFile(path.join(ROOT, 'pipeline', 'schools.json'), 'utf8'));
  let previous = { companies: {}, schools: {} };
  try { previous = JSON.parse(await readFile(path.join(ROOT, 'data', 'logos.json'), 'utf8')); } catch { /* first run */ }

  const jobs = [
    ...Object.entries(domains).map(([id, domain]) => ['companies', id, domain]),
    ...schools.map((s) => ['schools', s.id, s.domain])
  ].filter(([, id, domain]) => domain && (!only || only.includes(id)));

  const out = { updated_at: new Date().toISOString(), companies: { ...previous.companies }, schools: { ...previous.schools } };
  let ok = 0;
  let i = 0;
  async function worker() {
    while (i < jobs.length) {
      const [kind, id, domain] = jobs[i++];
      const rel = await logoFor(kind === 'companies' ? 'company' : 'school', id, domain, previous[kind] && previous[kind][id]);
      if (rel) { out[kind][id] = rel; ok++; console.log('✓', id, rel); } else console.log('✗', id, domain);
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  await writeFile(path.join(ROOT, 'data', 'logos.json'), JSON.stringify(out, null, 1) + '\n');
  console.log(`\n${ok} of ${jobs.length} logos`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
