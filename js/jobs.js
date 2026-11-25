// ===== done job board: reads the JSON the pipeline publishes in data/ =====
// ?data=<folder>/ points the board at another data folder (used for the sample data in dev/).
const DATA_BASE = new URLSearchParams(location.search).get('data') || 'data/';
const PAGE_SIZE = 24;
const NEW_DAYS = 7;
const VIEWS = ['jobs', 'companies', 'community'];

const LEVELS = {
  student: { label: 'משרת סטודנט', short: 'סטודנט', icon: '🎓' },
  intern: { label: 'התמחות', short: 'התמחות', icon: '🧪' },
  junior: { label: 'ג׳וניור', short: 'ג׳וניור', icon: '🌱' }
};

const REGIONS = { center: 'מרכז', north: 'צפון', south: 'דרום', jerusalem: 'ירושלים', remote: 'מהבית', other: 'אחר' };

const SECTOR_COLORS = ['#5B67EA', '#E0344F', '#17804A', '#C2410C', '#0E7490', '#7C3AED', '#B45309', '#0F766E', '#BE185D', '#334155'];

const board = { jobs: [], companies: {}, companyList: [], sectors: [], metaCompanies: {}, updatedAt: null, loaded: false, failed: false };
const filters = { q: '', sector: '', level: '', region: '', company: '', newOnly: false, savedOnly: false };
let shownJobs = PAGE_SIZE;
let savedJobs = new Set(hubLoad('savedJobs', []));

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
  if (location.hash.slice(1) !== name) history.replaceState(null, '', '#' + name);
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

