// SmartRecruiters Posting API:
// GET https://api.smartrecruiters.com/v1/companies/{company}/postings?country=il&limit=100&offset=N
import { toIso, cleanTitle } from '../lib/normalize.js';

const PAGE = 100;
const MAX_PAGES = 20;

export const apiUrl = (company, offset = 0) =>
  `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(company)}/postings?country=il&limit=${PAGE}&offset=${offset}`;

function levelHint(p) {
  const lvl = p.experienceLevel?.id || '';
  const type = p.typeOfEmployment?.id || '';
  if (lvl === 'internship' || type === 'intern') return 'intern';
  if (lvl === 'entry_level') return 'junior';
  return null;
}

export function parse(data, source = {}) {
  return (data?.content || []).map((p) => {
    const loc = p.location || {};
    const company = p.company?.identifier || source.company;
    return {
      source_id: String(p.id),
      title: cleanTitle(p.name),
      location: loc.fullLocation || [loc.city, loc.country].filter(Boolean).join(', '),
      country: loc.country ? String(loc.country).toUpperCase() : null,
      url: `https://jobs.smartrecruiters.com/${encodeURIComponent(company)}/${p.id}`,
      posted_at: toIso(p.releasedDate),
      description: '',
      level_hint: levelHint(p),
      remote: !!loc.remote,
      department: [p.function?.label, p.department?.label].filter(Boolean).join(' / '),
    };
  });
}

export async function fetchJobs(source, http) {
  const out = [];
  for (let page = 0, offset = 0; page < MAX_PAGES; page++, offset += PAGE) {
    const data = await http.fetchJson(apiUrl(source.company, offset));
    out.push(...parse(data, source));
    if (offset + PAGE >= (data.totalFound ?? 0) || !(data.content || []).length) break;
  }
  return out;
}
