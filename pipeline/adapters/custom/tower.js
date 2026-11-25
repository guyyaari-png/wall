// Tower Semiconductor careers site (WordPress over SuccessFactors). The search
// page renders every job server-side in one table:
//   https://careers.towersemi.com/search-result/?q=&category=&location=
// Rows: <tr data-job_id="…"> with the title link and "City, ISR" location.
// robots.txt asks for Crawl-delay: 10, which lib/http.js honours.
import * as cheerio from 'cheerio';
import { cleanTitle } from '../../lib/normalize.js';

const BASE = 'https://careers.towersemi.com';
export const LIST_URL = `${BASE}/search-result/?q=&category=&location=`;

export function parse(html) {
  const $ = cheerio.load(html);
  const jobs = [];
  $('tr[data-job_id]').each((_, el) => {
    const $el = $(el);
    const id = String($el.attr('data-job_id') || '').trim();
    const a = $el.find('.job-title-cell a').first();
    const location = $el.find('.location-cell span').first().text().replace(/\s+/g, ' ').trim();
    if (!id || !a.length || !/\bISR\b|israel/i.test(location)) return; // Israel only
    jobs.push({
      source_id: id,
      title: cleanTitle(a.text()),
      location: location.replace(/,\s*ISR\b/i, ''),
      country: 'IL',
      url: new URL(a.attr('href') || `/job-description/?job_id=${id}`, BASE).toString(),
      posted_at: null,
      description: '',
      level_hint: null,
    });
  });
  return jobs;
}

export async function fetchJobs(_source, http) {
  const html = await http.fetchText(LIST_URL, { robots: true });
  const jobs = parse(html);
  if (!jobs.length && !/positions found/.test(html)) throw new Error('job table not found (layout changed?)');
  return jobs;
}
