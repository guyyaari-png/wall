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

export function parse(data) {
  if (!Array.isArray(data)) throw new Error('unexpected Comeet response');
  return data.map((p) => {
    const loc = p.location || {};
    const description = (p.details || [])
      .map((d) => `${d.name || ''}\n${htmlToText(d.value || '', 3000)}`)
      .join('\n');
    return {
      source_id: String(p.uid),
      title: cleanTitle(p.name),
      location: [loc.city, loc.name].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', '),
      country: loc.country || null,
      url: p.url_active_page || p.url_comeet_hosted_page,
      posted_at: toIso(p.time_updated),
      description: description.slice(0, 4000),
      level_hint: levelHint(p),
      remote: !!loc.is_remote,
      department: p.department || '',
    };
  });
}

export async function fetchJobs(source, http) {
  return parse(await http.fetchJson(apiUrl(source.uid, source.token)), source);
}
