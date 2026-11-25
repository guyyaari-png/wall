// ===== Wall job board: reads the JSON the pipeline publishes in data/ =====
// ?data=<folder>/ points the board at another data folder (used for the sample data in dev/).
const PARAMS = new URLSearchParams(location.search);
const DATA_BASE = PARAMS.get('data') || 'data/';
const PAGE_SIZE = 25;
const FRESH_DAYS = 7;
const STALE_DAYS = 60;
const FOLLOW_UP_DAYS = 14;
const VIEWS = ['home', 'jobs', 'companies', 'mine'];

const LEVELS = { student: 'Student job', intern: 'Internship', junior: 'Junior' };
const LEVEL_SHORT = { student: 'Student', intern: 'Intern', junior: 'Junior' };
const REGIONS = { center: 'Center', north: 'North', south: 'South', jerusalem: 'Jerusalem', remote: 'Remote', other: 'Israel' };
const STATUSES = { applied: 'Applied', interview: 'Interviewing', offer: 'Got an offer', rejected: 'Not selected' };

// Practical facts the pipeline reads from the full ad text.
const TAGS = {
  part_time: 'Part-time',
  flexible_hours: 'Flexible hours',
  exam_flex: 'Flexible during exams',
  miluim: 'Reservist-friendly',
  hybrid: 'Hybrid',
  remote: 'Remote'
};

const QUICK = {
  noexp: { label: 'No experience needed', test: j => noExperience(j) },
  parttime: { label: 'Part-time', test: j => j.level === 'student' || hasTag(j, 'part_time') },
  fresh: { label: 'Posted this week', test: j => isFresh(j) },
  saved: { label: 'Saved', test: j => Boolean(saved[j.id]) }
};

const ICON_HEART = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20s-7-4.4-9-8.6C1.6 8.3 3.7 5 7 5c2 0 3.3 1.1 5 3 1.7-1.9 3-3 5-3 3.3 0 5.4 3.3 4 6.4-2 4.2-9 8.6-9 8.6z"/></svg>';
const ICON_HEART_FILLED = ICON_HEART.replace('fill="none"', 'fill="currentColor"');
const ICON_CHECK = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7"/></svg>';
const ICON_EXTERNAL = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
const ICON_X = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

const board = { jobs: [], byId: new Map(), closed: new Map(), companies: {}, companyList: [], sectors: [], roles: [], metaCompanies: {}, updatedAt: null, loaded: false, failed: false };
const EMPTY_FILTERS = { q: '', role: '', sector: '', level: '', region: '', company: '', quick: [] };
const filters = { ...EMPTY_FILTERS, quick: [] };
let shownJobs = PAGE_SIZE;

// Per-visitor state, kept in this browser only
let saved = store('saved', {});       // id -> job snapshot
let applied = store('applied', {});   // id -> job snapshot + appliedAt + status
let alerts = store('alerts', []);     // [{ id, label, filters, lastSeenAt }]
const previousVisit = Date.parse(store('lastVisit', '')) || 0;

