// Ness Technologies Israel. The careers app at ness-tech.co.il/careers/ loads
// its jobs from a JSON API on the same site:
//   https://www.ness-tech.co.il/careers/api/Careers/GetOrderDetailsList?profId=&areasId=&freeText=&isHot=&rows=1000
//   -> { allOrderDetailsList: [ { index, title, posLocation, posDescription, lastUpdated, ... } ], getTotalCount }
// Each job has its own page in the careers app, /careers/job/<index> (the app's
// "job/:id" route, which loads GetOrderDetails?orderId=<index>). The feed also carries recruiter names
// and emails (rakazName, rakazEmail), which we never copy.
import { toIso, cleanTitle, htmlToText } from '../../lib/normalize.js';

export const CAREERS_URL = 'https://www.ness-tech.co.il/careers/';
export const jobUrl = (index) => `${CAREERS_URL}job/${encodeURIComponent(String(index))}`;
export const FEED_URL =
  'https://www.ness-tech.co.il/careers/api/Careers/GetOrderDetailsList?profId=&areasId=&freeText=&isHot=&rows=1000';

// "אזור השרון" -> "השרון" so regionFor() can read it; "חיפה והקריות" stays.
const cleanArea = (s = '') => String(s).replace(/^אזור\s+/, '').trim();

export function parse(data) {
  const list = data?.allOrderDetailsList;
  if (!Array.isArray(list)) throw new Error('unexpected Ness response');
  return list
    .filter((j) => j && j.index && j.title)
    .map((j) => ({
      source_id: String(j.index),
      title: cleanTitle(j.title),
      location: cleanArea(j.posLocation),
      country: 'IL',
      url: jobUrl(j.index),
      posted_at: toIso(j.lastUpdated),
      description: htmlToText(j.posDescription || ''),
      level_hint: null,
      department: [j.profName, j.subProfName].filter(Boolean).join(' / '),
    }));
}

export async function fetchJobs(_source, http) {
  return parse(await http.fetchJson(FEED_URL, { robots: true }));
}
