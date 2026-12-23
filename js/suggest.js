// ===== Search suggestions (autocomplete) =====
// Under the home and Jobs search boxes: roles, companies (with logos), job types,
// areas and skills, in English and Hebrew. Choosing one applies it as a filter;
// free text still works as a normal search. Keyboard: ↑ ↓ Enter Esc.

const SUGGEST = { index: [], open: null };

const SUGGEST_LEVELS = [
  ['student', ['student', 'students', 'סטודנט', 'סטודנטית', 'משרת סטודנט']],
  ['intern', ['intern', 'internship', 'התמחות', 'מתמחה']],
  ['junior', ['junior', 'entry level', 'ג׳וניור', 'גוניור', 'בוגר']]
];
const SUGGEST_REGIONS = [['center', ['tel aviv', 'center', 'מרכז', 'תל אביב', 'גוש דן']], ['north', ['haifa', 'north', 'צפון', 'חיפה']], ['south', ["be'er sheva", 'south', 'דרום', 'באר שבע']], ['jerusalem', ['jerusalem', 'ירושלים']], ['remote', ['remote', 'מהבית']]];

function buildSuggestIndex() {
  const idx = [];
  const counts = {};
  for (const j of board.jobs) {
    counts['role:' + (j.role || 'other')] = (counts['role:' + (j.role || 'other')] || 0) + 1;
    counts['company:' + j.company_id] = (counts['company:' + j.company_id] || 0) + 1;
  }
  for (const r of board.roles) {
    if (r.id === 'other' || !counts['role:' + r.id]) continue;
    idx.push({ type: 'role', id: r.id, words: [r.name_en, r.name_he, r.id], n: counts['role:' + r.id] });
  }
  for (const c of board.companyList) {
    idx.push({ type: 'company', id: c.id, words: [c.name_en, c.name_he], n: counts['company:' + c.id] || 0 });
  }
  for (const [id, words] of SUGGEST_LEVELS) idx.push({ type: 'level', id, words, n: board.jobs.filter(j => j.level === id).length });
  for (const [id, words] of SUGGEST_REGIONS) idx.push({ type: 'region', id, words, n: board.jobs.filter(j => j.region === id).length });
  for (const s of board.skills) idx.push({ type: 'skill', id: s.en, words: [s.en, s.he], n: 0 });
  SUGGEST.index = idx;
}

function suggestLabel(item) {
  if (item.type === 'role') return roleName(item.id);
  if (item.type === 'company') return companyName(board.companies[item.id] || { id: item.id });
  if (item.type === 'level') return t(LEVEL_SHORT[item.id]);
  if (item.type === 'region') return t(REGIONS[item.id]);
  return LANG === 'he' ? (item.words[1] || item.words[0]) : item.words[0];
}

const SUGGEST_KIND = { role: 'Role', company: 'Company', level: 'Job type', region: 'Area', skill: 'Search' };

function suggestionsFor(text) {
  const q = normalize(text);
  if (!q) return [];
  const scored = [];
  for (const item of SUGGEST.index) {
    let best = -1;
    for (const w of item.words) {
      const n = normalize(w || '');
      if (!n) continue;
      if (n.startsWith(q)) best = Math.max(best, 3);
      else if (n.split(/[\s,&/()-]+/).some(part => part.startsWith(q))) best = Math.max(best, 2);
      else if (q.length >= 3 && n.includes(q)) best = Math.max(best, 1);
    }
    if (best < 0) continue;
    const typeBoost = { role: 0.5, company: 0.4, level: 0.6, region: 0.3, skill: 0 }[item.type];
    scored.push({ item, score: best + typeBoost + Math.min(item.n, 50) / 100 });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, 8).map(s => s.item);
}

function closeSuggest() {
  if (SUGGEST.open) {
    SUGGEST.open.box.hidden = true;
    SUGGEST.open.input.setAttribute('aria-expanded', 'false');
    SUGGEST.open.input.removeAttribute('aria-activedescendant');
    SUGGEST.open = null;
  }
}