// ---------- Views (tabs) ----------
function showView(name, opts = {}) {
  if (!VIEWS.includes(name)) name = 'jobs';
  document.querySelectorAll('[data-view]').forEach(v => { v.hidden = v.dataset.view !== name; });
  document.querySelectorAll('[data-tab]').forEach(b => {
    const on = b.dataset.tab === name;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  if (location.hash.slice(1) !== name) history.replaceState(null, '', location.search + '#' + name);
  if (name === 'mine') renderMine();
  if (name === 'home') renderHome();
  if (!opts.keepScroll) window.scrollTo({ top: 0, behavior: 'instant' });
}

function routeFromHash() {
  const id = location.hash.slice(1);
  if (VIEWS.includes(id)) return showView(id);
  if (id && document.getElementById(id)) return scrollToSection(id);
  // A shared search link opens straight on the results.
  showView(hasFilters() ? 'jobs' : 'home');
}

window.addEventListener('hashchange', routeFromHash);

// ---------- Filters in the URL (shareable searches) ----------
function readFiltersFromUrl() {
  for (const key of ['q', 'role', 'sector', 'level', 'region', 'company']) filters[key] = PARAMS.get(key) || '';
  filters.quick = (PARAMS.get('only') || '').split(',').filter(k => QUICK[k]);
}

function searchUrl(f = filters) {
  const p = new URLSearchParams();
  if (PARAMS.get('data')) p.set('data', PARAMS.get('data'));
  for (const key of ['q', 'role', 'level', 'region', 'sector', 'company']) if (f[key]) p.set(key, f[key]);
  if (f.quick && f.quick.length) p.set('only', f.quick.join(','));
  const qs = p.toString();
  return location.pathname + (qs ? '?' + qs : '');
}

function writeFiltersToUrl() {
  history.replaceState(null, '', searchUrl() + location.hash);
}

async function copySearchLink() {
  const url = location.origin + searchUrl() + '#jobs';
  try {
    await navigator.clipboard.writeText(url);
    showToast('Link copied. Anyone with it sees this search.');
  } catch (err) {
    window.prompt('Copy this link:', url);
  }
}

// ---------- Loading ----------
async function fetchJson(name) {
  const res = await fetch(DATA_BASE + name, { cache: 'no-cache' });
  if (!res.ok) throw new Error(name + ': ' + res.status);
  return res.json();
}

function asList(value, key) {
  if (Array.isArray(value)) return value;
  if (value && Array.isArray(value[key])) return value[key];
  if (value && typeof value === 'object') return Object.entries(value).map(([id, v]) => ({ id, ...v }));
  return [];
}

async function loadBoard() {
  renderJobList();
  const [jobs, companies, sectors, meta, closed, roles] = await Promise.allSettled(
    ['jobs.json', 'companies.json', 'sectors.json', 'meta.json', 'closed.json', 'roles.json'].map(fetchJson)
  );
  if (roles.status === 'fulfilled') board.roles = asList(roles.value, 'roles');

  if (companies.status === 'fulfilled') {
    board.companyList = asList(companies.value, 'companies');
    board.companies = Object.fromEntries(board.companyList.map(c => [c.id, c]));
  }
  if (sectors.status === 'fulfilled') board.sectors = asList(sectors.value, 'sectors');
  if (meta.status === 'fulfilled') {
    board.metaCompanies = meta.value.companies || {};
    board.updatedAt = meta.value.updated_at || null;
  }
  if (closed.status === 'fulfilled') {
    board.closed = new Map(asList(closed.value, 'jobs').map(j => [j.id, j]));
  }
  if (jobs.status === 'fulfilled') {
    board.jobs = asList(jobs.value, 'jobs').filter(j => j && j.title && j.url);
    board.byId = new Map(board.jobs.map(j => [j.id, j]));
    board.updatedAt = jobs.value.updated_at || board.updatedAt;
  } else {
    board.failed = true;
  }

  board.loaded = true;
  renderBoard();
  renderCompanies();
  renderMine();
  renderHome();
  // Remember this visit, so next time "New" means new since now.
  persist('lastVisit', new Date().toISOString());
}

// ---------- Helpers ----------
function normalize(text) {
  return String(text || '').toLowerCase().replace(/[׳'"״`]/g, '').replace(/\s+/g, ' ').trim();
}

function safeUrl(url) {
  return /^https?:\/\//i.test(url || '') ? url : '#';
}

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch (err) {
    return '';
  }
}

function companyOf(job) {
  return board.companies[job.company_id] || { id: job.company_id, name_en: job.company || job.company_id };
}

function companyName(c) {
  return c.name_en || c.name_he || c.id || '';
}

function sectorOf(job) {
  return companyOf(job).sector || job.sector || '';
}

function sectorName(id) {
  const s = board.sectors.find(x => x.id === id) || {};
  return s.name_en || s.name || s.name_he || id || 'Other';
}

function roleName(id) {
  const r = board.roles.find(x => x.id === id) || {};
  return r.name_en || id || 'Other';
}

function sourceTypeOf(c) {
  return c.source_type || (c.source && c.source.type) || (board.metaCompanies[c.id] || {}).source_type || 'link';
}

function hasTag(job, tag) {
  return Array.isArray(job.tags) && job.tags.includes(tag);
}

function noExperience(job) {
  return job.min_years === 0 || hasTag(job, 'no_experience');
}

function jobDate(job) {
  return Date.parse(job.posted_at || job.first_seen_at) || 0;
}

function isFresh(job) {
  const d = jobDate(job);
  return d && Date.now() - d < FRESH_DAYS * 864e5;
}

function isNewSinceVisit(job) {
  const seen = Date.parse(job.first_seen_at);
  return Boolean(previousVisit && seen && seen > previousVisit);
}

function isStale(job) {
  const posted = Date.parse(job.posted_at);
  return Boolean(posted && Date.now() - posted > STALE_DAYS * 864e5);
}

const relTime = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

function timeAgo(ms) {
  if (!ms) return '';
  const minutes = Math.round((ms - Date.now()) / 60000);
  if (Math.abs(minutes) < 60) return relTime.format(Math.min(minutes, -1), 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relTime.format(hours, 'hour');
  const days = Math.round(hours / 24);
  if (Math.abs(days) < 30) return relTime.format(days, 'day');
  return relTime.format(Math.round(days / 30), 'month');
}

// Honest dates: "Posted" only when the company gave a date, otherwise when Wall first found it.
function dateText(job) {
  if (job.posted_at) return 'Posted ' + timeAgo(Date.parse(job.posted_at));
  if (job.first_seen_at) return 'Found ' + timeAgo(Date.parse(job.first_seen_at));
  return '';
}

// Hebrew place names become the English area; English place names stay as they are.
function placeText(job) {
  const parts = String(job.location || '')
    .replace(/\bisrael\s*[-–]\s*/gi, '')
    .split(/\s*[,|]\s*/)
    .map(p => p.trim())
    .filter(p => p && !/^(israel|il|isr)$/i.test(p) && !/district$/i.test(p));
  // Drop parts already contained in an earlier one ("Tel Aviv-Yafo, Tel Aviv").
  const loc = parts
    .filter((p, i) => !parts.slice(0, i).some(prev => prev.toLowerCase().includes(p.toLowerCase())))
    .slice(0, 2)
    .join(', ');
  if (loc && !/[֐-׿]/.test(loc)) return loc;
  return REGIONS[job.region] || 'Israel';
}

function plural(n, one, many) {
  return n === 1 ? `1 ${one}` : `${n.toLocaleString('en')} ${many}`;
}

function snapshot(job) {
  const c = companyOf(job);
  return { id: job.id, title: job.title, company_id: job.company_id, company: companyName(c), location: job.location || '', region: job.region || '', level: job.level || '', url: job.url };
}

function findJob(id) {
  return board.byId.get(id);
}

// ---------- Filtering ----------
function matchingJobs(f = filters, ignore = '') {
  const terms = normalize(f.q).split(' ').filter(Boolean);
  return board.jobs.filter(j => {
    const c = companyOf(j);
    if (ignore !== 'sector' && f.sector && sectorOf(j) !== f.sector) return false;
    if (ignore !== 'level' && f.level && j.level !== f.level) return false;
    if (ignore !== 'role' && f.role && (j.role || 'other') !== f.role) return false;
    if (f.region && j.region !== f.region) return false;
    if (f.company && j.company_id !== f.company) return false;
    for (const k of f.quick || []) if (ignore !== k && QUICK[k] && !QUICK[k].test(j)) return false;
    if (terms.length) {
      const hay = normalize([j.title, j.location, REGIONS[j.region], c.name_he, c.name_en, sectorName(sectorOf(j)), roleName(j.role), LEVEL_SHORT[j.level]].join(' '));
      if (!terms.every(t => hay.includes(t))) return false;
    }
    return true;
  });
}

function hasFilters(f = filters) {
  return Boolean(f.q || f.role || f.sector || f.level || f.region || f.company || (f.quick && f.quick.length));
}

function update(changes) {
  Object.assign(filters, changes);
  shownJobs = PAGE_SIZE;
  writeFiltersToUrl();
  renderBoard();
}

let searchTimer = null;
function onJobSearch(value) {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => update({ q: value }), 120);
}
function setSector(id) { update({ sector: filters.sector === id ? '' : id }); }
function setLevel(level) { update({ level }); }
function setRole(role) { update({ role: filters.role === role ? '' : role }); }
function setRegion(region) { update({ region }); }
function toggleQuick(key) {
  const quick = filters.quick.includes(key) ? filters.quick.filter(k => k !== key) : [...filters.quick, key];
  update({ quick });
}

function filterCompany(id) {
  showView('jobs', { keepScroll: true });
  update({ company: id });
  document.getElementById('board').scrollIntoView({ behavior: 'smooth' });
}

function clearFilter(key) {
  update({ [key]: Array.isArray(filters[key]) ? [] : '' });
}

function clearAllFilters() {
  document.getElementById('jobSearch').value = '';
  update({ ...EMPTY_FILTERS, quick: [] });
}

function toggleFiltersPanel() {
  const panel = document.getElementById('filtersPanel');
  const open = panel.classList.toggle('hidden') === false;
  document.getElementById('filtersToggle').setAttribute('aria-expanded', String(open));
}

function showMoreJobs() {
  shownJobs += PAGE_SIZE;
  renderJobList();
}

// ---------- Saved and applied ----------
function toggleSaveJob(id) {
  if (saved[id]) {
    delete saved[id];
  } else {
    const job = findJob(id);
    if (!job) return;
    saved[id] = { ...snapshot(job), savedAt: new Date().toISOString() };
    showToast('Saved to My jobs');
  }
  persist('saved', saved);
  refreshAfterChange();
}

function toggleApplied(id) {
  if (applied[id]) {
    delete applied[id];
  } else {
    const job = findJob(id) || saved[id];
    if (!job) return;
    applied[id] = { ...(job.company ? job : snapshot(job)), appliedAt: new Date().toISOString(), status: 'applied' };
    showToast('Marked as applied. Track it in My jobs.');
  }
  persist('applied', applied);
  refreshAfterChange();
}

function setStatus(id, status) {
  if (!applied[id]) return;
  applied[id].status = status;
  persist('applied', applied);
  renderMine();
}

function refreshAfterChange() {
  renderJobList();
  renderQuickFilters();
  renderMine();
}

// ---------- Saved searches ----------
function alertLabel(f) {
  const parts = [];
  if (f.q) parts.push(`"${f.q}"`);
  if (f.company) parts.push(companyName(board.companies[f.company] || { id: f.company }));
  if (f.level) parts.push(LEVEL_SHORT[f.level]);
  if (f.role) parts.push(roleName(f.role));
  if (f.region) parts.push(REGIONS[f.region]);
  if (f.sector) parts.push(sectorName(f.sector));
  for (const k of f.quick || []) if (k !== 'saved' && QUICK[k]) parts.push(QUICK[k].label);
  return parts.join(' · ') || 'All jobs';
}

function alertFilters() {
  return { q: filters.q.trim(), role: filters.role, sector: filters.sector, level: filters.level, region: filters.region, company: filters.company, quick: filters.quick.filter(k => k !== 'saved' && k !== 'fresh') };
}

function saveAlert() {
  const f = alertFilters();
  if (!hasFilters(f)) {
    showToast('First pick a job type, area, industry or search word');
    return;
  }
  const key = JSON.stringify(f);
  if (alerts.some(a => JSON.stringify({ quick: [], ...a.filters }) === key)) {
    showToast('This search is already saved');
    return;
  }
  alerts.push({ id: Date.now().toString(36), label: alertLabel(f), filters: f, lastSeenAt: new Date().toISOString() });
  persist('alerts', alerts);
  renderMine();
  showToast('Search saved. New matches will show in My jobs.');
}

function newForAlert(a) {
  const since = Date.parse(a.lastSeenAt) || 0;
  return matchingJobs({ ...EMPTY_FILTERS, ...a.filters, quick: a.filters.quick || [] }).filter(j => Date.parse(j.first_seen_at || j.posted_at) > since);
}

function openAlert(id) {
  const a = alerts.find(x => x.id === id);
  if (!a) return;
  a.lastSeenAt = new Date().toISOString();
  persist('alerts', alerts);
  document.getElementById('jobSearch').value = a.filters.q || '';
  showView('jobs', { keepScroll: true });
  update({ ...EMPTY_FILTERS, ...a.filters, quick: a.filters.quick || [] });
  renderMine();
  document.getElementById('board').scrollIntoView({ behavior: 'smooth' });
}

function deleteAlert(id) {
  alerts = alerts.filter(a => a.id !== id);
  persist('alerts', alerts);
  renderMine();
}

// ---------- Export / import (move to another device) ----------
function exportMyData() {
  const blob = new Blob([JSON.stringify({ app: 'wall', version: 1, exported_at: new Date().toISOString(), saved, applied, alerts }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'wall-my-jobs.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function importMyData(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data || typeof data !== 'object' || (!data.saved && !data.applied && !data.alerts)) throw new Error('not a Wall file');
    saved = { ...saved, ...(data.saved || {}) };
    applied = { ...applied, ...(data.applied || {}) };
    const known = new Set(alerts.map(a => a.id));
    alerts = [...alerts, ...(Array.isArray(data.alerts) ? data.alerts.filter(a => a && a.id && !known.has(a.id)) : [])];
    persist('saved', saved);
    persist('applied', applied);
    persist('alerts', alerts);
    refreshAfterChange();
    showToast('Your data was loaded');
  } catch (err) {
    showToast("That file isn't a Wall data file");
  }
}

// ---------- Rendering: job board ----------
function renderBoard() {
  renderTrust();
  renderLevelFilter();
  renderQuickFilters();
  renderRoleChips();
  renderSectorList();
  renderActiveFilters();
  renderJobList();
  const search = document.getElementById('jobSearch');
  if (document.activeElement !== search) search.value = filters.q;
  document.getElementById('regionFilter').value = filters.region;
  document.getElementById('clearAllBtn').classList.toggle('hidden', !hasFilters());
  const more = [filters.sector, filters.region].filter(Boolean).length;
  document.getElementById('filtersToggle').innerText = more ? `More filters (${more})` : 'More filters';
}

function renderTrust() {
  const el = document.getElementById('checkedAt');
  if (!board.updatedAt) {
    el.hidden = true;
    return;
  }
  const fresh = board.jobs.filter(isNewSinceVisit).length;
  el.hidden = false;
  el.innerText = `Checked against company sites ${timeAgo(Date.parse(board.updatedAt))}` + (fresh ? ` · ${plural(fresh, 'new job', 'new jobs')} since your last visit` : '');
}

function renderLevelFilter() {
  const pool = matchingJobs(filters, 'level');
  const counts = { '': pool.length };
  pool.forEach(j => { counts[j.level] = (counts[j.level] || 0) + 1; });
  const options = [['', 'All'], ...Object.entries(LEVEL_SHORT)];
  document.getElementById('levelFilter').innerHTML = options
    .map(([k, label]) => `<button onclick="setLevel('${k}')" class="${filters.level === k ? 'active' : ''}" aria-pressed="${filters.level === k}">${label}${board.loaded ? ` <span class="seg-count">${counts[k] || 0}</span>` : ''}</button>`)
    .join('');
}

function renderQuickFilters() {
  document.getElementById('quickFilters').innerHTML = Object.entries(QUICK).map(([k, q]) => {
    const on = filters.quick.includes(k);
    const n = board.loaded ? matchingJobs(filters, k).filter(q.test).length : 0;
    return `<button onclick="toggleQuick('${k}')" class="pill ${on ? 'on' : ''}" aria-pressed="${on}">${on ? ICON_CHECK : ''}${q.label}${board.loaded ? ` <span class="pill-count">${n}</span>` : ''}</button>`;
  }).join('');
}

function renderRoleChips() {
  const pool = matchingJobs(filters, 'role');
  const counts = {};
  pool.forEach(j => { const r = j.role || 'other'; counts[r] = (counts[r] || 0) + 1; });
  const ids = (board.roles.length ? board.roles.map(r => r.id) : Object.keys(counts))
    .filter(id => counts[id] || filters.role === id)
    .sort((a, b) => (a === 'other') - (b === 'other') || (counts[b] || 0) - (counts[a] || 0));
  document.getElementById('roleChips').innerHTML = !board.loaded ? '' : [
    `<button onclick="setRole('')" class="role-chip ${filters.role ? '' : 'on'}" aria-pressed="${!filters.role}">All roles <span>${pool.length}</span></button>`,
    ...ids.map(id => `<button onclick="setRole('${escapeHtml(id)}')" class="role-chip ${filters.role === id ? 'on' : ''}" aria-pressed="${filters.role === id}">${escapeHtml(roleName(id))} <span>${counts[id] || 0}</span></button>`)
  ].join('');
}

function renderSectorList() {
  const pool = matchingJobs(filters, 'sector');
  const counts = {};
  pool.forEach(j => { const s = sectorOf(j); counts[s] = (counts[s] || 0) + 1; });
  const ids = (board.sectors.length ? board.sectors.map(s => s.id) : Object.keys(counts)).filter(id => counts[id] || filters.sector === id);

  document.getElementById('sectorList').innerHTML = `
    <button onclick="setSector('')" class="sector-option ${filters.sector ? '' : 'active'}"><span>All industries</span><span class="count">${pool.length}</span></button>
    ${ids.map(id => `
      <button onclick="setSector('${escapeHtml(id)}')" class="sector-option ${filters.sector === id ? 'active' : ''}">
        <span>${escapeHtml(sectorName(id))}</span><span class="count">${counts[id] || 0}</span>
      </button>`).join('')}`;
}

function renderActiveFilters() {
  const chips = [];
  if (filters.company) chips.push(['company', 'Company: ' + companyName(board.companies[filters.company] || { id: filters.company })]);
  if (filters.role) chips.push(['role', 'Role: ' + roleName(filters.role)]);
  if (filters.sector) chips.push(['sector', 'Industry: ' + sectorName(filters.sector)]);
  if (filters.region) chips.push(['region', 'Area: ' + REGIONS[filters.region]]);
  if (filters.q) chips.push(['q', 'Search: ' + filters.q]);
  document.getElementById('activeFilters').innerHTML = chips
    .map(([k, label]) => `<button onclick="clearFilter('${k}')" class="chip" aria-label="Remove ${escapeHtml(label)}">${escapeHtml(label)} ${ICON_X}</button>`)
    .join('');
}

function emptyState(title, text, action) {
  return `
    <div class="text-center py-14 px-6">
      <h3 class="text-lg font-bold mb-1">${title}</h3>
      <p class="muted mb-5 max-w-md mx-auto">${text}</p>
      ${action || ''}
    </div>`;
}

function renderJobList() {
  const list = document.getElementById('jobList');
  const count = document.getElementById('resultCount');
  const more = document.getElementById('moreJobsBtn');

  if (!board.loaded) {
    count.innerText = 'Loading jobs...';
    list.innerHTML = '<div class="p-4 space-y-3">' + '<div class="skeleton"></div>'.repeat(4) + '</div>';
    more.classList.add('hidden');
    return;
  }

  if (board.failed || !board.jobs.length) {
    count.innerText = '';
    more.classList.add('hidden');
    list.innerHTML = emptyState('Jobs are on their way',
      "The automatic update hasn't run yet, or there are no student and junior openings right now. Meanwhile, browse the companies and their careers pages.",
      `<button onclick="showView('companies')" class="btn btn-secondary">See companies</button>`);
    return;
  }

  const jobs = matchingJobs().sort((a, b) => jobDate(b) - jobDate(a));
  count.innerText = jobs.length ? plural(jobs.length, 'job', 'jobs') : 'No jobs found';

  if (!jobs.length) {
    more.classList.add('hidden');
    list.innerHTML = emptyState('No jobs match this search', 'Try removing a filter or searching for another word.',
      `<button onclick="clearAllFilters()" class="btn btn-secondary">Clear all filters</button>`);
    return;
  }

  list.innerHTML = jobs.slice(0, shownJobs).map(j => jobRow(j)).join('');
  more.classList.toggle('hidden', jobs.length <= shownJobs);
  more.innerText = `Show more jobs (${jobs.length - Math.min(shownJobs, jobs.length)} left)`;
}

function jobChips(job) {
  const chips = [];
  if (LEVELS[job.level]) chips.push(`<span class="tag ${escapeHtml(job.level)}">${LEVELS[job.level]}</span>`);
  if (isNewSinceVisit(job)) chips.push('<span class="tag new">New</span>');
  if (noExperience(job)) chips.push('<span class="tag good">No experience needed</span>');
  else if (job.min_years > 0) chips.push(`<span class="tag info">${job.min_years}+ yr experience</span>`);
  for (const [k, label] of Object.entries(TAGS)) {
    if (hasTag(job, k) && !(k === 'part_time' && job.level === 'student')) chips.push(`<span class="tag info">${label}</span>`);
  }
  if (isStale(job)) chips.push('<span class="tag warn" title="The company posted this a while ago. It may already be filled.">Posted 2+ months ago</span>');
  return chips.join('');
}

function closedChip(id) {
  const c = board.closed.get(id);
  return c
    ? `<span class="tag gone">Closed ${escapeHtml(timeAgo(Date.parse(c.closed_at)))}</span>`
    : '<span class="tag gone">No longer listed</span>';
}

function jobRow(job) {
  const live = findJob(job.id);
  const src = live || job;
  const c = live ? companyOf(live) : { id: job.company_id, name_en: job.company };
  const name = companyName(c);
  const isSaved = Boolean(saved[job.id]);
  const isApplied = Boolean(applied[job.id]);
  const id = escapeHtml(job.id);
  const url = escapeHtml(safeUrl(src.url));
  const host = hostOf(src.url);
  const meta = [
    `<button onclick="filterCompany('${escapeHtml(c.id)}')" class="font-bold text-[#111111] hover:underline">${escapeHtml(name)}</button>`,
    escapeHtml(placeText(src)),
    live ? escapeHtml(dateText(live)) : ''
  ].filter(Boolean).join('<span class="sep" aria-hidden="true">·</span>');

  return `
    <article class="job-row ${live ? '' : 'is-gone'}">
      <span class="company-badge" aria-hidden="true">${escapeHtml(name.trim().charAt(0).toUpperCase())}</span>
      <div class="min-w-0 flex-1">
        <div class="flex items-start justify-between gap-3">
          <h3 class="job-title"><a href="${url}" target="_blank" rel="noopener" dir="auto">${escapeHtml(job.title)}</a></h3>
          <button onclick="toggleSaveJob('${id}')" class="icon-btn ${isSaved ? 'on' : ''}" aria-pressed="${isSaved}" aria-label="${isSaved ? 'Remove from saved' : 'Save job'}" ${live || isSaved ? '' : 'disabled'}>${isSaved ? ICON_HEART_FILLED : ICON_HEART}</button>
        </div>
        <p class="text-sm muted mt-1">${meta}</p>
        <div class="flex flex-wrap items-center gap-1.5 mt-2.5">
          ${live ? jobChips(live) : closedChip(job.id)}
        </div>
        <div class="flex flex-wrap items-center gap-2 mt-3.5">
          ${live ? `<a href="${url}" target="_blank" rel="noopener" class="btn btn-primary py-2.5">Apply on company site ${ICON_EXTERNAL}</a>` : ''}
          <button onclick="toggleApplied('${id}')" class="applied-btn ${isApplied ? 'on' : ''}" aria-pressed="${isApplied}">${isApplied ? ICON_CHECK + ' Applied' : 'Mark as applied'}</button>
          ${host ? `<span class="source-note" title="Read directly from the company's careers feed">Direct from ${escapeHtml(host)}</span>` : ''}
        </div>
      </div>
    </article>`;
}

// ---------- Rendering: companies ----------
function renderCompanies() {
  const el = document.getElementById('companyList');
  if (!board.companyList.length) {
    el.innerHTML = `<p class="muted">${board.loaded ? "The company list hasn't been published yet." : 'Loading companies...'}</p>`;
    return;
  }

  const q = normalize(document.getElementById('companySearch').value);
  const jobCounts = {};
  board.jobs.forEach(j => { jobCounts[j.company_id] = (jobCounts[j.company_id] || 0) + 1; });

  const sectorIds = board.sectors.length ? board.sectors.map(s => s.id) : [...new Set(board.companyList.map(c => c.sector))];
  const html = sectorIds.map(id => {
    const companies = board.companyList
      .filter(c => c.sector === id && (!q || normalize(c.name_he + ' ' + c.name_en).includes(q)))
      .sort((a, b) => (jobCounts[b.id] || 0) - (jobCounts[a.id] || 0) || companyName(a).localeCompare(companyName(b), 'en'));
    if (!companies.length) return '';

    return `
      <div>
        <h2 class="text-lg font-bold mb-3">${escapeHtml(sectorName(id))} <span class="text-sm font-normal muted">${plural(companies.length, 'company', 'companies')}</span></h2>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          ${companies.map(c => companyRow(c, jobCounts[c.id] || 0)).join('')}
        </div>
      </div>`;
  }).join('');

  el.innerHTML = html || '<p class="muted">No company by that name.</p>';
}

function companyRow(c, count) {
  const auto = sourceTypeOf(c) !== 'link';
  const action = count
    ? `onclick="filterCompany('${escapeHtml(c.id)}')"`
    : `onclick="window.open('${escapeHtml(safeUrl(c.careers_url))}', '_blank', 'noopener')"`;

  return `
    <button ${action} class="company-row">
      <span class="company-badge" aria-hidden="true">${escapeHtml(companyName(c).trim().charAt(0).toUpperCase())}</span>
      <span class="min-w-0 flex-1">
        <span class="block font-bold truncate">${escapeHtml(companyName(c))}</span>
        <span class="block text-[13px] ${count ? 'text-[#C2410C] font-bold' : 'muted'}">${count ? plural(count, 'open job', 'open jobs') : 'No matching jobs now. Open careers page'}</span>
        <span class="block text-xs ${auto ? 'text-[#C2410C]' : 'muted'}">${auto ? 'Auto-updated' : 'Careers page link'}</span>
      </span>
    </button>`;
}

// ---------- Rendering: my jobs ----------
function renderMine() {
  const alertNew = board.loaded ? alerts.reduce((sum, a) => sum + newForAlert(a).length, 0) : 0;
  document.querySelectorAll('[data-badge]').forEach(b => {
    b.hidden = !alertNew;
    b.innerText = alertNew;
  });

  const stats = document.getElementById('mineStats');
  if (!stats) return;
  stats.innerHTML = `
    <div class="stat"><b>${Object.keys(applied).length}</b><span>Applications</span></div>
    <div class="stat"><b>${Object.keys(saved).length}</b><span>Saved</span></div>
    <div class="stat"><b>${alerts.length}</b><span>Searches</span></div>`;

  document.getElementById('alertList').innerHTML = alerts.length
    ? alerts.map(a => {
        const fresh = board.loaded ? newForAlert(a).length : 0;
        return `
          <div class="list-row">
            <div class="min-w-0 flex-1">
              <p class="font-bold">${escapeHtml(a.label)}</p>
              <p class="text-sm ${fresh ? 'text-[#C2410C] font-bold' : 'muted'}">${fresh ? plural(fresh, 'new job', 'new jobs') + ' since you last looked' : 'Nothing new since you last looked'}</p>
            </div>
            <button onclick="openAlert('${escapeHtml(a.id)}')" class="btn btn-primary py-2">Show jobs</button>
            <button onclick="deleteAlert('${escapeHtml(a.id)}')" class="btn-ghost text-sm font-bold">Delete</button>
          </div>`;
      }).join('')
    : '<p class="text-sm muted">No saved searches yet.</p>';

  const savedJobs = Object.values(saved).sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
  document.getElementById('savedList').innerHTML = savedJobs.length
    ? savedJobs.map(j => jobRow(j)).join('')
    : emptyState('No saved jobs yet', 'Tap the heart on a job and it will wait for you here.', `<button onclick="showView('jobs')" class="btn btn-secondary">Browse jobs</button>`);

  const appliedJobs = Object.values(applied).sort((a, b) => Date.parse(b.appliedAt) - Date.parse(a.appliedAt));
  document.getElementById('appliedList').innerHTML = appliedJobs.length
    ? appliedJobs.map(appliedRow).join('')
    : '<p class="text-sm muted">No applications yet. Tap "Mark as applied" on a job after you apply.</p>';
}

function appliedRow(j) {
  const days = Math.floor((Date.now() - Date.parse(j.appliedAt)) / 864e5);
  const live = findJob(j.id);
  const nudge = j.status === 'applied' && days >= FOLLOW_UP_DAYS
    ? `<p class="text-sm text-[#C2410C] font-bold mt-1">No reply after ${days} days? A short follow-up email to the recruiter often helps.</p>`
    : '';
  const state = live ? '' : ` <span class="sep" aria-hidden="true">·</span> ${closedChip(j.id)}`;
  return `
    <div class="list-row">
      <div class="min-w-0 flex-1">
        <p class="font-bold" dir="auto">${escapeHtml(j.title)}</p>
        <p class="text-sm muted">${escapeHtml(j.company || '')} <span class="sep" aria-hidden="true">·</span> Applied ${new Date(j.appliedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}${state}</p>
        ${nudge}
      </div>
      <select onchange="setStatus('${escapeHtml(j.id)}', this.value)" class="field w-auto py-2" aria-label="Application status">
        ${Object.entries(STATUSES).map(([k, label]) => `<option value="${k}" ${j.status === k ? 'selected' : ''}>${label}</option>`).join('')}
      </select>
      <a href="${escapeHtml(safeUrl(j.url))}" target="_blank" rel="noopener" class="btn-ghost text-sm font-bold">Open job</a>
      <button onclick="toggleApplied('${escapeHtml(j.id)}')" class="btn-ghost text-sm font-bold text-[#5F574A]">Remove</button>
    </div>`;
}


// ---------- Landing page ----------
const ROLE_ICONS = {
  software: '</>', qa: '✓', data: '∑', hardware: '⌁', engineering: '⚙', cyber: '⛨', it: '⌨',
  product: '◐', sales: '↗', marketing: '✦', customer: '☺', finance: '₪', hr: '♟', operations: '▦', admin: '✉', legal: '§', other: '•'
};

function goJobs(changes = {}) {
  document.getElementById('jobSearch').value = changes.q || '';
  showView('jobs');
  update({ ...EMPTY_FILTERS, quick: [], ...changes });
}

// "software student" -> role software + level student; anything else stays as search words.
function parseQuery(text) {
  const out = { q: '', role: '', level: '' };
  const rest = [];
  for (const word of normalize(text).split(' ').filter(Boolean)) {
    const level = Object.keys(LEVEL_SHORT).find(k => k === word || k + 's' === word || (k === 'intern' && word === 'internship'));
    const role = !out.role && board.roles.find(r => r.id !== 'other' && (r.id === word || normalize(r.name_en).split(/[ ,&]+/).includes(word)));
    if (level && !out.level) out.level = level;
    else if (role) out.role = role.id;
    else rest.push(word);
  }
  out.q = rest.join(' ');
  return out;
}

function heroSearch(event, inputId = 'heroInput') {
  event.preventDefault();
  goJobs(parseQuery(document.getElementById(inputId).value));
}

function roleCounts() {
  const counts = {};
  board.jobs.forEach(j => { const r = j.role || 'other'; counts[r] = (counts[r] || 0) + 1; });
  return counts;
}

function renderHome() {
  if (!document.getElementById('view-home') || !board.loaded) return;
  const jobs = board.jobs;
  const companies = new Set(jobs.map(j => j.company_id)).size;
  const counts = roleCounts();
  const roles = board.roles.filter(r => r.id !== 'other' && counts[r.id]).sort((a, b) => counts[b.id] - counts[a.id]);

  document.getElementById('heroCompanies').innerText = String(board.companyList.length || companies);

  // Returning visitors: a reason to look again
  const alertNew = alerts.reduce((sum, a) => sum + newForAlert(a).length, 0);
  const freshSince = jobs.filter(isNewSinceVisit).length;
  const wb = document.getElementById('welcomeBack');
  const msg = alertNew ? `Welcome back: ${plural(alertNew, 'new job matches', 'new jobs match')} your saved searches.`
    : freshSince ? `Welcome back: ${plural(freshSince, 'new job', 'new jobs')} since your last visit.` : '';
  wb.hidden = !msg;
  wb.innerHTML = msg ? `${escapeHtml(msg)} <button onclick="${alertNew ? "showView('mine')" : "goJobs()"}">Take a look →</button>` : '';

  document.getElementById('heroRoles').innerHTML = roles.slice(0, 7)
    .map(r => `<button onclick="goJobs({ role: '${escapeHtml(r.id)}' })">${escapeHtml(r.name_en.split(/[,&]/)[0].trim())}</button>`).join('')
    + `<button onclick="goJobs({ quick: ['noexp'] })">No experience needed</button>`;

  // Floating tiles: real, newest jobs and facts (decorative, hidden from screen readers)
  const newest = jobs.slice().sort((a, b) => jobDate(b) - jobDate(a));
  const pick = (i) => newest[i] || newest[0];
  const tile = (cls, html) => `<div class="tile ${cls}">${html}</div>`;
  const jobTile = (j) => j ? `<b dir="auto">${escapeHtml(j.title)}</b><span>${escapeHtml(companyName(companyOf(j)))} · ${escapeHtml(placeText(j))}</span>` : '';
  const host = newest.length ? hostOf(pick(2).url) : '';
  document.getElementById('heroTiles').innerHTML = [
    tile('t1', jobTile(pick(0))),
    tile('t2 dark', `<b class="big">${jobs.filter(j => j.level === 'student').length}</b><span>student jobs open now</span>`),
    tile('t3 orange', `<b>No experience needed</b><span>${jobs.filter(noExperience).length} jobs say so</span>`),
    tile('t4', jobTile(pick(1))),
    tile('t5 dark', `<b>✓ Direct from</b><span>${escapeHtml(host || 'company sites')}</span>`),
    tile('t6', `<b class="big">${companies}</b><span>companies hiring</span>`)
  ].join('');

  const fresh = jobs.filter(isFresh).length;
  document.getElementById('bandStats').innerHTML = [
    [jobs.length, 'open jobs'],
    [companies, 'companies hiring'],
    [fresh, 'posted this week'],
    [0, 'agencies or ads']
  ].map(([n, label]) => `<div><b>${Number(n).toLocaleString('en')}</b><span>${label}</span></div>`).join('');

  document.getElementById('roleGrid').innerHTML = roles.map((r, i) => `
    <button class="role-tile v${i % 4}" onclick="goJobs({ role: '${escapeHtml(r.id)}' })">
      <span class="role-icon" aria-hidden="true">${escapeHtml(ROLE_ICONS[r.id] || '•')}</span>
      <span class="role-name">${escapeHtml(r.name_en)}</span>
      <span class="role-count">${plural(counts[r.id], 'job', 'jobs')} →</span>
    </button>`).join('');

  document.getElementById('freshStrip').innerHTML = newest.slice(0, 12).map(j => `
    <a class="fresh-card" href="${escapeHtml(safeUrl(j.url))}" target="_blank" rel="noopener">
      <span class="tag ${escapeHtml(j.level)}">${LEVELS[j.level] || ''}</span>
      <b dir="auto">${escapeHtml(j.title)}</b>
      <span class="fresh-meta">${escapeHtml(companyName(companyOf(j)))} · ${escapeHtml(placeText(j))}</span>
      <span class="fresh-date">${escapeHtml(dateText(j))}</span>
    </a>`).join('');

  const sectorCounts = {};
  jobs.forEach(j => { const s = sectorOf(j); sectorCounts[s] = (sectorCounts[s] || 0) + 1; });
  const companiesPerSector = {};
  board.companyList.forEach(c => { companiesPerSector[c.sector] = (companiesPerSector[c.sector] || 0) + 1; });
  const sorted = board.sectors.slice().sort((a, b) => (sectorCounts[b.id] || 0) - (sectorCounts[a.id] || 0));
  // 4-column grid: the first tile takes 2x2 and the 6th 2x1, so widen the last
  // few tiles until the rows close with no gap.
  const widen = (4 - ((sorted.length + 4) % 4)) % 4;
  document.getElementById('sectorMosaic').innerHTML = sorted
    .map((s, i) => `
      <button class="mosaic-tile m${i % 5} ${i >= sorted.length - widen && i > 5 ? 'wide' : ''}" onclick="${sectorCounts[s.id] ? `goJobs({ sector: '${escapeHtml(s.id)}' })` : `showView('companies')`}">
        <span class="mosaic-icon" aria-hidden="true">${escapeHtml(s.icon || '')}</span>
        <span class="mosaic-name">${escapeHtml(s.name_en || s.name_he)}</span>
        <span class="mosaic-count">${sectorCounts[s.id] ? plural(sectorCounts[s.id], 'job', 'jobs') : plural(companiesPerSector[s.id] || 0, 'company', 'companies')}</span>
      </button>`).join('');
}

// ---------- Start ----------
readFiltersFromUrl();
routeFromHash();
renderInstallState();
renderBoard();
loadBoard();
