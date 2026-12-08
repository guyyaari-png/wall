// Israel's open-data portal (data.gov.il, CKAN). Some public bodies publish their
// job notices there as a table. One source = one resource id plus a field mapping:
//   "source": {
//     "type": "datagov",
//     "resource": "1afa2973-2d77-480b-855f-7703f94a783c",
//     "fields": { "title": "שם מכרז", "id": "מספר מכרז", "deadline": "תאריך אחרון להגשה",
//                 "updated": "תאריך עדכון", "url": "URL" },
//     "location": "באר שבע"
//   }
// API: https://data.gov.il/api/3/action/datastore_search?resource_id=…&limit=…&offset=…
// Rows whose deadline has passed are dropped (the tables keep years of history).
//
// Status: no company uses this yet. data.gov.il's robots.txt disallows /api/ and the
// file downloads (e.data.gov.il) answer scripts with 403, so we read the publishers'
// own pages instead (see custom/beersheva.js). Kept, with tests, in case the portal
// confirms that automated API use is welcome.
import { toIso, cleanTitle } from '../lib/normalize.js';

const PAGE = 500;
const MAX_PAGES = 20;

export const apiUrl = (resource, offset = 0) =>
  `https://data.gov.il/api/3/action/datastore_search?resource_id=${encodeURIComponent(resource)}&limit=${PAGE}&offset=${offset}`;

// "10/12/2026 16:00:00" or "2026-12-10 16:00:00" -> Date (Israel local time is close enough for a day check)
export function parseDate(value) {
  const s = String(value || '').trim();
  const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (dmy) return new Date(Date.UTC(+dmy[3], +dmy[2] - 1, +dmy[1], +(dmy[4] || 23), +(dmy[5] || 59)));
  const d = new Date(s.replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function parse(data, source, now = new Date()) {
  const records = data?.result?.records;
  if (!Array.isArray(records)) throw new Error('unexpected data.gov.il response');
  const f = source.fields || {};
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const out = [];
  for (const r of records) {
    const title = cleanTitle(r[f.title] || '');
    if (!title) continue;
    const deadline = f.deadline ? parseDate(r[f.deadline]) : null;
    if (f.deadline && (!deadline || deadline < today)) continue; // closed or undated
    // Tables often store http:// links; public bodies' sites serve the same pages over https.
    const url = String(r[f.url] || source.list_url || '').trim().replace(/^http:\/\//i, 'https://');
    if (!/^https?:\/\//i.test(url)) continue;
    const updated = f.updated ? parseDate(r[f.updated]) : null;
    out.push({
      source_id: String(r[f.id] || r._id),
      title,
      location: source.location || '',
      country: 'IL',
      url,
      posted_at: updated ? toIso(updated.toISOString()) : null,
      description: '',
      level_hint: null,
      department: source.department || '',
    });
  }
  return out;
}

export async function fetchJobs(source, http) {
  const all = new Map();
  for (let page = 0; page < MAX_PAGES; page++) {
    const data = await http.fetchJson(apiUrl(source.resource, page * PAGE));
    for (const j of parse(data, source)) all.set(j.source_id, j);
    const total = data?.result?.total ?? 0;
    if ((page + 1) * PAGE >= total || !(data?.result?.records || []).length) break;
  }
  return [...all.values()];
}
