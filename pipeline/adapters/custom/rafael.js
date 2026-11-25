// Rafael careers site. The search page at career.rafael.co.il/search/ loads
// every job from one JSON endpoint:
//   https://career.rafael.co.il/api/jobs  ->  { status, code, data: [...] }
// data[]: { id, tl: title, ar: [site ids], jt: [job type ids], pr: [fields] }
//   jt 1 = full-time, 2 = student job (משרת סטודנט)
// Job pages: https://career.rafael.co.il/job/{id}
//
// Status: the whole site is behind a Reblaze JavaScript bot challenge
// (HTTP 247 "winsocks") for non-browser clients. lib/http.js reports that as
// an error and we do not try to get around it, so companies.json lists Rafael
// as `type: "link"`. This reader is ready if Rafael ever opens the endpoint.
import { cleanTitle } from '../../lib/normalize.js';

export const FEED_URL = 'https://career.rafael.co.il/api/jobs';
export const jobUrl = (id) => `https://career.rafael.co.il/job/${id}`;

// Site ids from the search page filters (filter-area-N).
export const SITES = {
  1: 'שלוחת ירושלים',
  3: 'אתר ינט - ראשון לציון',
  4: 'תרדיון - גוש שגב',
  5: 'שלוחת באר שבע',
  6: 'גבעתיים',
  7: 'מכון דוד - קריות',
  8: 'מכון לשם - גוש שגב',
  9: "שלוחת תל אביב (רח' הארבעה)",
  10: 'שדמה - מצפה רמון',
  11: 'שלוחת שלומי',
  12: 'העוגן - תל השומר',
  13: 'שלוחת חדרה',
  14: 'שלוחת חיפה',
};

export function parse(data) {
  const list = Array.isArray(data) ? data : data?.data;
  if (!Array.isArray(list)) throw new Error('unexpected Rafael response');
  return list
    .filter((j) => j && j.id && j.tl)
    .map((j) => ({
      source_id: String(j.id),
      title: cleanTitle(j.tl),
      location: (j.ar || []).map((a) => SITES[a]).filter(Boolean).join(' / '),
      country: 'IL',
      url: jobUrl(j.id),
      posted_at: null,
      description: '',
      level_hint: (j.jt || []).includes(2) ? 'student' : null,
    }));
}

export async function fetchJobs(_source, http) {
  return parse(await http.fetchJson(FEED_URL, { robots: true }));
}
