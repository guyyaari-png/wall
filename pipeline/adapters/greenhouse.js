// Greenhouse Job Board API: https://developers.greenhouse.io/job-board.html
// GET https://boards-api.greenhouse.io/v1/boards/{board}/jobs?content=true
import { htmlToText, toIso, cleanTitle } from '../lib/normalize.js';

export const apiUrl = (board) =>
  `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board)}/jobs?content=true`;

export function parse(data) {
  return (data?.jobs || []).map((j) => {
    const offices = (j.offices || []).map((o) => o.location || o.name).filter(Boolean);
    const location = j.location?.name || offices[0] || '';
    return {
      source_id: String(j.id),
      title: cleanTitle(j.title),
      location,
      // Greenhouse gives no country code; offices help decide Israel.
      location_extra: offices.join(' | '),
      country: null,
      url: j.absolute_url,
      posted_at: toIso(j.first_published || j.updated_at),
      description: htmlToText(j.content),
      level_hint: null,
      department: (j.departments || []).map((d) => d.name).join(' / '),
    };
  });
}

export async function fetchJobs(source, http) {
  return parse(await http.fetchJson(apiUrl(source.board)), source);
}
