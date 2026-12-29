// ===== Early job board: reads the JSON the pipeline publishes in data/ =====
// ?data=<folder>/ points the board at another data folder (used for the sample data in dev/).
const PARAMS = new URLSearchParams(location.search);
const DATA_BASE = PARAMS.get('data') || 'data/';
const PAGE_SIZE = 25;
const FRESH_DAYS = 7;
const STALE_DAYS = 60;
const FOLLOW_UP_DAYS = 14;
const VIEWS = ['home', 'jobs', 'companies', 'mine', 'employers', 'profile', 'people', 'person', 'chat'];

const VIEW_TITLES = { jobs: 'Jobs', companies: 'Companies', mine: 'My jobs', employers: 'For employers', profile: 'My profile', people: 'People', person: 'People', chat: 'Chat' };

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
  foryou: { label: 'Jobs for you', test: j => matchesMe(j) },
  noexp: { label: 'No experience needed', test: j => noExperience(j) },
  parttime: { label: 'Part-time', test: j => hasTag(j, 'part_time') },
  // "New": counts the company's posting date when there is one, otherwise when Early found the job.
  fresh: { label: 'New this week', test: j => isFresh(j) },
  saved: { label: 'Saved', test: j => Boolean(saved[j.id]) }
};

const ICON_HEART = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20s-7-4.4-9-8.6C1.6 8.3 3.7 5 7 5c2 0 3.3 1.1 5 3 1.7-1.9 3-3 5-3 3.3 0 5.4 3.3 4 6.4-2 4.2-9 8.6-9 8.6z"/></svg>';
const ICON_HEART_FILLED = ICON_HEART.replace('fill="none"', 'fill="currentColor"');
const ICON_CHECK = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7"/></svg>';
const ICON_EXTERNAL = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
const ICON_X = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