function renderSuggest(input, box) {
  const items = suggestionsFor(input.value);
  input.removeAttribute('aria-activedescendant');
  if (!items.length) {
    box.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    SUGGEST.open = null;
    return;
  }
  SUGGEST.open = { input, box, items, active: -1 };
  box.innerHTML = items.map((it, i) => `
    <li role="option" aria-selected="false" id="${box.id}-${i}" class="suggest-item" data-i="${i}">
      ${it.type === 'company' ? logoHtml('companies', it.id, suggestLabel(it), 26) : `<span class="suggest-icon" aria-hidden="true">${{ role: '◆', level: '★', region: '⌖', skill: '⌕' }[it.type] || '•'}</span>`}
      <span class="suggest-text" dir="auto">${escapeHtml(suggestLabel(it))}</span>
      <span class="suggest-kind">${escapeHtml(t(SUGGEST_KIND[it.type]))}${it.n ? ' · ' + it.n : ''}</span>
    </li>`).join('');
  box.hidden = false;
  input.setAttribute('aria-expanded', 'true');
}

function moveSuggest(step) {
  const o = SUGGEST.open;
  if (!o) return;
  o.active = o.active < 0 && step < 0 ? o.items.length - 1 : (o.active + step + o.items.length) % o.items.length;
  o.box.querySelectorAll('.suggest-item').forEach((el, i) => {
    el.classList.toggle('on', i === o.active);
    el.setAttribute('aria-selected', String(i === o.active));
  });
  o.input.setAttribute('aria-activedescendant', `${o.box.id}-${o.active}`);
}

function pickSuggest(i) {
  const o = SUGGEST.open;
  if (!o) return;
  const it = o.items[i];
  const fromHero = o.input.id !== 'jobSearch';
  closeSuggest();
  analytics.track('Search', { pick: it.type });
  if (it.type === 'skill') {
    const text = suggestLabel(it);
    o.input.value = text;
    if (fromHero) goJobs({ q: text }); else update({ q: text });
    return;
  }
  o.input.value = '';
  const change = { role: { role: it.id }, company: { company: it.id }, level: { level: it.id }, region: { region: it.id } }[it.type];
  if (fromHero) goJobs(change);
  else update({ ...change, q: '' });
}

function attachSuggest(inputId) {
  const input = document.getElementById(inputId);
  if (!input || input.dataset.suggest) return;
  input.dataset.suggest = '1';
  const box = document.createElement('ul');
  box.id = inputId + '-suggest';
  box.className = 'suggest-box';
  box.setAttribute('role', 'listbox');
  box.hidden = true;
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', box.id);
  input.setAttribute('aria-expanded', 'false');
  input.closest('form, label').appendChild(box);

  input.addEventListener('input', () => renderSuggest(input, box));
  input.addEventListener('focus', () => { if (input.value) renderSuggest(input, box); });
  input.addEventListener('keydown', e => {
    if (!SUGGEST.open || SUGGEST.open.input !== input) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); moveSuggest(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); moveSuggest(-1); }
    else if (e.key === 'Escape') closeSuggest();
    else if (e.key === 'Enter' && SUGGEST.open.active >= 0) { e.preventDefault(); pickSuggest(SUGGEST.open.active); }
    else if (e.key === 'Enter') closeSuggest(); // plain search: show the results, not the box
  });
  // pointerdown fires before the input loses focus
  box.addEventListener('pointerdown', e => {
    const li = e.target.closest('.suggest-item');
    if (!li) return;
    e.preventDefault();
    pickSuggest(Number(li.dataset.i));
  });
  input.addEventListener('blur', () => setTimeout(() => { if (SUGGEST.open && SUGGEST.open.input === input) closeSuggest(); }, 120));
}

window.addEventListener('wall:navigate', closeSuggest);

function startSuggest() {
  buildSuggestIndex();
  attachSuggest('heroInput');
  attachSuggest('jobSearch');
}
