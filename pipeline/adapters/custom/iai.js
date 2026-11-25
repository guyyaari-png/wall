// Israel Aerospace Industries. jobs.iai.co.il (WordPress) loads every open
// job from one static JSON file:
//   https://jobs.iai.co.il/wp-content/themes/tyco-wp/assets/json/jobs.json
// Fields: id, tl (title), ct (city), tp (job type, "משרת סטודנט" for student
// jobs), dc (description). Job pages: https://jobs.iai.co.il/job/{id}
import { cleanTitle } from '../../lib/normalize.js';

export const FEED_URL = 'https://jobs.iai.co.il/wp-content/themes/tyco-wp/assets/json/jobs.json';
export const jobUrl = (id) => `https://jobs.iai.co.il/job/${id}`;

export function parse(data) {
  if (!Array.isArray(data)) throw new Error('unexpected IAI feed');
  return data
    .filter((j) => j && j.id && j.tl)
    .map((j) => ({
      source_id: String(j.id),
      title: cleanTitle(j.tl),
      location: String(j.ct || '').trim(),
      country: 'IL',
      url: jobUrl(j.id),
      posted_at: null, // the feed has no dates
      description: String(j.dc || '').slice(0, 4000),
      level_hint: /סטודנט/.test(j.tp || '') ? 'student' : null,
      department: String(j.jc || ''),
    }));
}

export async function fetchJobs(_source, http) {
  return parse(await http.fetchJson(FEED_URL, { robots: true }));
}