const board = { jobs: [], byId: new Map(), closed: new Map(), companies: {}, companyList: [], sectors: [], roles: [], metaCompanies: {}, updatedAt: null, loaded: false, failed: false,
  schools: [], skills: [], service: [], logos: { companies: {}, schools: {} } };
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
  const from = document.body.dataset.page;
  const moved = Boolean(from && from !== name);
  // Remember where the visitor was on the page they leave, so Back returns to the same spot.
  if (moved && !opts.replace) history.replaceState({ y: window.scrollY, shown: shownJobs }, '');
  // Each page has its own accent colour; every button on it uses that one colour.
  document.body.dataset.page = name;
  window.dispatchEvent(new Event('wall:navigate'));
  document.querySelectorAll('main[data-view]').forEach(v => { v.hidden = v.dataset.view !== name; });
  document.querySelectorAll('[data-tab]').forEach(b => {
    const on = b.dataset.tab === name;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  if (location.hash.slice(1) !== name) {
    history[moved && !opts.replace ? 'pushState' : 'replaceState'](null, '', location.pathname + location.search + '#' + name);
  }
  document.title = VIEW_TITLES[name] ? `${t(VIEW_TITLES[name])} | Early` : t('Early | Student and junior jobs in Israel');
  if (name === 'mine') renderMine();
  if (name === 'home') renderHome();
  if (name === 'employers') renderEmployers();
  if (name === 'profile') renderProfileView();
  if (name === 'people') renderPeople();
  if (name === 'chat') renderChat();
  if (name !== 'chat' && typeof leaveChannel === 'function' && COMMUNITY.enabled) leaveChannel();
  if (typeof analytics !== 'undefined') analytics.pageview();
  if (moved) {
    const view = document.querySelector(`main[data-view="${name}"]`);
    view.setAttribute('tabindex', '-1');
    view.focus({ preventScroll: true });
  }
  if (!opts.keepScroll) window.scrollTo({ top: 0, behavior: 'instant' });
}

function routeFromHash(opts = {}) {
  const id = location.hash.slice(1);
  if (VIEWS.includes(id)) return showView(id, opts);
  if (id && document.getElementById(id)) return scrollToSection(id);
  // A shared search link opens straight on the results.
  showView(hasFilters() ? 'jobs' : 'home', opts);
}

// Back / Forward (and a hash typed by hand): restore the filters, the view and the scroll position.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
window.addEventListener('popstate', e => {
  const state = e.state || {};
  clearTimeout(searchTimer);
  readFiltersFromUrl();
  shownJobs = state.shown || PAGE_SIZE;
  document.getElementById('jobSearch').value = filters.q;
  renderBoard();
  routeFromHash({ replace: true });
  if (state.y) window.scrollTo({ top: state.y, behavior: 'instant' });
});

// ---------- Filters in the URL (shareable searches) ----------
function readFiltersFromUrl() {
  const params = new URLSearchParams(location.search);
  for (const key of ['q', 'role', 'sector', 'level', 'region', 'company']) filters[key] = params.get(key) || '';
  filters.quick = (params.get('only') || '').split(',').filter(k => QUICK[k]);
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
    showToast(t('Link copied'));
  } catch (err) {
    window.prompt(t('Copy this link:'), url);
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
  const [jobs, companies, sectors, meta, closed, roles, schools, skills, service, logos] = await Promise.allSettled(
    ['jobs.json', 'companies.json', 'sectors.json', 'meta.json', 'closed.json', 'roles.json', 'schools.json', 'skills.json', 'service.json', 'logos.json'].map(fetchJson)
  );
  if (roles.status === 'fulfilled') board.roles = asList(roles.value, 'roles');
  if (schools.status === 'fulfilled') board.schools = asList(schools.value, 'schools');
  if (skills.status === 'fulfilled') board.skills = asList(skills.value, 'skills');
  if (service.status === 'fulfilled') board.service = asList(service.value, 'service');
  if (logos.status === 'fulfilled') board.logos = { companies: {}, schools: {}, ...logos.value };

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
  renderEmployers();
  renderAds();
  if (typeof startSuggest === 'function') startSuggest();
  // The profession list comes from roles.json: refresh the profile form once it has loaded.
  const profSelect = document.querySelector('#profileForm select[name="profession"]');
  if (!profSelect || profSelect.options.length <= 1) renderProfileView();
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
  return LANG === 'he' ? (c.name_he || c.name_en || c.id || '') : (c.name_en || c.name_he || c.id || '');
}

function sectorOf(job) {
  return companyOf(job).sector || job.sector || '';
}

function sectorName(id) {
  const s = board.sectors.find(x => x.id === id) || {};
  return (LANG === 'he' ? s.name_he : s.name_en) || s.name_en || s.name || id || t('Other');
}

function roleName(id) {
  const r = board.roles.find(x => x.id === id) || {};
  return (LANG === 'he' ? r.name_he : r.name_en) || r.name_en || t('Other');
}

// Company / school logo from our own logos/ folder (see pipeline/tools/fetch-logos.js),
// or the first letter of the name when there is none.
function logoHtml(kind, id, name, size = 44) {
  const path = id && board.logos[kind] && board.logos[kind][id];
  const style = `width:${size}px;height:${size}px`;
  return path && /^logos\/[\w.-]+$/.test(path)
    ? `<span class="company-badge logo" style="${style}" aria-hidden="true"><img src="${escapeHtml(path)}" alt="" loading="lazy" data-letter="${escapeHtml(String(name || '?').trim().charAt(0).toUpperCase())}"></span>`
    : `<span class="company-badge" style="${style};font-size:${Math.round(size / 2.6)}px" aria-hidden="true">${escapeHtml(String(name || '?').trim().charAt(0).toUpperCase())}</span>`;
}

// A logo that fails to load turns back into the letter badge (no inline handlers).
document.addEventListener('error', e => {
  const img = e.target;
  if (img && img.tagName === 'IMG' && img.dataset.letter != null && img.parentNode) {
    const box = img.parentNode;
    box.classList.remove('logo');
    box.textContent = img.dataset.letter;
  }
}, true);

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

function timeAgo(ms) {
  if (!ms) return '';
  const rel = new Intl.RelativeTimeFormat(LANG, { numeric: 'auto' });
  // Chrome's Hebrew adds the number after a dual or singular word: "לפני שעתיים (2)". Drop it.
  const relTime = { format: (n, unit) => rel.format(n, unit).replace(/\s*\(\d+\)$/, '') };
  const minutes = Math.round((ms - Date.now()) / 60000);
  if (Math.abs(minutes) < 60) return relTime.format(Math.min(minutes, -1), 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relTime.format(hours, 'hour');
  const days = Math.round(hours / 24);
  if (Math.abs(days) < 30) return relTime.format(days, 'day');
  return relTime.format(Math.round(days / 30), 'month');
}

// Honest dates: "Posted" only when the company gave a date, otherwise when Early first found it.
function dateText(job) {
  if (job.posted_at) return t('Posted {t}', { t: timeAgo(Date.parse(job.posted_at)) });
  if (job.first_seen_at) return t('Found {t}', { t: timeAgo(Date.parse(job.first_seen_at)) });
  return '';
}

function isRemote(job) {
  return job.region === 'remote' || hasTag(job, 'remote');
}

function inRegion(job, region) {
  return region === 'remote' ? isRemote(job) : job.region === region;
}

// Known place names are shown in the interface language (placeIn, js/i18n.js).
// An unknown Hebrew name becomes the area name in English.
function placeText(job) {
  const parts = String(job.location || '')
    .replace(/\bisrael\s*[-–]\s*/gi, '')
    .split(/\s*[,|]\s*/)
    .map(p => placeIn(p.trim(), LANG))
    .filter(p => p && !/^(israel|il|isr)$/i.test(p) && !/district$/i.test(p));
  // Drop parts already contained in an earlier one ("Tel Aviv-Yafo, Tel Aviv").
  const loc = parts
    .filter((p, i) => !parts.slice(0, i).some(prev => prev.toLowerCase().includes(p.toLowerCase())))
    .slice(0, 2)
    .join(', ');
  if (loc && (LANG === 'he' || !/[֐-׿]/.test(loc))) return loc;
  return t(REGIONS[job.region] || 'Israel');
}

// plural(3, 'job', 'jobs') -> "3 jobs" / "3 משרות" (keys '1 job' and '{n} jobs' in js/i18n.js)
function plural(n, one, many) {
  return n === 1 ? t(`1 ${one}`) : t(`{n} ${many}`, { n: Number(n).toLocaleString(locale()) });
}

function snapshot(job) {
  const c = companyOf(job);
  return { id: job.id, title: job.title, company_id: job.company_id, company: companyName(c), location: job.location || '', region: job.region || '', level: job.level || '', url: job.url };
}

function findJob(id) {
  return board.byId.get(id);
}

// ---------- Filtering ----------
// Everything a job can be found by, in English and Hebrew whatever the interface language is.
const searchText = new WeakMap();
function searchTextOf(j) {
  if (!searchText.has(j)) {
    const c = companyOf(j);
    const s = board.sectors.find(x => x.id === sectorOf(j)) || {};
    const r = board.roles.find(x => x.id === (j.role || 'other')) || {};
    const both = text => [text, HE[text]];
    const places = String(j.location || '').split(/\s*[,|]\s*/).flatMap(p => [p, placeIn(p, 'en'), placeIn(p, 'he')]);
    const text = normalize([j.title, ...places, ...both(REGIONS[j.region]), c.name_he, c.name_en, s.name_en, s.name_he, r.name_en, r.name_he,
      ...both(LEVEL_SHORT[j.level]), ...(isRemote(j) ? both('Remote') : [])].join(' '));
    searchText.set(j, text + ' ' + text.replace(/-/g, ' '));
  }
  return searchText.get(j);
}

// Other forms of the same word
const SEARCH_ALIASES = { 'סטודנטית': 'סטודנט', 'סטודנטים': 'סטודנט', 'מתמחה': 'התמחות', internship: 'intern', students: 'student' };

function matchingJobs(f = filters, ignore = '') {
  const terms = normalize(f.q).split(' ').filter(Boolean);
  return board.jobs.filter(j => {
    if (ignore !== 'sector' && f.sector && sectorOf(j) !== f.sector) return false;
    if (ignore !== 'level' && f.level && j.level !== f.level) return false;
    if (ignore !== 'role' && f.role && (j.role || 'other') !== f.role) return false;
    if (ignore !== 'region' && f.region && !inRegion(j, f.region)) return false;
    if (f.company && j.company_id !== f.company) return false;
    for (const k of f.quick || []) if (ignore !== k && QUICK[k] && !QUICK[k].test(j)) return false;
    if (terms.length) {
      const hay = searchTextOf(j);
      if (!terms.every(w => hay.includes(w) || (SEARCH_ALIASES[w] && hay.includes(SEARCH_ALIASES[w])))) return false;
    }
    return true;
  });
}

function hasFilters(f = filters) {
  return Boolean(f.q || f.role || f.sector || f.level || f.region || f.company || (f.quick && f.quick.length));
}

function update(changes) {
  clearTimeout(searchTimer); // a search still waiting to run must not undo this change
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
  // Start clean: a filter left over from earlier could hide the jobs the company card promised.
  document.getElementById('jobSearch').value = '';
  showView('jobs', { keepScroll: true });
  update({ ...EMPTY_FILTERS, quick: [], company: id });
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

// ---------- Counting (anonymous; see js/analytics.js) ----------
function jobProps(job) {
  return job ? { company: companyName(companyOf(job)), role: roleName(job.role), level: LEVEL_SHORT[job.level] || '' } : {};
}

function trackApply(id) {
  analytics.track('Apply', jobProps(findJob(id)));
}

// ---------- Saved and applied ----------
function toggleSaveJob(id) {
  if (saved[id]) {
    const before = saved[id];
    delete saved[id];
    showToast(t('Removed from saved'), () => { saved[id] = before; persist('saved', saved); refreshAfterChange(); });
  } else {
    const job = findJob(id);
    if (!job) return;
    saved[id] = { ...snapshot(job), savedAt: new Date().toISOString() };
    showToast(t('Saved to My jobs'));
    analytics.track('Save', jobProps(job));
  }
  persist('saved', saved);
  refreshAfterChange();
}

function toggleApplied(id) {
  if (applied[id]) {
    const before = applied[id];
    delete applied[id];
    showToast(t('Application removed'), () => { applied[id] = before; persist('applied', applied); refreshAfterChange(); });
  } else {
    const job = findJob(id) || saved[id];
    if (!job) return;
    applied[id] = { ...(job.company ? job : snapshot(job)), appliedAt: new Date().toISOString(), status: 'applied' };
    analytics.track('Applied', jobProps(findJob(id)));
    showToast(t('Marked as applied. Track it in My jobs.'));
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
  if (f.level) parts.push(t(LEVEL_SHORT[f.level]));
  if (f.role) parts.push(roleName(f.role));
  if (f.region) parts.push(t(REGIONS[f.region]));
  if (f.sector) parts.push(sectorName(f.sector));
  for (const k of f.quick || []) if (k !== 'saved' && QUICK[k]) parts.push(t(QUICK[k].label));
  return parts.join(' · ') || t('All jobs');
}

function alertFilters() {
  return { q: filters.q.trim(), role: filters.role, sector: filters.sector, level: filters.level, region: filters.region, company: filters.company, quick: filters.quick.filter(k => k !== 'saved' && k !== 'fresh') };
}

function saveAlert() {
  const f = alertFilters();
  if (!hasFilters(f)) {
    showToast(t('First pick a job type, area, industry or search word'));
    return;
  }
  const key = JSON.stringify(f);
  if (alerts.some(a => JSON.stringify({ quick: [], ...a.filters }) === key)) {
    showToast(t('This search is already saved'));
    return;
  }
  alerts.push({ id: Date.now().toString(36), label: alertLabel(f), filters: f, lastSeenAt: new Date().toISOString() });
  persist('alerts', alerts);
  renderMine();
  showToast(t('Search saved. New matches will show in My jobs.'));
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
  const at = alerts.findIndex(a => a.id === id);
  if (at < 0) return;
  const before = alerts[at];
  alerts = alerts.filter(a => a.id !== id);
  showToast(t('Search deleted'), () => { alerts.splice(at, 0, before); persist('alerts', alerts); renderMine(); });
  persist('alerts', alerts);
  renderMine();
}

// ---------- Export / import (move to another device) ----------
function exportMyData() {
  const blob = new Blob([JSON.stringify({ app: 'wall', version: 1, exported_at: new Date().toISOString(), saved, applied, alerts }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'early-my-jobs.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// An imported file is untrusted: keep only entries whose key is a real-looking id that matches the entry.
function cleanImportedJobs(map) {
  if (!map || typeof map !== 'object' || Array.isArray(map)) return {};
  return Object.fromEntries(Object.entries(map).filter(([id, j]) =>
    isSafeId(id) && j && typeof j === 'object' && j.id === id && typeof j.title === 'string'));
}

async function importMyData(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data || typeof data !== 'object' || (!data.saved && !data.applied && !data.alerts)) throw new Error('not a Early file');
    saved = { ...saved, ...cleanImportedJobs(data.saved) };
    applied = { ...applied, ...cleanImportedJobs(data.applied) };
    const known = new Set(alerts.map(a => a.id));
    alerts = [...alerts, ...(Array.isArray(data.alerts)
      ? data.alerts.filter(a => a && isSafeId(a.id) && !known.has(a.id) && a.filters && typeof a.filters === 'object')
      : [])];
    persist('saved', saved);
    persist('applied', applied);
    persist('alerts', alerts);
    refreshAfterChange();
    showToast(t('Your data was loaded'));
  } catch (err) {
    showToast(t("That file isn't a Early data file"));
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
  renderRegionCounts();
  document.getElementById('regionFilter').value = filters.region;
  document.getElementById('clearAllBtn').classList.toggle('hidden', !hasFilters());
  const more = [filters.sector, filters.region].filter(Boolean).length;
  document.getElementById('filtersToggle').innerText = more ? t('More filters ({n})', { n: more }) : t('More filters');
}

function renderTrust() {
  const el = document.getElementById('checkedAt');
  el.innerText = board.updatedAt ? t('Checked {t}', { t: timeAgo(Date.parse(board.updatedAt)) }) : '';
}

function renderRegionCounts() {
  if (!board.loaded) return;
  const pool = matchingJobs(filters, 'region');
  for (const o of document.getElementById('regionFilter').options) {
    const n = o.value ? pool.filter(j => inRegion(j, o.value)).length : pool.length;
    o.textContent = `${t(o.dataset.en)} (${n})`;
  }
}

function renderLevelFilter() {
  const pool = matchingJobs(filters, 'level');
  const counts = { '': pool.length };
  pool.forEach(j => { counts[j.level] = (counts[j.level] || 0) + 1; });
  const options = [['', t('All')], ...Object.entries(LEVEL_SHORT).map(([k, v]) => [k, t(v)])];
  document.getElementById('levelFilter').innerHTML = options
    .map(([k, label]) => `<button ${act('setLevel', k)} class="${filters.level === k ? 'active' : ''}" aria-pressed="${filters.level === k}">${label}${board.loaded ? ` <span class="seg-count">${counts[k] || 0}</span>` : ''}</button>`)
    .join('');
}

function renderQuickFilters() {
  const show = k => filters.quick.includes(k)
    || (k === 'foryou' ? hasJobPrefs() : k === 'saved' ? Object.keys(saved).length > 0 : true);
  document.getElementById('quickFilters').innerHTML = Object.entries(QUICK).filter(([k]) => show(k)).map(([k, q]) => {
    const on = filters.quick.includes(k);
    const n = board.loaded ? matchingJobs(filters, k).filter(q.test).length : 0;
    return `<button ${act('toggleQuick', k)} class="pill ${on ? 'on' : ''}" aria-pressed="${on}">${on ? ICON_CHECK : ''}${t(q.label)}${board.loaded ? ` <span class="pill-count">${n}</span>` : ''}</button>`;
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
    `<button ${act('setRole', '')} class="role-chip ${filters.role ? '' : 'on'}" aria-pressed="${!filters.role}">${t('All roles')} <span>${pool.length}</span></button>`,
    ...ids.map(id => `<button ${act('setRole', id)} class="role-chip ${filters.role === id ? 'on' : ''}" aria-pressed="${filters.role === id}">${escapeHtml(roleName(id))} <span>${counts[id] || 0}</span></button>`)
  ].join('');
  // A role chosen elsewhere (Home, suggestions) may sit outside the visible part of the row.
  const row = document.getElementById('roleChips');
  const on = row.querySelector('.role-chip.on');
  if (filters.role && on) {
    const a = row.getBoundingClientRect(), b = on.getBoundingClientRect();
    if (b.left < a.left || b.right > a.right) row.scrollLeft += b.left - a.left - (a.width - b.width) / 2;
  }
}

function renderSectorList() {
  const pool = matchingJobs(filters, 'sector');
  const counts = {};
  pool.forEach(j => { const s = sectorOf(j); counts[s] = (counts[s] || 0) + 1; });
  const ids = (board.sectors.length ? board.sectors.map(s => s.id) : Object.keys(counts)).filter(id => counts[id] || filters.sector === id);

  document.getElementById('sectorList').innerHTML = `
    <button ${act('setSector', '')} aria-pressed="${!filters.sector}" class="sector-option ${filters.sector ? '' : 'active'}"><span>${t('All industries')}</span><span class="count">${pool.length}</span></button>
    ${ids.map(id => `
      <button ${act('setSector', id)} aria-pressed="${filters.sector === id}" class="sector-option ${filters.sector === id ? 'active' : ''}">
        <span>${escapeHtml(sectorName(id))}</span><span class="count">${counts[id] || 0}</span>
      </button>`).join('')}`;
}

function activeFilterLabels() {
  const chips = [];
  if (filters.company) chips.push(['company', t('Company') + ': ' + companyName(board.companies[filters.company] || { id: filters.company })]);
  if (filters.role) chips.push(['role', t('Role') + ': ' + roleName(filters.role)]);
  if (filters.sector) chips.push(['sector', t('Industry') + ': ' + sectorName(filters.sector)]);
  if (filters.region) chips.push(['region', t('Area') + ': ' + t(REGIONS[filters.region])]);
  if (filters.q) chips.push(['q', t('Search') + ': ' + filters.q]);
  return chips;
}

function renderActiveFilters() {
  document.getElementById('activeFilters').innerHTML = activeFilterLabels()
    .map(([k, label]) => `<button ${act('clearFilter', k)} class="chip" aria-label="${escapeHtml(t('Remove {x}', { x: label }))}">${escapeHtml(label)} ${ICON_X}</button>`)
    .join('');
}

// No results: which single filter could be dropped, and how many jobs that would give.
function dropOneFilter() {
  const options = activeFilterLabels().map(([key, label]) => ({ key, label, f: { ...filters, [key]: '' }, action: act('clearFilter', key) }));
  if (filters.level) options.push({ label: t(LEVEL_SHORT[filters.level]), f: { ...filters, level: '' }, action: act('clearFilter', 'level') });
  for (const k of filters.quick) options.push({ label: t(QUICK[k].label), f: { ...filters, quick: filters.quick.filter(x => x !== k) }, action: act('toggleQuick', k) });
  if (options.length < 2) return '';
  return options.map(o => ({ ...o, n: matchingJobs(o.f).length })).filter(o => o.n)
    .map(o => `<button ${o.action} class="pill">${escapeHtml(t('Without {x} ({n})', { x: o.label, n: o.n }))}</button>`).join('');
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
    count.innerText = t('Loading jobs...');
    list.innerHTML = '<div class="p-4 space-y-3">' + '<div class="skeleton"></div>'.repeat(4) + '</div>';
    more.classList.add('hidden');
    return;
  }

  if (board.failed || !board.jobs.length) {
    count.innerText = '';
    more.classList.add('hidden');
    list.innerHTML = emptyState(t('Jobs are on their way'),
      t("The automatic update hasn't run yet, or there are no student and junior openings right now."),
      `<button ${act('showView', 'companies')} class="btn btn-secondary">${t('See companies')}</button>`);
    return;
  }

  const jobs = matchingJobs().sort((a, b) => jobDate(b) - jobDate(a));
  count.innerText = jobs.length ? plural(jobs.length, 'job', 'jobs') : t('No jobs found');

  if (!jobs.length) {
    more.classList.add('hidden');
    const drop = dropOneFilter();
    list.innerHTML = emptyState(t('No jobs match this search'), t(drop ? 'Together, these filters hide everything. Drop one:' : 'Try removing a filter or searching for another word.'),
      `${drop ? `<div class="flex flex-wrap justify-center gap-2 mb-4">${drop}</div>` : ''}<button ${act('clearAllFilters')} class="btn btn-secondary">${t('Clear all filters')}</button>`);
    return;
  }

  list.innerHTML = jobs.slice(0, shownJobs).map(j => jobRow(j)).join('');
  more.classList.toggle('hidden', jobs.length <= shownJobs);
  more.innerText = t('Show more jobs ({n} left)', { n: jobs.length - Math.min(shownJobs, jobs.length) });
}

function jobChips(job) {
  const chips = [];
  if (LEVELS[job.level]) chips.push(`<span class="tag ${escapeHtml(job.level)}">${t(LEVELS[job.level])}</span>`);
  if (isNewSinceVisit(job)) chips.push(`<span class="tag new">${t('New')}</span>`);
  if (noExperience(job)) chips.push(`<span class="tag good">${t('No experience needed')}</span>`);
  else if (job.min_years > 0) chips.push(`<span class="tag info">${t('{n}+ yr experience', { n: job.min_years })}</span>`);
  for (const [k, label] of Object.entries(TAGS)) {
    if (hasTag(job, k) && !(k === 'part_time' && job.level === 'student')) chips.push(`<span class="tag info">${t(label)}</span>`);
  }
  if (isStale(job)) chips.push(`<span class="tag warn">${t('Posted 2+ months ago')}</span>`);
  return chips.join('');
}

function closedChip(id) {
  const c = board.closed.get(id);
  return c
    ? `<span class="tag gone">${escapeHtml(t('Closed {t}', { t: timeAgo(Date.parse(c.closed_at)) }))}</span>`
    : `<span class="tag gone">${t('No longer listed')}</span>`;
}

function jobRow(job) {
  const live = findJob(job.id);
  const src = live || job;
  const c = live ? companyOf(live) : { id: job.company_id, name_en: job.company };
  const name = companyName(c);
  const isSaved = Boolean(saved[job.id]);
  const isApplied = Boolean(applied[job.id]);
  const url = escapeHtml(safeUrl(src.url));
  const host = hostOf(src.url);
  const meta = [
    `<button ${act('filterCompany', c.id)} class="font-bold text-strong hover:underline">${escapeHtml(name)}</button>`,
    escapeHtml(placeText(src)),
    live ? escapeHtml(dateText(live)) : ''
  ].filter(Boolean).join('<span class="sep" aria-hidden="true">·</span>');

  return `
    <article class="job-row ${live ? '' : 'is-gone'}">
      ${logoHtml('companies', c.id, name)}
      <div class="min-w-0 flex-1">
        <div class="flex items-start justify-between gap-3">
          <h3 class="job-title"><a href="${url}" target="_blank" rel="noopener" dir="auto" ${act('trackApply', job.id)}>${escapeHtml(job.title)}</a></h3>
          <button ${act('toggleSaveJob', job.id)} class="icon-btn ${isSaved ? 'on' : ''}" aria-pressed="${isSaved}" aria-label="${escapeHtml((isSaved ? t('Remove from saved') : t('Save job')) + ': ' + src.title)}" ${live || isSaved ? '' : 'disabled'}>${isSaved ? ICON_HEART_FILLED : ICON_HEART}</button>
        </div>
        <p class="text-sm muted mt-1">${meta}</p>
        <div class="flex flex-wrap items-center gap-1.5 mt-2.5">
          ${live ? jobChips(live) : closedChip(job.id)}
        </div>
        <div class="flex flex-wrap items-center gap-2 mt-3.5">
          ${live ? `<a href="${url}" target="_blank" rel="noopener" class="btn btn-primary py-2.5" ${act('trackApply', job.id)}><span class="label-long">${t('Apply on company site')}</span><span class="label-short">${t('Apply')}</span> ${ICON_EXTERNAL}</a>` : ''}
          <button ${act('toggleApplied', job.id)} class="applied-btn ${isApplied ? 'on' : ''}" aria-pressed="${isApplied}">${isApplied ? ICON_CHECK + ' ' + t('Applied') : t('Mark as applied')}</button>
          ${host ? `<span class="source-note" dir="auto">${escapeHtml(t('Direct from {x}', { x: host }))}</span>` : ''}
        </div>
      </div>
    </article>`;
}

// ---------- Rendering: companies ----------
let showAllCompanies = false;
function setCompanyScope(scope) {
  showAllCompanies = scope === 'all';
  renderCompanies();
}

function renderCompanies() {
  const el = document.getElementById('companyList');
  if (!board.companyList.length) {
    el.innerHTML = `<p class="muted">${t('Loading companies...')}</p>`;
    return;
  }

  const q = normalize(document.getElementById('companySearch').value);
  const jobCounts = {};
  board.jobs.forEach(j => { jobCounts[j.company_id] = (jobCounts[j.company_id] || 0) + 1; });

  // Hiring companies first; a search always looks through all of them.
  const hiring = board.companyList.filter(c => jobCounts[c.id]).length;
  const all = showAllCompanies || !hiring || Boolean(q);
  document.getElementById('companyScope').innerHTML = !hiring ? '' : [['hiring', t('Hiring now'), hiring, !all], ['all', t('All'), board.companyList.length, all]]
    .map(([k, label, n, on]) => `<button ${act('setCompanyScope', k)} class="${on ? 'active' : ''}" aria-pressed="${on}">${label} <span class="seg-count">${n}</span></button>`).join('');
  document.getElementById('companyScope').hidden = !hiring || Boolean(q);

  const sectorIds = board.sectors.length ? board.sectors.map(s => s.id) : [...new Set(board.companyList.map(c => c.sector))];
  const html = sectorIds.map(id => {
    const companies = board.companyList
      .filter(c => c.sector === id && (all || jobCounts[c.id]) && (!q || normalize(c.name_he + ' ' + c.name_en).includes(q)))
      .sort((a, b) => (jobCounts[b.id] || 0) - (jobCounts[a.id] || 0) || companyName(a).localeCompare(companyName(b), LANG));
    if (!companies.length) return '';

    return `
      <div>
        <h2 class="text-lg font-bold mb-3">${escapeHtml(sectorName(id))} <span class="text-sm font-normal muted">${plural(companies.length, 'company', 'companies')}</span></h2>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          ${companies.map(c => companyRow(c, jobCounts[c.id] || 0)).join('')}
        </div>
      </div>`;
  }).join('');

  el.innerHTML = html || `<p class="muted">${t('No company by that name.')}</p>`;
}

function companyRow(c, count) {
  const action = count
    ? act('filterCompany', c.id)
    : act('openExternal', c.careers_url);

  return `
    <button ${action} class="company-row">
      ${logoHtml('companies', c.id, companyName(c))}
      <span class="min-w-0 flex-1">
        <span class="block font-bold truncate">${escapeHtml(companyName(c))}</span>
        <span class="block text-[13px] ${count ? 'text-accent font-bold' : 'muted'}">${count ? plural(count, 'open job', 'open jobs') : t('No open jobs now · careers page')}</span>
      </span>
      ${count ? '' : `<span class="muted">${ICON_EXTERNAL}</span>`}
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
    <div class="stat"><b>${Object.keys(applied).length}</b><span>${t('Applications')}</span></div>
    <div class="stat"><b>${Object.keys(saved).length}</b><span>${t('Saved')}</span></div>
    <div class="stat"><b>${alerts.length}</b><span>${t('Searches')}</span></div>`;

  document.getElementById('alertList').innerHTML = alerts.length
    ? alerts.map(a => {
        const fresh = board.loaded ? newForAlert(a).length : 0;
        return `
          <div class="list-row">
            <div class="min-w-0 flex-1">
              <p class="font-bold">${escapeHtml(alertLabel({ ...EMPTY_FILTERS, ...a.filters }))}</p>
              <p class="text-sm ${fresh ? 'text-accent font-bold' : 'muted'}">${fresh ? t('{n} new since you last looked', { n: fresh }) : t('Nothing new since you last looked')}</p>
            </div>
            <button ${act('openAlert', a.id)} class="btn btn-primary btn-sm">${t('Show jobs')}</button>
            <button ${act('deleteAlert', a.id)} class="btn-ghost text-sm font-bold">${t('Delete')}</button>
          </div>`;
      }).join('')
    : `<p class="text-sm muted">${t('No saved searches yet.')}</p>`;

  const savedJobs = Object.values(saved).sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
  document.getElementById('savedList').innerHTML = savedJobs.length
    ? savedJobs.map(j => jobRow(j)).join('')
    : emptyState(t('No saved jobs yet'), t('Tap the heart on a job to save it.'), `<button ${act('showView', 'jobs')} class="btn btn-secondary">${t('Browse jobs')}</button>`);

  const appliedJobs = Object.values(applied).sort((a, b) => Date.parse(b.appliedAt) - Date.parse(a.appliedAt));
  document.getElementById('appliedList').innerHTML = appliedJobs.length
    ? appliedJobs.map(appliedRow).join('')
    : `<p class="text-sm muted">${t('No applications yet.')}</p>`;
}

function appliedRow(j) {
  const days = Math.floor((Date.now() - Date.parse(j.appliedAt)) / 864e5);
  const live = findJob(j.id);
  const nudge = j.status === 'applied' && days >= FOLLOW_UP_DAYS
    ? `<p class="text-sm text-accent font-bold mt-1">${t('No reply after {n} days? A short follow-up email often helps.', { n: days })}</p>`
    : '';
  const state = live ? '' : ` <span class="sep" aria-hidden="true">·</span> ${closedChip(j.id)}`;
  return `
    <div class="list-row">
      <div class="min-w-0 flex-1">
        <p class="font-bold" dir="auto">${escapeHtml(j.title)}</p>
        <p class="text-sm muted">${escapeHtml(live ? companyName(companyOf(live)) : (j.company || ''))} <span class="sep" aria-hidden="true">·</span> ${t('Applied {d}', { d: new Date(j.appliedAt).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) })}${state}</p>
        ${nudge}
      </div>
      <select data-change="setStatus" data-arg="${escapeHtml(j.id)}" class="field w-auto py-2" aria-label="${escapeHtml(t('Application status') + ': ' + j.title)}">
        ${Object.entries(STATUSES).map(([k, label]) => `<option value="${k}" ${j.status === k ? 'selected' : ''}>${t(label)}</option>`).join('')}
      </select>
      <a href="${escapeHtml(safeUrl(j.url))}" target="_blank" rel="noopener" class="btn-ghost text-sm font-bold">${t('Open job')}</a>
      <button ${act('toggleApplied', j.id)} class="btn-ghost text-sm font-bold muted">${t('Remove')}</button>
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
    const HE_LEVELS = { 'סטודנט': 'student', 'סטודנטית': 'student', 'סטודנטים': 'student', 'התמחות': 'intern', 'מתמחה': 'intern', 'גוניור': 'junior' };
    const level = HE_LEVELS[word] || Object.keys(LEVEL_SHORT).find(k => k === word || k + 's' === word || (k === 'intern' && word === 'internship'));
    const role = !out.role && board.roles.find(r => r.id !== 'other' && (r.id === word
      || normalize(r.name_en).split(/[ ,&]+/).includes(word) || normalize(r.name_he || '').split(/[ ,&]+/).includes(word)));
    if (level && !out.level) out.level = level;
    else if (role) out.role = role.id;
    else rest.push(word);
  }
  out.q = rest.join(' ');
  return out;
}

function heroSearch(event, inputId = 'heroInput') {
  event.preventDefault();
  const parsed = parseQuery(document.getElementById(inputId).value);
  // Count which role/level people look for, never the words they typed.
  analytics.track('Search', { role: parsed.role ? roleName(parsed.role) : '', level: LEVEL_SHORT[parsed.level] || '' });
  goJobs(parsed);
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
  const num = n => Number(n).toLocaleString(locale());

  // Returning visitors: one short line, only when there is something new
  const alertNew = alerts.reduce((sum, a) => sum + newForAlert(a).length, 0);
  const freshSince = jobs.filter(isNewSinceVisit).length;
  const wb = document.getElementById('welcomeBack');
  const msg = alertNew ? t(alertNew === 1 ? 'Welcome back: 1 new job matches your saved searches.' : 'Welcome back: {n} new jobs match your saved searches.', { n: alertNew })
    : freshSince ? t(freshSince === 1 ? 'Welcome back: 1 new job since your last visit.' : 'Welcome back: {n} new jobs since your last visit.', { n: freshSince }) : '';
  wb.hidden = !msg;
  wb.innerHTML = msg ? `${escapeHtml(msg)} <button ${alertNew ? act('showView', 'mine') : act('goJobs')}>${t('Take a look →')}</button>` : '';

  // Shortcuts: "for you" first, then the four busiest professions
  const short = name => name.split(/[,&]/)[0].trim();
  document.getElementById('heroRoles').innerHTML =
    (hasJobPrefs()
      ? `<button class="for-you" ${act('goForYou')}>${t('★ Jobs for you ({n})', { n: jobs.filter(matchesMe).length })}</button>`
      : `<button class="for-you" ${act('setProfession')}>${t('★ Set your profession')}</button>`)
    + roles.slice(0, 4).map(r => `<button ${act('goRole', r.id)}>${escapeHtml(short(roleName(r.id)))}</button>`).join('');

  document.getElementById('bandStats').innerHTML = [
    [jobs.length, t('open jobs')],
    [companies, t('companies hiring')],
    [jobs.filter(isFresh).length, t('new this week')]
  ].map(([n, label]) => `<div><b>${num(n)}</b><span>${label}</span></div>`).join('');

  document.getElementById('roleGrid').innerHTML = roles.map(r => `
    <button class="role-tile" ${act('goRole', r.id)}>
      <span class="role-icon" aria-hidden="true">${escapeHtml(ROLE_ICONS[r.id] || '•')}</span>
      <span class="role-name">${escapeHtml(roleName(r.id))}</span>
      <span class="role-count">${counts[r.id] === 1 ? t('1 job →') : t('{n} jobs →', { n: num(counts[r.id]) })}</span>
    </button>`).join('');

  const newest = jobs.slice().sort((a, b) => jobDate(b) - jobDate(a));
  document.getElementById('freshStrip').innerHTML = newest.slice(0, 10).map(j => `
    <a class="fresh-card" href="${escapeHtml(safeUrl(j.url))}" target="_blank" rel="noopener" ${act('trackApply', j.id)}>
      <span class="flex items-center gap-2">${logoHtml('companies', j.company_id, companyName(companyOf(j)), 28)}<span class="tag ${escapeHtml(j.level)}">${t(LEVELS[j.level] || '')}</span></span>
      <b dir="auto">${escapeHtml(j.title)}</b>
      <span class="fresh-meta">${escapeHtml(companyName(companyOf(j)))} · ${escapeHtml(placeText(j))}</span>
      <span class="fresh-date">${escapeHtml(dateText(j))}</span>
    </a>`).join('');
}


// ---------- For employers ----------
function contactEmail() {
  return ((window.WALL_CONFIG || {}).contactEmail || '').trim();
}

function employerMailto(topic) {
  const subject = encodeURIComponent(`Early: ${topic}`);
  const body = encodeURIComponent('Company name:\nCareers page link:\nWhat we would like:\n');
  return `mailto:${contactEmail()}?subject=${subject}&body=${body}`;
}

function contactEmployer(topic) {
  analytics.track('Employer contact', { topic });
  if (contactEmail()) {
    location.href = employerMailto(topic);
  } else {
    showToast(t('Contact details are coming soon.'));
  }
}

function renderEmployers() {
  const el = document.getElementById('employerStats');
  if (!el || !board.loaded) return;
  const auto = board.companyList.filter(c => sourceTypeOf(c) !== 'link').length;
  const counts = roleCounts();
  const topRoles = board.roles.filter(r => r.id !== 'other' && counts[r.id]).sort((a, b) => counts[b.id] - counts[a.id]).slice(0, 4);
  el.innerHTML = [
    [board.jobs.length, t('student, intern and junior jobs live now')],
    [board.companyList.length, t('Israeli companies on Early')],
    [auto, t('read automatically')]
  ].map(([n, label]) => `<div><b>${Number(n).toLocaleString(locale())}</b><span>${label}</span></div>`).join('');
  document.getElementById('employerRoles').innerText = topRoles.map(r => roleName(r.id)).join(', ');
  const has = Boolean(contactEmail());
  document.querySelectorAll('[data-contact-note]').forEach(n => { n.hidden = has; });
}

// ---------- Language switch: redraw everything scripts render ----------
function rerenderAll() {
  renderBoard();
  renderCompanies();
  renderMine();
  renderHome();
  renderEmployers();
  renderInstallState();
  renderAds();
  if (typeof renderProfileView === 'function') renderProfileView();
  if (typeof renderAccountButton === 'function') renderAccountButton();
  const page = document.body.dataset.page;
  document.title = VIEW_TITLES[page] ? `${t(VIEW_TITLES[page])} | Early` : t('Early | Student and junior jobs in Israel');
  if (page === 'people' && typeof renderPeople === 'function') renderPeople();
  if (page === 'chat' && typeof renderChat === 'function') renderChat();
}

// ---------- Click actions (see act() in js/app.js) ----------
function goRole(role) { goJobs({ role }); }
function goForYou() { goJobs({ quick: ['foryou'] }); }
async function setProfession() {
  showView('profile');
  await renderProfileView(); // the form is drawn asynchronously
  const field = document.querySelector('#profileForm select[name="profession"]');
  if (field) { field.scrollIntoView({ block: 'center' }); field.focus({ preventScroll: true }); }
}
function openExternal(url) { window.open(safeUrl(url), '_blank', 'noopener'); }

Object.assign(ACTIONS, {
  showView, goJobs, goRole, goForYou, openExternal, setProfession, trackApply, toggleSaveJob, toggleApplied, setStatus,
  setLevel, toggleQuick, setRole, setSector, clearFilter, clearAllFilters, filterCompany, setCompanyScope, openAlert, deleteAlert
});

// ---------- Start ----------
startCommunity();
readFiltersFromUrl();
routeFromHash();
renderInstallState();
renderBoard();
loadBoard();
