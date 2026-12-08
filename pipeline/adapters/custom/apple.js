// Apple in Israel. jobs.apple.com renders the search page on the server and
// embeds the results as JSON (window.__staticRouterHydrationData), 20 per page:
//   https://jobs.apple.com/en-il/search?location=israel-ISR&page=N
// There is no robots.txt (it redirects to a not-found page), so nothing is disallowed.
// Fields used: id ("200697196-0865"), postingTitle, locations[].name,
// postDateInGMT, jobSummary, team.teamName. Job pages: /en-il/details/{id}
import { toIso, cleanTitle } from '../../lib/normalize.js';

const MAX_PAGES = 20;
export const searchUrl = (page = 1) => `https://jobs.apple.com/en-il/search?location=israel-ISR&page=${page}`;
export const jobUrl = (id) => `https://jobs.apple.com/en-il/details/${id}`;

function findResults(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 8) return null;
  if (Array.isArray(node.searchResults)) return node;
  for (const v of Object.values(node)) {
    const r = findResults(v, depth + 1);
    if (r) return r;
  }
  return null;
}

export function extract(html) {
  const m = String(html).match(/window\.__staticRouterHydrationData\s*=\s*JSON\.parse\("([\s\S]*?)"\);/);
  if (!m) throw new Error('Apple job data not found in page (layout changed?)');
  const data = JSON.parse(JSON.parse(`"${m[1]}"`));
  const results = findResults(data);
  if (!results) throw new Error('Apple search results not found');
  return results;
}

export function parse(html) {
  const { searchResults, totalRecords } = extract(html);
  const jobs = searchResults
    .filter((j) => j && j.id && j.postingTitle)
    .map((j) => {
      const locs = (j.locations || []).filter((l) => !l.countryName || /israel/i.test(l.countryName));
      return {
        source_id: String(j.id),
        title: cleanTitle(j.postingTitle),
        location: locs.map((l) => l.name).filter(Boolean).join(', ') || 'Israel',
        country: 'IL',
        url: jobUrl(j.id),
        posted_at: toIso(j.postDateInGMT || j.postingDate),
        description: String(j.jobSummary || '').slice(0, 4000),
        level_hint: null,
        department: j.team?.teamName || '',
      };
    });
  return { jobs, total: Number(totalRecords) || jobs.length };
}

export async function fetchJobs(_source, http) {
  const all = new Map();
  let total = 0;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { jobs, total: t } = parse(await http.fetchText(searchUrl(page), { robots: true }));
    total = t || total;
    for (const j of jobs) all.set(j.source_id, j);
    if (!jobs.length || all.size >= total) break;
  }
  if (!all.size) throw new Error('no Apple jobs found');
  return [...all.values()];
}