function sectorInfo(id) {
  const index = board.sectors.findIndex(s => s.id === id);
  const s = board.sectors[index] || {};
  return {
    id,
    name: s.name_he || s.name || id || 'אחר',
    icon: s.icon || '🏢',
    color: SECTOR_COLORS[(index < 0 ? 0 : index) % SECTOR_COLORS.length]
  };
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

// ---------- Filtering ----------
function matchingJobs(ignore = '') {
  const terms = normalize(filters.q).split(' ').filter(Boolean);
  return board.jobs.filter(j => {
    const c = companyOf(j);
    if (ignore !== 'sector' && filters.sector && sectorOf(j) !== filters.sector) return false;
    if (filters.level && j.level !== filters.level) return false;
    if (filters.region && j.region !== filters.region) return false;
    if (filters.company && j.company_id !== filters.company) return false;
    if (filters.newOnly && !isNewJob(j)) return false;
    if (filters.savedOnly && !savedJobs.has(j.id)) return false;
    if (terms.length) {
      const hay = normalize([j.title, j.location, c.name_he, c.name_en, sectorInfo(sectorOf(j)).name].join(' '));
      if (!terms.every(t => hay.includes(t))) return false;
    }
    return true;
  });
}

function resetPaging() {
  shownJobs = PAGE_SIZE;
}

function onJobSearch(value) {
  filters.q = value;
  resetPaging();
  renderBoard();
}

function setSector(id) {
  filters.sector = filters.sector === id ? '' : id;
  resetPaging();
  renderBoard();
}

function setLevel(level) {
  filters.level = level;
  resetPaging();
  renderBoard();
}

function setRegion(region) {
  filters.region = region;
  resetPaging();
  renderBoard();
}

function toggleNewOnly() {
  filters.newOnly = !filters.newOnly;
  resetPaging();
  renderBoard();
}

function toggleSavedOnly() {
  filters.savedOnly = !filters.savedOnly;
  resetPaging();
  renderBoard();
}

function filterCompany(id) {
  filters.company = id;
  resetPaging();
  showView('jobs', { keepScroll: true });
  renderBoard();
  document.getElementById('board').scrollIntoView({ behavior: 'smooth' });
}

function clearFilter(key) {
  if (key === 'q') document.getElementById('jobSearch').value = '';
  filters[key] = typeof filters[key] === 'boolean' ? false : '';
  resetPaging();
  renderBoard();
}

function clearAllFilters() {
  Object.keys(filters).forEach(k => { filters[k] = typeof filters[k] === 'boolean' ? false : ''; });
  document.getElementById('jobSearch').value = '';
  document.getElementById('regionFilter').value = '';
  resetPaging();
  renderBoard();
}

function toggleSaveJob(id) {
  if (savedJobs.has(id)) savedJobs.delete(id);
  else savedJobs.add(id);
  hubSave('savedJobs', [...savedJobs]);
  renderBoard();
}

function showMoreJobs() {
  shownJobs += PAGE_SIZE;
  renderJobList();
}

// ---------- Rendering: job board ----------
function renderBoard() {
  renderStats();
  renderSectorChips();
  renderLevelFilter();
  renderActiveFilters();
  renderJobList();
  document.getElementById('regionFilter').value = filters.region;
  document.getElementById('newOnlyBtn').classList.toggle('active', filters.newOnly);
  document.getElementById('savedOnlyBtn').classList.toggle('active', filters.savedOnly);
  document.getElementById('savedOnlyBtn').innerText = '♥ שמורות' + (savedJobs.size ? ` (${savedJobs.size})` : '');
}

function renderStats() {
  const el = document.getElementById('jobStats');
  if (!board.loaded || board.failed) {
    el.innerHTML = '';
    return;
  }
  const companiesWithJobs = new Set(board.jobs.map(j => j.company_id)).size;
  const freshCount = board.jobs.filter(isNewJob).length;
  el.innerHTML = `
    <span><b class="text-[#181938] text-sm">${board.jobs.length.toLocaleString('he')}</b> משרות פתוחות</span>
    <span><b class="text-[#181938] text-sm">${companiesWithJobs.toLocaleString('he')}</b> חברות מגייסות</span>
    ${freshCount ? `<span><b class="text-[#181938] text-sm">${freshCount.toLocaleString('he')}</b> חדשות השבוע</span>` : ''}
    ${board.updatedAt ? `<span>🔄 עודכן ${timeAgo(Date.parse(board.updatedAt))}</span>` : ''}`;
}

function renderSectorChips() {
  const el = document.getElementById('sectorChips');
  const pool = matchingJobs('sector');
  const counts = {};
  pool.forEach(j => { const s = sectorOf(j); counts[s] = (counts[s] || 0) + 1; });

  const ids = board.sectors.length ? board.sectors.map(s => s.id) : Object.keys(counts);
  el.innerHTML = `
    <button onclick="setSector('')" class="sector-chip ${filters.sector ? '' : 'active'}">✨ הכל <span class="count">${pool.length}</span></button>
    ${ids.map(id => {
      const s = sectorInfo(id);
      return `<button onclick="setSector('${escapeHtml(id)}')" class="sector-chip ${filters.sector === id ? 'active' : ''}">${s.icon} ${escapeHtml(s.name)} <span class="count">${counts[id] || 0}</span></button>`;
    }).join('')}`;
}

function renderLevelFilter() {
  const options = [['', 'הכל'], ...Object.entries(LEVELS).map(([k, v]) => [k, v.icon + ' ' + v.short])];
  document.getElementById('levelFilter').innerHTML = options
    .map(([k, label]) => `<button onclick="setLevel('${k}')" class="${filters.level === k ? 'active' : ''}">${label}</button>`)
    .join('');
}

function renderActiveFilters() {
  const chips = [];
  if (filters.company) chips.push(['company', 'חברה: ' + companyName(board.companies[filters.company] || { id: filters.company })]);
  if (filters.q) chips.push(['q', 'חיפוש: ' + filters.q]);
  document.getElementById('activeFilters').innerHTML = chips
    .map(([k, label]) => `<button onclick="clearFilter('${k}')" class="skill-tag give">${escapeHtml(label)} ✕</button>`)
    .join('');
}

function renderJobList() {
  const list = document.getElementById('jobList');
  const count = document.getElementById('resultCount');
  const more = document.getElementById('moreJobsBtn');
  const updated = document.getElementById('updatedAt');

  if (!board.loaded) {
    count.innerText = 'טוענים משרות...';
    list.innerHTML = '<div class="skeleton"></div>'.repeat(4);
    more.classList.add('hidden');
    return;
  }

  updated.innerText = board.updatedAt ? 'עודכן ' + timeAgo(Date.parse(board.updatedAt)) : '';

  if (board.failed || !board.jobs.length) {
    count.innerText = '';
    more.classList.add('hidden');
    list.innerHTML = `
      <div class="md:col-span-2 text-center py-12 px-4">
        <span class="text-4xl block mb-3">⏳</span>
        <h3 class="text-lg font-black text-[#181938] mb-1">המשרות בדרך</h3>
        <p class="text-sm text-[#64688A] mb-5">העדכון האוטומטי עוד לא רץ, או שלא נמצאו כרגע משרות סטודנט וג׳וניור. בינתיים אפשר לעבור על החברות ואתרי הקריירה שלהן.</p>
        <button onclick="showView('companies')" class="btn-outline px-6 py-3 text-xs font-bold">לרשימת החברות</button>
      </div>`;
    return;
  }

  const jobs = matchingJobs().sort((a, b) => jobDate(b) - jobDate(a));
  count.innerText = jobs.length === 1 ? 'נמצאה משרה אחת' : jobs.length ? `נמצאו ${jobs.length.toLocaleString('he')} משרות` : '';

  if (!jobs.length) {
    more.classList.add('hidden');
    list.innerHTML = `
      <div class="md:col-span-2 text-center py-12 px-4">
        <span class="text-4xl block mb-3">🔍</span>
        <h3 class="text-lg font-black text-[#181938] mb-1">לא נמצאו משרות שמתאימות לחיפוש</h3>
        <p class="text-sm text-[#64688A] mb-5">נסו להסיר אחד הסינונים או לחפש מילה אחרת.</p>
        <button onclick="clearAllFilters()" class="btn-outline px-6 py-3 text-xs font-bold">ניקוי כל הסינונים</button>
      </div>`;
    return;
  }

  list.innerHTML = jobs.slice(0, shownJobs).map(jobCard).join('');
  more.classList.toggle('hidden', jobs.length <= shownJobs);
}

function jobCard(job) {
  const c = companyOf(job);
  const s = sectorInfo(sectorOf(job));
  const level = LEVELS[job.level];
  const saved = savedJobs.has(job.id);
  const id = escapeHtml(job.id);
  const place = job.location || REGIONS[job.region] || '';
  const when = timeAgo(jobDate(job));

  return `
    <article class="job-card">
      <div class="flex items-start gap-3">
        <span class="company-badge" style="background: ${s.color}">${escapeHtml(companyName(c).trim().charAt(0))}</span>
        <div class="min-w-0 flex-1">
          <h3 class="text-[15px] font-black text-[#181938] leading-snug" dir="auto">${escapeHtml(job.title)}</h3>
          <p class="text-xs text-[#64688A] mt-1">
            <button onclick="filterCompany('${escapeHtml(c.id)}')" class="font-bold text-[#181938] hover:text-[#5B67EA]">${escapeHtml(companyName(c))}</button>
            ${place ? ' · ' + escapeHtml(place) : ''}
          </p>
        </div>
        <button onclick="toggleSaveJob('${id}')" class="save-btn ${saved ? 'saved' : ''}" aria-pressed="${saved}" aria-label="${saved ? 'הסרה מהשמורות' : 'שמירת המשרה'}">${saved ? '♥' : '♡'}</button>
      </div>
      <div class="flex flex-wrap items-center gap-1.5">
        ${level ? `<span class="level-tag ${escapeHtml(job.level)}">${level.icon} ${level.label}</span>` : ''}
        ${isNewJob(job) ? '<span class="level-tag new">✨ חדש</span>' : ''}
        <span class="text-[11px] text-[#64688A] font-semibold">${s.icon} ${escapeHtml(s.name)}</span>
        ${when ? `<span class="text-[11px] text-[#64688A] ms-auto">${when}</span>` : ''}
      </div>
      <a href="${escapeHtml(safeUrl(job.url))}" target="_blank" rel="noopener" class="apply-btn">להגשה באתר החברה ↗</a>
    </article>`;
}

// ---------- Rendering: companies ----------
function renderCompanies() {
  const el = document.getElementById('companyList');
  if (!board.companyList.length) {
    el.innerHTML = `<p class="text-sm text-[#64688A]">${board.loaded ? 'רשימת החברות עוד לא פורסמה.' : 'טוענים חברות...'}</p>`;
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
    const s = sectorInfo(id);

    return `
      <div>
        <h2 class="text-lg font-black text-[#181938] mb-3">${s.icon} ${escapeHtml(s.name)} <span class="text-xs font-bold text-[#64688A]">${companies.length} חברות</span></h2>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          ${companies.map(c => companyCard(c, s, jobCounts[c.id] || 0)).join('')}
        </div>
      </div>`;
  }).join('');

  el.innerHTML = html || '<p class="text-sm text-[#64688A]">לא נמצאו חברות בשם הזה.</p>';
}

