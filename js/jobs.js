// ===== done job board: reads the JSON the pipeline publishes in data/ =====
// ?data=<folder>/ points the board at another data folder (used for the sample data in dev/).
const DATA_BASE = new URLSearchParams(location.search).get('data') || 'data/';
const PAGE_SIZE = 25;
const NEW_DAYS = 7;
const VIEWS = ['jobs', 'companies', 'mine'];

const LEVELS = {
  student: 'משרת סטודנט',
  intern: 'התמחות',
  junior: 'ג׳וניור'
};

const LEVEL_SHORT = { student: 'סטודנט', intern: 'התמחות', junior: 'ג׳וניור' };

const REGIONS = { center: 'מרכז', north: 'צפון', south: 'דרום', jerusalem: 'ירושלים', remote: 'מהבית', other: 'אחר' };

const STATUSES = { applied: 'הגשתי', interview: 'בתהליך ראיונות', offer: 'קיבלתי הצעה', rejected: 'לא התקבלתי' };

const ICON_HEART = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20s-7-4.4-9-8.6C1.6 8.3 3.7 5 7 5c2 0 3.3 1.1 5 3 1.7-1.9 3-3 5-3 3.3 0 5.4 3.3 4 6.4-2 4.2-9 8.6-9 8.6z"/></svg>';
const ICON_HEART_FILLED = ICON_HEART.replace('fill="none"', 'fill="currentColor"');
const ICON_CHECK = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7"/></svg>';
const ICON_EXTERNAL = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
const ICON_X = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

const board = { jobs: [], companies: {}, companyList: [], sectors: [], metaCompanies: {}, updatedAt: null, loaded: false, failed: false };
const filters = { q: '', sector: '', level: '', region: '', company: '', newOnly: false, savedOnly: false };
let shownJobs = PAGE_SIZE;

// Per-visitor state, kept in this browser only
let saved = store('saved', {});       // id -> job snapshot
let applied = store('applied', {});   // id -> job snapshot + appliedAt + status
let alerts = store('alerts', []);     // [{ id, label, filters, lastSeenAt }]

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
  if (!opts.keepScroll) window.scrollTo({ top: 0, behavior: 'instant' });
}

function routeFromHash() {
  const id = location.hash.slice(1);
  if (VIEWS.includes(id)) return showView(id);
  if (id && document.getElementById(id)) return scrollToSection(id);
  showView('jobs');
}

window.addEventListener('hashchange', routeFromHash);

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
  const [jobs, companies, sectors, meta] = await Promise.allSettled(
    ['jobs.json', 'companies.json', 'sectors.json', 'meta.json'].map(fetchJson)
  );

  if (companies.status === 'fulfilled') {
    board.companyList = asList(companies.value, 'companies');
    board.companies = Object.fromEntries(board.companyList.map(c => [c.id, c]));
  }
  if (sectors.status === 'fulfilled') board.sectors = asList(sectors.value, 'sectors');
  if (meta.status === 'fulfilled') {
    board.metaCompanies = meta.value.companies || {};
    board.updatedAt = meta.value.updated_at || null;
  }
  if (jobs.status === 'fulfilled') {
    board.jobs = asList(jobs.value, 'jobs').filter(j => j && j.title && j.url);
    board.updatedAt = jobs.value.updated_at || board.updatedAt;
  } else {
    board.failed = true;
  }

  board.loaded = true;
  renderBoard();
  renderCompanies();
  renderMine();
}

