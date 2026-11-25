// Strauss Group careers site (WordPress). Every open job, with its
// description, is rendered server-side on one page:
//   https://www.strauss-group.co.il/career/jobs/
// Each job is a <div class="jobs_list_order_wrap" data-id="…"> with an <h2>
// title, ".location .det_item" region and a "תאריך פרסום" (dd.mm.yyyy) field.
import * as cheerio from 'cheerio';
import { toIso, cleanTitle, htmlToText } from '../../lib/normalize.js';

export const LIST_URL = 'https://www.strauss-group.co.il/career/jobs/';
export const jobUrl = (id) => `https://www.strauss-group.co.il/career/jobs/?jobid=${id}`;

export function parse(html) {
  const $ = cheerio.load(html);
  const jobs = [];
  $('.jobs_list_order_wrap[data-id]').each((_, el) => {
    const $el = $(el);
    const id = String($el.attr('data-id') || '').trim();
    const title = cleanTitle($el.find('.jobs_list_order_title h2').first().text() || $el.find('h2').first().text());
    if (!id || !title) return;
    let posted = null;
    $el.find('.details_item').each((__, d) => {
      const txt = $(d).text();
      if (/תאריך פרסום/.test(txt)) posted = $(d).find('.det_item').text().trim();
    });
    jobs.push({
      source_id: id,
      title,
      location: $el.find('.details_item.location .det_item').first().text().trim(),
      country: 'IL',
      url: jobUrl(id),
      posted_at: toIso(posted),
      description: htmlToText($el.find('.jobs_list_order_desc').html() || ''),
      level_hint: null,
      department: $el.find('.details_item.business_unit .det_item').first().text().trim(),
    });
  });
  return jobs;
}

export async function fetchJobs(_source, http) {
  const jobs = parse(await http.fetchText(LIST_URL, { robots: true }));
  if (!jobs.length) throw new Error('no jobs found in page (layout changed?)');
  return jobs;
}
