// Be'er Sheva municipality. The public jobs page lists every open notice in its HTML:
//   https://www.beer-sheva.muni.il/City/FreeInfo/Pages/Careers.aspx
// Each notice: an <h3> title, a link to /City/FreeInfo/Lists/List6/DispForm.aspx?ID=N and a
// details table with "מספר מכרז", "תאריך עדכון" (dd/mm/yyyy) and "תאריך הגשה אחרון" (dd/mm/yyyy HH:MM).
// robots.txt only disallows /_layouts/, /_vti_bin/ and /_catalogs/.
// (The same data is on data.gov.il, but that portal's robots.txt disallows /api/; see adapters/datagov.js.)
import * as cheerio from 'cheerio';
import { cleanTitle, toIso } from '../../lib/normalize.js';
import { parseDate } from '../datagov.js';

const BASE = 'https://www.beer-sheva.muni.il';
export const LIST_URL = `${BASE}/City/FreeInfo/Pages/Careers.aspx`;

function field(text, label) {
  const m = text.match(new RegExp(label + '\\s*:\\s*([^\\n]+?)(?=\\s*(?:מספר מכרז|תאריך עדכון|תאריך הגשה אחרון|קובץ מצורף|פרטים נוספים)\\s*:|$)'));
  return m ? m[1].trim() : '';
}

export function parse(html, now = new Date()) {
  const $ = cheerio.load(html);
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const jobs = new Map();
  $('a.itemLink[href*="List6/DispForm"]').each((_, a) => {
    const href = $(a).attr('href') || '';
    const id = (href.match(/ID=(\d+)/) || [])[1];
    if (!id || jobs.has(id)) return;
    let box = $(a).parent();
    for (let i = 0; i < 5 && !box.find('h3').length; i++) box = box.parent();
    const title = cleanTitle(box.find('h3').first().text());
    if (!title) return;
    const text = box.text().replace(/\s+/g, ' ');
    const deadline = parseDate(field(text, 'תאריך הגשה אחרון'));
    if (deadline && deadline < today) return; // closed
    const updated = parseDate(field(text, 'תאריך עדכון'));
    jobs.set(id, {
      source_id: id,
      title,
      location: 'באר שבע',
      country: 'IL',
      url: new URL(href, BASE).toString(),
      posted_at: updated ? toIso(updated.toISOString()) : null,
      description: text.slice(0, 2000),
      level_hint: null,
      department: 'עירייה',
    });
  });
  return [...jobs.values()];
}

export async function fetchJobs(_source, http) {
  const html = await http.fetchText(LIST_URL, { robots: true });
  const jobs = parse(html);
  if (!jobs.length && !/דרושים/.test(html)) throw new Error('jobs page layout changed');
  return jobs;
}