// ---------- Helpers ----------
function normalize(text) {
  return String(text || '').toLowerCase().replace(/[׳'"״`]/g, '').replace(/\s+/g, ' ').trim();
}

function safeUrl(url) {
  return /^https?:\/\//i.test(url || '') ? url : '#';
}

function companyOf(job) {
  return board.companies[job.company_id] || { id: job.company_id, name_he: job.company_name || job.company_id };
}

function companyName(c) {
  return c.name_he || c.name_en || c.id || '';
}

function sectorOf(job) {
  return companyOf(job).sector || job.sector || '';
}

function sectorName(id) {
  const s = board.sectors.find(x => x.id === id) || {};
  return s.name_he || s.name || id || 'אחר';
}

function sourceTypeOf(c) {
  return c.source_type || (c.source && c.source.type) || (board.metaCompanies[c.id] || {}).source_type || 'link';
}

function jobDate(job) {
  return Date.parse(job.posted_at || job.first_seen_at) || 0;
}

function isNewJob(job) {
  const seen = Date.parse(job.first_seen_at || job.posted_at);
  return seen && Date.now() - seen < NEW_DAYS * 864e5;
}

const relTime = new Intl.RelativeTimeFormat('he', { numeric: 'auto' });

function timeAgo(ms) {
  if (!ms) return '';
  const minutes = Math.round((ms - Date.now()) / 60000);
  if (Math.abs(minutes) < 60) return relTime.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relTime.format(hours, 'hour');
  const days = Math.round(hours / 24);
  if (Math.abs(days) < 30) return relTime.format(days, 'day');
  return relTime.format(Math.round(days / 30), 'month');
}

function plural(n, one, many) {
  return n === 1 ? one : `${n.toLocaleString('he')} ${many}`;
}

function snapshot(job) {
  const c = companyOf(job);
  return { id: job.id, title: job.title, company_id: job.company_id, company: companyName(c), location: job.location || '', level: job.level || '', url: job.url };
}

function findJob(id) {
  return board.jobs.find(j => j.id === id);
}

// ---------- Filtering ----------
function matchingJobs(f = filters, ignore = '') {
  const terms = normalize(f.q).split(' ').filter(Boolean);
  return board.jobs.filter(j => {
    const c = companyOf(j);
    if (ignore !== 'sector' && f.sector && sectorOf(j) !== f.sector) return false;
    if (f.level && j.level !== f.level) return false;
    if (f.region && j.region !== f.region) return false;
    if (f.company && j.company_id !== f.company) return false;
    if (f.newOnly && !isNewJob(j)) return false;
    if (f.savedOnly && !saved[j.id]) return false;
    if (terms.length) {
      const hay = normalize([j.title, j.location, c.name_he, c.name_en, sectorName(sectorOf(j))].join(' '));
      if (!terms.every(t => hay.includes(t))) return false;
    }
    return true;
  });
}

function hasFilters(f = filters) {
  return Boolean(f.q || f.sector || f.level || f.region || f.company || f.newOnly || f.savedOnly);
}

function update(changes) {
  Object.assign(filters, changes);
  shownJobs = PAGE_SIZE;
  renderBoard();
}

function onJobSearch(value) { update({ q: value }); }
function setSector(id) { update({ sector: filters.sector === id ? '' : id }); }
function setLevel(level) { update({ level }); }
function setRegion(region) { update({ region }); }
function toggleNewOnly() { update({ newOnly: !filters.newOnly }); }
function toggleSavedOnly() { update({ savedOnly: !filters.savedOnly }); }

function filterCompany(id) {
  showView('jobs', { keepScroll: true });
  update({ company: id });
  document.getElementById('board').scrollIntoView({ behavior: 'smooth' });
}

function clearFilter(key) {
  update({ [key]: typeof filters[key] === 'boolean' ? false : '' });
}

function clearAllFilters() {
  update({ q: '', sector: '', level: '', region: '', company: '', newOnly: false, savedOnly: false });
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
    showToast('המשרה נשמרה ב״המשרות שלי״');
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
    applied[id] = { ...(job.title && job.company ? job : snapshot(job)), appliedAt: new Date().toISOString(), status: 'applied' };
    showToast('סומן כ״הגשתי״. אפשר לעדכן סטטוס ב״המשרות שלי״');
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
  renderMine();
}

// ---------- Search alerts ----------
function alertLabel(f) {
  const parts = [];
  if (f.q) parts.push(`״${f.q}״`);
  if (f.company) parts.push(companyName(board.companies[f.company] || { id: f.company }));
  if (f.sector) parts.push(sectorName(f.sector));
  if (f.level) parts.push(LEVEL_SHORT[f.level]);
  if (f.region) parts.push(REGIONS[f.region]);
  return parts.join(' · ') || 'כל המשרות';
}

function saveAlert() {
  const f = { q: filters.q.trim(), sector: filters.sector, level: filters.level, region: filters.region, company: filters.company };
  if (!f.q && !f.sector && !f.level && !f.region && !f.company) {
    showToast('קודם בוחרים תחום, סוג משרה, אזור או מילת חיפוש');
    return;
  }
  const key = JSON.stringify(f);
  if (alerts.some(a => JSON.stringify(a.filters) === key)) {
    showToast('החיפוש הזה כבר שמור כהתראה');
    return;
  }
  alerts.push({ id: Date.now().toString(36), label: alertLabel(f), filters: f, lastSeenAt: new Date().toISOString() });
  persist('alerts', alerts);
  renderMine();
  showToast('ההתראה נשמרה. משרות חדשות יופיעו ב״המשרות שלי״');
}

function newForAlert(a) {
  const since = Date.parse(a.lastSeenAt) || 0;
  return matchingJobs({ ...a.filters, newOnly: false, savedOnly: false }).filter(j => Date.parse(j.first_seen_at || j.posted_at) > since);
}

function openAlert(id) {
  const a = alerts.find(x => x.id === id);
  if (!a) return;
  a.lastSeenAt = new Date().toISOString();
  persist('alerts', alerts);
  document.getElementById('jobSearch').value = a.filters.q || '';
  showView('jobs', { keepScroll: true });
  update({ ...a.filters, newOnly: false, savedOnly: false });
  renderMine();
  document.getElementById('board').scrollIntoView({ behavior: 'smooth' });
}

function deleteAlert(id) {
  alerts = alerts.filter(a => a.id !== id);
  persist('alerts', alerts);
  renderMine();
}

// ---------- Rendering: job board ----------
function renderBoard() {
  renderStats();
  renderSectorList();
  renderLevelFilter();
  renderActiveFilters();
  renderJobList();
  document.getElementById('jobSearch').value = filters.q;
  document.getElementById('regionFilter').value = filters.region;
  document.getElementById('newOnly').checked = filters.newOnly;
  document.getElementById('savedOnly').checked = filters.savedOnly;
  document.getElementById('clearAllBtn').classList.toggle('hidden', !hasFilters());
  const active = [filters.sector, filters.level, filters.region, filters.newOnly, filters.savedOnly].filter(Boolean).length;
  document.getElementById('filtersToggle').innerText = active ? `סינון (${active})` : 'סינון';
}

function renderStats() {
  const el = document.getElementById('jobStats');
  if (!board.loaded || board.failed || !board.jobs.length) {
    el.innerHTML = '';
    return;
  }
  const companies = new Set(board.jobs.map(j => j.company_id)).size;
  const fresh = board.jobs.filter(isNewJob).length;
  el.innerHTML = [
    `<span><b class="text-[#16181D]">${board.jobs.length.toLocaleString('he')}</b> משרות פתוחות</span>`,
    `<span><b class="text-[#16181D]">${companies.toLocaleString('he')}</b> חברות מגייסות</span>`,
    fresh ? `<span><b class="text-[#16181D]">${fresh.toLocaleString('he')}</b> חדשות השבוע</span>` : '',
    board.updatedAt ? `<span>עודכן ${timeAgo(Date.parse(board.updatedAt))}</span>` : ''
  ].join('');
}

function renderSectorList() {
  const pool = matchingJobs(filters, 'sector');
  const counts = {};
  pool.forEach(j => { const s = sectorOf(j); counts[s] = (counts[s] || 0) + 1; });
  const ids = board.sectors.length ? board.sectors.map(s => s.id) : Object.keys(counts);

  document.getElementById('sectorList').innerHTML = `
    <button onclick="setSector('')" class="sector-option ${filters.sector ? '' : 'active'}"><span>כל התחומים</span><span class="count">${pool.length}</span></button>
    ${ids.map(id => `
      <button onclick="setSector('${escapeHtml(id)}')" class="sector-option ${filters.sector === id ? 'active' : ''}">
        <span>${escapeHtml(sectorName(id))}</span><span class="count">${counts[id] || 0}</span>
      </button>`).join('')}`;
}

function renderLevelFilter() {
  const options = [['', 'הכל'], ...Object.entries(LEVEL_SHORT)];
  document.getElementById('levelFilter').innerHTML = options
    .map(([k, label]) => `<button onclick="setLevel('${k}')" class="${filters.level === k ? 'active' : ''}" aria-pressed="${filters.level === k}">${label}</button>`)
    .join('');
}

function renderActiveFilters() {
  const chips = [];
  if (filters.company) chips.push(['company', 'חברה: ' + companyName(board.companies[filters.company] || { id: filters.company })]);
  if (filters.q) chips.push(['q', 'חיפוש: ' + filters.q]);
  document.getElementById('activeFilters').innerHTML = chips
    .map(([k, label]) => `<button onclick="clearFilter('${k}')" class="chip" aria-label="הסרת ${escapeHtml(label)}">${escapeHtml(label)} ${ICON_X}</button>`)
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
    count.innerText = 'טוענים משרות...';
    list.innerHTML = '<div class="p-4 space-y-3">' + '<div class="skeleton"></div>'.repeat(4) + '</div>';
    more.classList.add('hidden');
    return;
  }

  if (board.failed || !board.jobs.length) {
    count.innerText = '';
    more.classList.add('hidden');
    list.innerHTML = emptyState('המשרות בדרך',
      'העדכון האוטומטי עוד לא רץ, או שלא נמצאו כרגע משרות סטודנט וג׳וניור. בינתיים אפשר לעבור על החברות ואתרי הקריירה שלהן.',
      `<button onclick="showView('companies')" class="btn btn-secondary">לרשימת החברות</button>`);
    return;
  }

  const jobs = matchingJobs().sort((a, b) => jobDate(b) - jobDate(a));
  count.innerText = jobs.length ? (jobs.length === 1 ? 'נמצאה משרה אחת' : `נמצאו ${jobs.length.toLocaleString('he')} משרות`) : 'לא נמצאו משרות';

  if (!jobs.length) {
    more.classList.add('hidden');
    list.innerHTML = emptyState('אין משרות שמתאימות לחיפוש', 'נסו להסיר אחד הסינונים או לחפש מילה אחרת.',
      `<button onclick="clearAllFilters()" class="btn btn-secondary">ניקוי כל הסינונים</button>`);
    return;
  }

  list.innerHTML = jobs.slice(0, shownJobs).map(j => jobRow(j)).join('');
  more.classList.toggle('hidden', jobs.length <= shownJobs);
}

function jobRow(job, opts = {}) {
  const live = findJob(job.id);
  const c = live ? companyOf(live) : { id: job.company_id, name_he: job.company };
  const name = companyName(c);
  const isSaved = Boolean(saved[job.id]);
  const isApplied = Boolean(applied[job.id]);
  const id = escapeHtml(job.id);
  const meta = [
    `<button onclick="filterCompany('${escapeHtml(c.id)}')" class="font-bold text-[#16181D] hover:underline">${escapeHtml(name)}</button>`,
    job.location ? escapeHtml(job.location) : (REGIONS[job.region] || ''),
    live ? timeAgo(jobDate(live)) : ''
  ].filter(Boolean).join('<span class="mx-1.5 text-[#CDD1D9]">|</span>');

  return `
    <article class="job-row">
      <span class="company-badge" aria-hidden="true">${escapeHtml(name.trim().charAt(0))}</span>
      <div class="min-w-0 flex-1">
        <div class="flex items-start justify-between gap-3">
          <h3 class="job-title" dir="auto">${escapeHtml(job.title)}</h3>
          <button onclick="toggleSaveJob('${id}')" class="icon-btn ${isSaved ? 'on' : ''}" aria-pressed="${isSaved}" aria-label="${isSaved ? 'הסרה מהשמורות' : 'שמירת המשרה'}" ${live || isSaved ? '' : 'disabled'}>${isSaved ? ICON_HEART_FILLED : ICON_HEART}</button>
        </div>
        <p class="text-sm muted mt-1">${meta}</p>
        <div class="flex flex-wrap items-center gap-1.5 mt-2.5">
          ${LEVELS[job.level] ? `<span class="tag ${escapeHtml(job.level)}">${LEVELS[job.level]}</span>` : ''}
          ${live && isNewJob(live) ? '<span class="tag new">חדש</span>' : ''}
          ${live ? `<span class="text-xs muted">${escapeHtml(sectorName(sectorOf(live)))}</span>` : '<span class="tag gone">כבר לא מפורסמת</span>'}
        </div>
        <div class="flex flex-wrap items-center gap-2 mt-3.5">
          <a href="${escapeHtml(safeUrl(job.url))}" target="_blank" rel="noopener" class="btn btn-primary py-2.5">הגשה באתר החברה ${ICON_EXTERNAL}</a>
          <button onclick="toggleApplied('${id}')" class="applied-btn ${isApplied ? 'on' : ''}" aria-pressed="${isApplied}">${isApplied ? ICON_CHECK + ' הגשתי' : 'סימון כ״הגשתי״'}</button>
        </div>
      </div>
    </article>`;
}

// ---------- Rendering: companies ----------
function renderCompanies() {
  const el = document.getElementById('companyList');
  if (!board.companyList.length) {
    el.innerHTML = `<p class="muted">${board.loaded ? 'רשימת החברות עוד לא פורסמה.' : 'טוענים חברות...'}</p>`;
    return;
  }

  const q = normalize(document.getElementById('companySearch').value);
  const jobCounts = {};
  board.jobs.forEach(j => { jobCounts[j.company_id] = (jobCounts[j.company_id] || 0) + 1; });

  const sectorIds = board.sectors.length ? board.sectors.map(s => s.id) : [...new Set(board.companyList.map(c => c.sector))];
  const html = sectorIds.map(id => {
    const companies = board.companyList
      .filter(c => c.sector === id && (!q || normalize(c.name_he + ' ' + c.name_en).includes(q)))
      .sort((a, b) => (jobCounts[b.id] || 0) - (jobCounts[a.id] || 0) || companyName(a).localeCompare(companyName(b), 'he'));
    if (!companies.length) return '';

    return `
      <div>
        <h2 class="text-lg font-bold mb-3">${escapeHtml(sectorName(id))} <span class="text-sm font-normal muted">${plural(companies.length, 'חברה אחת', 'חברות')}</span></h2>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          ${companies.map(c => companyRow(c, jobCounts[c.id] || 0)).join('')}
        </div>
      </div>`;
  }).join('');

  el.innerHTML = html || '<p class="muted">לא נמצאו חברות בשם הזה.</p>';
}

function companyRow(c, count) {
  const auto = sourceTypeOf(c) !== 'link';
  const action = count
    ? `onclick="filterCompany('${escapeHtml(c.id)}')"`
    : `onclick="window.open('${escapeHtml(safeUrl(c.careers_url))}', '_blank', 'noopener')"`;
  const english = c.name_en && c.name_en !== c.name_he ? `<span class="text-xs muted font-normal" dir="ltr">${escapeHtml(c.name_en)}</span>` : '';

  return `
    <button ${action} class="company-row">
      <span class="company-badge" aria-hidden="true">${escapeHtml(companyName(c).trim().charAt(0))}</span>
      <span class="min-w-0 flex-1">
        <span class="block font-bold truncate">${escapeHtml(companyName(c))} ${english}</span>
        <span class="block text-[13px] ${count ? 'text-[#1D4ED8] font-bold' : 'muted'}">${count ? plural(count, 'משרה אחת', 'משרות') : 'אין כרגע משרות מתאימות, לאתר הקריירה'}</span>
        <span class="block text-xs ${auto ? 'text-[#067647]' : 'muted'}">${auto ? 'מתעדכן אוטומטית' : 'עדיין בלי עדכון אוטומטי'}</span>
      </span>
    </button>`;
}

// ---------- Rendering: my jobs ----------
function renderMine() {
  const alertNew = alerts.reduce((sum, a) => sum + newForAlert(a).length, 0);
  document.querySelectorAll('[data-badge]').forEach(b => {
    b.hidden = !alertNew;
    b.innerText = alertNew;
  });

  const stats = document.getElementById('mineStats');
  if (!stats) return;
  stats.innerHTML = `
    <div class="stat"><b>${Object.keys(saved).length}</b><span>שמורות</span></div>
    <div class="stat"><b>${Object.keys(applied).length}</b><span>הגשות</span></div>
    <div class="stat"><b>${alerts.length}</b><span>התראות</span></div>`;

  document.getElementById('alertList').innerHTML = alerts.length
    ? alerts.map(a => {
        const fresh = board.loaded ? newForAlert(a).length : 0;
        return `
          <div class="list-row">
            <div class="min-w-0 flex-1">
              <p class="font-bold">${escapeHtml(a.label)}</p>
              <p class="text-sm ${fresh ? 'text-[#1D4ED8] font-bold' : 'muted'}">${fresh ? plural(fresh, 'משרה חדשה אחת', 'משרות חדשות') + ' מאז הביקור האחרון' : 'אין משרות חדשות מאז הביקור האחרון'}</p>
            </div>
            <button onclick="openAlert('${escapeHtml(a.id)}')" class="btn btn-primary py-2">הצגת המשרות</button>
            <button onclick="deleteAlert('${escapeHtml(a.id)}')" class="btn-ghost text-sm font-bold">מחיקה</button>
          </div>`;
      }).join('')
    : '<p class="text-sm muted">עוד לא שמרת התראות.</p>';

  const savedJobs = Object.values(saved).sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
  document.getElementById('savedList').innerHTML = savedJobs.length
    ? savedJobs.map(j => jobRow(j)).join('')
    : emptyState('עוד לא שמרת משרות', 'לוחצים על הלב ליד משרה, והיא תחכה כאן.', `<button onclick="showView('jobs')" class="btn btn-secondary">למשרות</button>`);

  const appliedJobs = Object.values(applied).sort((a, b) => Date.parse(b.appliedAt) - Date.parse(a.appliedAt));
  document.getElementById('appliedList').innerHTML = appliedJobs.length
    ? appliedJobs.map(j => `
        <div class="list-row">
          <div class="min-w-0 flex-1">
            <p class="font-bold" dir="auto">${escapeHtml(j.title)}</p>
            <p class="text-sm muted">${escapeHtml(j.company || '')} <span class="mx-1.5 text-[#CDD1D9]">|</span> הוגש ${new Date(j.appliedAt).toLocaleDateString('he-IL')}</p>
          </div>
          <select onchange="setStatus('${escapeHtml(j.id)}', this.value)" class="field w-auto py-2" aria-label="סטטוס ההגשה">
            ${Object.entries(STATUSES).map(([k, label]) => `<option value="${k}" ${j.status === k ? 'selected' : ''}>${label}</option>`).join('')}
          </select>
          <a href="${escapeHtml(safeUrl(j.url))}" target="_blank" rel="noopener" class="btn-ghost text-sm font-bold">למשרה</a>
          <button onclick="toggleApplied('${escapeHtml(j.id)}')" class="btn-ghost text-sm font-bold text-[#5B616E]">הסרה</button>
        </div>`).join('')
    : '<p class="text-sm muted">עוד לא סימנת הגשות.</p>';
}

// ---------- Start ----------
routeFromHash();
renderInstallState();
loadBoard();