function companyCard(c, s, count) {
  const auto = sourceTypeOf(c) !== 'link';
  const action = count
    ? `onclick="filterCompany('${escapeHtml(c.id)}')"`
    : `onclick="window.open('${escapeHtml(safeUrl(c.careers_url))}', '_blank', 'noopener')"`;
  const english = c.name_en && c.name_en !== c.name_he ? `<span class="text-[11px] text-[#64688A] font-semibold" dir="ltr">${escapeHtml(c.name_en)}</span>` : '';

  return `
    <button ${action} class="company-card">
      <span class="company-badge" style="background: ${s.color}">${escapeHtml(companyName(c).trim().charAt(0))}</span>
      <span class="min-w-0 flex-1">
        <span class="block text-sm font-black text-[#181938] truncate">${escapeHtml(companyName(c))} ${english}</span>
        <span class="block text-[11px] font-semibold ${count ? 'text-[#5B67EA]' : 'text-[#64688A]'}">
          ${count === 1 ? 'משרה אחת לסטודנטים וג׳וניורים' : count ? `${count} משרות לסטודנטים וג׳וניורים` : 'אין כרגע משרות מתאימות · לאתר הקריירה ↗'}
        </span>
      </span>
      <span class="text-[10px] font-bold ${auto ? 'text-[#17804A]' : 'text-[#64688A]'} shrink-0" title="${auto ? 'מתעדכן אוטומטית מאתר הקריירה' : 'עדיין בלי עדכון אוטומטי'}">${auto ? '✓ אוטומטי' : 'קישור'}</span>
    </button>`;
}

// ---------- Start ----------
routeFromHash();
loadBoard();
