// Lever Postings API: https://github.com/lever/postings-api
// GET https://api.lever.co/v0/postings/{site}?mode=json
import { toIso, cleanTitle } from '../lib/normalize.js';

// Lever has a separate EU region (api.eu.lever.co) — set `region: "eu"` in companies.json.
export const apiUrl = (site, region = '') =>
  `https://api.${region === 'eu' ? 'eu.' : ''}lever.co/v0/postings/${encodeURIComponent(site)}?mode=json`;

function levelHint(commitment = '') {
  if (/intern/i.test(commitment)) return 'intern';
  if (/student/i.test(commitment)) return 'student';
  return null;
}

export function parse(data) {
  if (!Array.isArray(data)) throw new Error('unexpected Lever response');
  return data.map((p) => {
    const c = p.categories || {};
    const all = c.allLocations || [];
    return {
      source_id: String(p.id),
      title: cleanTitle(p.text),
      location: c.location || all[0] || '',
      location_extra: all.join(' | '),
      country: p.country || null,
      url: p.hostedUrl,
      posted_at: toIso(p.createdAt),
      description: String(p.descriptionPlain || '').slice(0, 4000),
      level_hint: levelHint(c.commitment),
      remote: p.workplaceType === 'remote',
      department: [c.department, c.team].filter(Boolean).join(' / '),
    };
  });
}

export async function fetchJobs(source, http) {
  return parse(await http.fetchJson(apiUrl(source.site, source.region)), source);
}
