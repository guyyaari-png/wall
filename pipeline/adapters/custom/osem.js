// Osem-Nestlé. osem-nestle.co.il/career/open-positions blocks non-browser
// clients (Akamai 403), but its listings come from Nestlé's SuccessFactors
// career site, which serves plain HTML search results:
//   https://jobdetails.nestle.com/search/?q=&locationsearch=Israel&locale=en_US&startrow=N
// Rows are <tr class="data-row"> with a.jobTitle-link, span.jobLocation
// ("Qiryat Gat, IL, 8213508") and span.jobDate ("Nov 5, 2026"). 10 per page.
import * as cheerio from 'cheerio';
import { toIso, cleanTitle } from '../../lib/normalize.js';

const BASE = 'https://jobdetails.nestle.com';
const PAGE = 10;
const MAX_PAGES = 30;

export const searchUrl = (startrow = 0) =>
  `${BASE}/search/?q=&locationsearch=Israel&locale=en_US&startrow=${startrow}`;

export function parse(html) {
  const $ = cheerio.load(html);
  const jobs = [];
  $('tr.data-row').each((_, el) => {
    const $el = $(el);
    const a = $el.find('a.jobTitle-link').first();
    const href = a.attr('href') || '';
    const id = (href.match(/\/(\d+)\/?$/) || [])[1];
    const location = $el.find('span.jobLocation').first().text().replace(/\s+/g, ' ').trim();
    if (!id || !/,\s*IL\b/.test(location)) return; // Israel only
    const date = $el.find('span.jobDate').first().text().trim() || $el.find('.jobDate').last().text().trim();
    jobs.push({
      source_id: id,
      title: cleanTitle(a.text()),
      location: location.replace(/,\s*IL\b.*$/, ''),
      country: 'IL',
      url: new URL(href, BASE).toString(),
      posted_at: toIso(date),
      description: '',
      level_hint: null,
    });
  });
  const label = $('.paginationLabel').first().text();
  const total = Number((label.match(/(?:of|מתוך)\s*(\d+)/) || [])[1] || 0);
  return { jobs, total };
}

export async function fetchJobs(_source, http) {
  const all = new Map();
  let total = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    const { jobs, total: t } = parse(await http.fetchText(searchUrl(page * PAGE), { robots: true }));
    total = t || total;
    for (const j of jobs) all.set(j.source_id, j);
    if (!jobs.length || (page + 1) * PAGE >= total) break;
  }
  if (!all.size) throw new Error('no jobs found (layout changed?)');
  return [...all.values()];
}
