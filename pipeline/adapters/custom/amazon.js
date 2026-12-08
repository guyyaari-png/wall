// Amazon in Israel (AWS, Annapurna Labs, Prime Video …). amazon.jobs serves its
// search results as JSON to its own search page:
//   https://www.amazon.jobs/en/search.json?normalized_country_code[]=ISR&result_limit=100&offset=N&sort=recent
// robots.txt only disallows /internal paths. Job pages: https://www.amazon.jobs{job_path}
// Fields used: id_icims, title, normalized_location, posted_date ("November 30, 2026"),
// basic_qualifications, description_short, job_category, is_intern, university_job.
import { toIso, cleanTitle, htmlToText } from '../../lib/normalize.js';

const PAGE = 100;
const MAX_PAGES = 10;
export const searchUrl = (offset = 0) =>
  `https://www.amazon.jobs/en/search.json?normalized_country_code[]=ISR&result_limit=${PAGE}&offset=${offset}&sort=recent`;

export function parse(data) {
  if (!data || !Array.isArray(data.jobs)) throw new Error('unexpected Amazon response');
  return data.jobs
    .filter((j) => j && j.title && (j.id_icims || j.id))
    .map((j) => ({
      source_id: String(j.id_icims || j.id),
      title: cleanTitle(j.title),
      location: String(j.normalized_location || j.location || '').replace(/,\s*ISR$/, ''),
      country: 'IL',
      url: `https://www.amazon.jobs${j.job_path || ''}`,
      posted_at: toIso(j.posted_date),
      description: htmlToText(`${j.basic_qualifications || ''}\n${j.description_short || ''}`),
      level_hint: j.is_intern ? 'intern' : null,
      department: [j.job_category, j.job_family].filter(Boolean).join(' / '),
    }));
}

export async function fetchJobs(_source, http) {
  const out = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const data = await http.fetchJson(searchUrl(page * PAGE), { robots: true });
    const jobs = parse(data);
    out.push(...jobs);
    if (jobs.length < PAGE || out.length >= (data.hits ?? 0)) break;
  }
  return out;
}
