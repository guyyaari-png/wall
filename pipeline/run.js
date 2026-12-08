#!/usr/bin/env node
// Builds ../data/ for the Wall site:
//   data/jobs.json       { updated_at, jobs: [...] }   student / intern / junior jobs in Israel
//   data/meta.json       { updated_at, totals, companies: { id: { count, error, source_type, ... } } }
//   data/companies.json  public company fields
//   data/sectors.json    sector ids, Hebrew names, icons
//
// Usage: node pipeline/run.js [--only id,id] [--try-readers] [--dry-run]
//   --try-readers  also try custom readers of link-only companies (e.g. Rafael)
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { http } from './lib/http.js';
import { regionFor, isIsrael } from './lib/normalize.js';
import { classify } from './classify.js';
import { jobTags, minYears } from './lib/tags.js';
import { roleFor, ROLES } from './roles.js';
import { adapterFor } from './adapters/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.resolve(HERE, '..', 'data');
const CONCURRENCY = 4; // companies in parallel; each host still gets one request at a time

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

async function writeJson(file, value) {
  const tmp = file + '.tmp';
  await writeFile(tmp, JSON.stringify(value, null, 2) + '\n');
  await rename(tmp, file);
}

/** Turns an adapter's raw job into the public job shape, or null to drop it. */
export function normalizeJob(raw, company, { now, firstSeen }) {
  if (!raw || !raw.title || !raw.url) return null;
  const locText = [raw.location, raw.location_extra].filter(Boolean).join(' | ');
  if (!isIsrael({ location: locText, country: raw.country })) return null;
  const level = classify(raw.title, raw.description, raw.level_hint);
  if (!level) return null;
  // A "junior" ad that asks for 3+ years is not entry level (LinkedIn's most
  // common complaint). Student and intern jobs keep their own rules.
  const years = minYears(raw.description);
  if (level === 'junior' && years != null && years >= 3) return null;
  // Students and interns are not hired for 2+ years of experience: such a number is
  // a misread (years of study, the team's experience), so it is not shown.
  const shownYears = level !== 'junior' && years != null && years >= 2 ? null : years;
  const id = `${company.id}:${raw.source_id}`;
  let region = regionFor(raw.location);
  if (region === 'other') region = regionFor(raw.location_extra);
  if (region === 'other' && raw.remote) region = 'remote';
  return {
    id,
    company_id: company.id,
    title: raw.title,
    location: raw.location || '',
    region,
    level,
    role: roleFor(raw.title, raw.department),
    url: raw.url,
    posted_at: raw.posted_at || null,
    first_seen_at: firstSeen.get(id) || now,
    min_years: shownYears,
    tags: jobTags(raw.title, raw.description, { level, remote: raw.remote }),
  };
}

/** Same company, same title, same place = one job (agencies and ATSs repost). */
export function dedupeJobs(jobs) {
  const byKey = new Map();
  for (const j of jobs) {
    const key = [j.company_id, j.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), j.region, (j.location || '').toLowerCase()].join('|');
    const prev = byKey.get(key);
    if (!prev || (j.first_seen_at || '') < (prev.first_seen_at || '')) byKey.set(key, j);
  }
  return [...byKey.values()];
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

