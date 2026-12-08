// Comeet Careers API 2.0:
// GET https://www.comeet.co/careers-api/2.0/company/{uid}/positions?token={token}&details=true
// The token is the public careers-website token that companies embed in their
// own careers pages (it is not a secret).
import { htmlToText, toIso, cleanTitle } from '../lib/normalize.js';

export const apiUrl = (uid, token) =>
  `https://www.comeet.co/careers-api/2.0/company/${encodeURIComponent(uid)}/positions?token=${encodeURIComponent(token)}&details=true`;

function levelHint(p) {
  const s = `${p.experience_level || ''} ${p.employment_type || ''}`;
  if (/intern/i.test(s)) return 'intern';
  if (/student/i.test(s)) return 'student';
  if (/entry|junior/i.test(s)) return 'junior';
  return null;
}

// Some companies paste a link copied from an ad; drop its tracking parameters.
export function cleanUrl(url) {
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) {
      if (/^(utm_|hsa_|fbclid$|gclid$|coref$|-)/i.test(k)) u.searchParams.delete(k);
    }
    return u.toString();
  } catch {
    return url;
  }
}

// source.level_hints: false ignores Comeet's own "experience level" field, for
// companies that fill it in wrongly (e.g. "Intern" on office staff and job fairs).
export function parse(data, source = {}) {
  if (!Array.isArray(data)) throw new Error('unexpected Comeet response');
  const pages = {};
  for (const p of data) pages[p.url_active_page] = (pages[p.url_active_page] || 0) + 1;
  // A page shared by several positions is a general careers page, not the job's own.
  const pageOf = (p) => (p.url_active_page && pages[p.url_active_page] === 1 ? p.url_active_page : p.url_comeet_hosted_page || p.url_active_page);
  return data.map((p) => {
    const loc = p.location || {};
    const description = (p.details || [])
      .map((d) => `${d.name || ''}\n${htmlToText(d.value || '', 3000)}`)
      .join('\n');
    return {
      source_id: String(p.uid),
      title: cleanTitle(p.name),
      // City when given; the location "name" is often an office label ("Nanox.vision Israel").
      location: loc.city || loc.name || '',
      country: loc.country || null,
      url: cleanUrl(pageOf(p)),
      posted_at: toIso(p.time_updated),
      description: description.slice(0, 4000),
      level_hint: source.level_hints === false ? null : levelHint(p),
      remote: !!loc.is_remote,
      department: p.department || '',
    };
  });
}

export async function fetchJobs(source, http) {
  return parse(await http.fetchJson(apiUrl(source.uid, source.token)), source);
}
