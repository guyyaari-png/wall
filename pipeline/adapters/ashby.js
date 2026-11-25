// Ashby public job board API:
// GET https://api.ashbyhq.com/posting-api/job-board/{board}
import { toIso, cleanTitle } from '../lib/normalize.js';

export const apiUrl = (board) => `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(board)}`;

function country(addr) {
  const c = addr?.postalAddress?.addressCountry || '';
  if (/^israel$/i.test(c) || /^il$/i.test(c)) return 'IL';
  return c || null;
}

export function parse(data) {
  return (data?.jobs || [])
    .filter((j) => j.isListed !== false)
    .map((j) => {
      const secondary = (j.secondaryLocations || []).map((s) => s.location).filter(Boolean);
      const countries = [country(j.address), ...(j.secondaryLocations || []).map((s) => country(s.address))].filter(Boolean);
      // When Israel is only a secondary location, show the Israeli one.
      const ilSecondary = country(j.address) === 'IL' ? null : (j.secondaryLocations || []).find((s) => country(s.address) === 'IL');
      return {
        source_id: String(j.id),
        title: cleanTitle(j.title),
        location: ilSecondary?.location || j.location || '',
        location_extra: secondary.join(' | '),
        // If any listed location is in Israel, treat the job as Israeli.
        country: countries.includes('IL') ? 'IL' : countries[0] || null,
        url: j.jobUrl,
        posted_at: toIso(j.publishedAt),
        description: String(j.descriptionPlain || '').slice(0, 4000),
        level_hint: /intern/i.test(j.employmentType || '') ? 'intern' : null,
        remote: !!j.isRemote,
        department: [j.department, j.team].filter(Boolean).join(' / '),
      };
    });
}

export async function fetchJobs(source, http) {
  return parse(await http.fetchJson(apiUrl(source.board)), source);
}
