// Elbit Systems. elbitsystems.com/careers returns "Access denied" even to
// browsers and points to elbitsystemscareer.com, whose job search loads one
// public JSON file with every open job:
//   https://elbitsystemscareer.com/cron/jobs.json
// Job pages: https://elbitsystemscareer.com/job/?jid={jobId}
// Only public fields are kept (the feed also carries recruiter names, which
// we never copy).
import { toIso, cleanTitle, htmlToText } from '../../lib/normalize.js';

export const FEED_URL = 'https://elbitsystemscareer.com/cron/jobs.json';
export const jobUrl = (id) => `https://elbitsystemscareer.com/job/?jid=${id}`;

// The feed cuts some titles mid-word ("Algorithms Student in the fields of Comp").
// Most ads repeat the title in their first lines, so finish it from there:
// complete the cut word, and take the rest of that line when it is short.
export function fullTitle(title, description = '') {
  const i = description.toLowerCase().indexOf(title.toLowerCase());
  if (i < 0) return title;
  const after = description.slice(i + title.length);
  const word = after.match(/^[\p{L}\p{N}]+/u);
  if (!word) return title; // the title ended on a word boundary: not cut
  const rest = after.slice(word[0].length).match(/^[^\n.,;:!?]*/)[0];
  const endsLine = /^[\n.,;:!?]|^$/.test(after.slice(word[0].length + rest.length));
  return (title + word[0] + (endsLine && rest.length <= 50 ? rest : '')).trim();
}

const AREA_HE = { center: 'מרכז', north: 'צפון', south: 'דרום', jerusalem: 'ירושלים' };

export function parse(data) {
  if (!Array.isArray(data)) throw new Error('unexpected Elbit feed');
  return data
    .filter((j) => j && j.jobId && j.jobTitle && (j.status == null || j.status === 1))
    .map((j) => {
      const area = String(j.area || (j.extendedProperties || []).find((p) => p.PropertyName === 'Area')?.Value || '');
      const description = htmlToText(`${j.description || ''}\n${j.requirements || ''}`);
      const location = AREA_HE[area.toLowerCase()] || area || j.locationAddress || '';
      return {
        source_id: String(j.jobId),
        title: fullTitle(cleanTitle(j.jobTitle), description),
        location,
        // No area: ads usually open with the site ("For our site in Holon…"),
        // which run.js uses to guess the region.
        location_extra: location ? '' : description.slice(0, 160),
        country: 'IL',
        url: jobUrl(j.jobId),
        posted_at: toIso(j.openDate || j.updateDate),
        description,
        level_hint: null,
      };
    });
}

export async function fetchJobs(_source, http) {
  return parse(await http.fetchJson(FEED_URL, { robots: true }));
}