async function main() {
  const companies = JSON.parse(await readFile(path.join(HERE, 'companies.json'), 'utf8'));
  const sectors = JSON.parse(await readFile(path.join(HERE, 'sectors.json'), 'utf8'));
  const sectorIds = new Set(sectors.map((s) => s.id));
  for (const c of companies) {
    if (!sectorIds.has(c.sector)) throw new Error(`company ${c.id}: unknown sector ${c.sector}`);
  }

  const only = opt('--only')?.split(',').map((s) => s.trim());
  const tryReaders = flag('--try-readers');
  const dryRun = flag('--dry-run');
  const selected = only ? companies.filter((c) => only.includes(c.id)) : companies;

  const prev = await readJson(path.join(DATA, 'jobs.json'), { jobs: [] });
  const prevMeta = await readJson(path.join(DATA, 'meta.json'), { companies: {} });
  const firstSeen = new Map((prev.jobs || []).map((j) => [j.id, j.first_seen_at]));
  const prevByCompany = new Map();
  for (const j of prev.jobs || []) {
    if (!prevByCompany.has(j.company_id)) prevByCompany.set(j.company_id, []);
    prevByCompany.get(j.company_id).push(j);
  }

  const now = new Date().toISOString();
  const meta = { updated_at: now, totals: {}, companies: {} };

  const results = await mapLimit(selected, CONCURRENCY, async (company) => {
    const source_type = company.source?.type || 'link';
    const adapter = adapterFor(company.source, { tryReaders });
    if (!adapter) {
      meta.companies[company.id] = { count: 0, error: null, source_type, fetched: 0 };
      return [];
    }
    const started = Date.now();
    try {
      const raw = await adapter.fetchJobs(company.source, http);
      const seen = new Set();
      const jobs = [];
      for (const r of raw) {
        const j = normalizeJob(r, company, { now, firstSeen });
        if (j && !seen.has(j.id)) {
          seen.add(j.id);
          jobs.push(j);
        }
      }
      const unique = dedupeJobs(jobs);
      jobs.length = 0;
      jobs.push(...unique);
      meta.companies[company.id] = {
        count: jobs.length,
        error: null,
        source_type,
        fetched: raw.length,
        last_success_at: now,
      };
      console.log(`✓ ${company.id.padEnd(12)} ${String(jobs.length).padStart(3)} kept of ${raw.length}`);
      return jobs;
    } catch (err) {
      // Keep the jobs we had, so one bad run does not empty a company.
      const kept = prevByCompany.get(company.id) || [];
      meta.companies[company.id] = {
        count: kept.length,
        error: String(err.message || err).slice(0, 300),
        source_type,
        fetched: 0,
        stale: kept.length > 0,
        last_success_at: prevMeta.companies?.[company.id]?.last_success_at || null,
      };
      console.log(`✗ ${company.id.padEnd(12)} ${err.message}`);
      return kept;
    }
  });

  let jobs = results.flat();
  if (only) {
    // Partial run: keep everyone else's jobs and meta untouched.
    const keep = (prev.jobs || []).filter((j) => !only.includes(j.company_id));
    jobs = [...keep, ...jobs];
    for (const [id, m] of Object.entries(prevMeta.companies || {})) if (!only.includes(id)) meta.companies[id] ??= m;
  }
  // Jobs that left their company's feed: kept for 30 days so saved/applied
  // jobs can show "closed" instead of silently disappearing (ghost-job fix).
  const liveIds = new Set(jobs.map((j) => j.id));
  const prevClosed = (await readJson(path.join(DATA, 'closed.json'), { jobs: [] })).jobs || [];
  const cutoff = Date.now() - 30 * 864e5;
  const closedMap = new Map(prevClosed.filter((j) => Date.parse(j.closed_at) > cutoff && !liveIds.has(j.id)).map((j) => [j.id, j]));
  for (const j of prev.jobs || []) {
    if (!liveIds.has(j.id) && !closedMap.has(j.id) && !(meta.companies[j.company_id]?.error)) {
      closedMap.set(j.id, { id: j.id, company_id: j.company_id, title: j.title, closed_at: now });
    }
  }
  const closed = [...closedMap.values()];
  jobs.sort((a, b) => (b.posted_at || b.first_seen_at).localeCompare(a.posted_at || a.first_seen_at) || a.id.localeCompare(b.id));

  const byLevel = { student: 0, intern: 0, junior: 0 };
  for (const j of jobs) byLevel[j.level]++;
  const companyMeta = Object.values(meta.companies);
  meta.totals = {
    jobs: jobs.length,
    ...byLevel,
    companies: companies.length,
    automatic: companies.filter((c) => c.source?.type !== 'link').length,
    link_only: companies.filter((c) => c.source?.type === 'link').length,
    errors: companyMeta.filter((m) => m.error).length,
  };

  const publicCompanies = companies.map((c) => ({
    id: c.id,
    name_he: c.name_he,
    name_en: c.name_en,
    sector: c.sector,
    careers_url: c.careers_url,
    source_type: c.source?.type || 'link',
  }));

  console.log(`\n${jobs.length} jobs (${byLevel.student} student, ${byLevel.intern} intern, ${byLevel.junior} junior); ${meta.totals.errors} company errors`);
  if (dryRun) return;

  await mkdir(DATA, { recursive: true });
  await writeJson(path.join(DATA, 'jobs.json'), { updated_at: now, jobs });
  await writeJson(path.join(DATA, 'meta.json'), meta);
  await writeJson(path.join(DATA, 'companies.json'), publicCompanies);
  await writeJson(path.join(DATA, 'sectors.json'), sectors);
  await writeJson(path.join(DATA, 'roles.json'), ROLES);
  await writeJson(path.join(DATA, 'closed.json'), { updated_at: now, jobs: closed });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
