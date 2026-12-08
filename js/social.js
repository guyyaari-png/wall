// ===== Wall community: profiles, people, connections and chat (Supabase) =====
// Works in two modes:
//  * Not configured / signed out: the profile is kept in this browser only and is used
//    to suggest "Jobs for you". No photo upload to a server, no CV sharing, no chat.
//  * Signed in (Supabase configured in js/config.js): the profile, photo and CV are
//    saved to the database and visible to signed-in members (unless hidden), plus
//    people directory, connections and chat.
// All text written by people is escaped with escapeHtml before it is shown.

const COMMUNITY = (() => {
  const cfg = window.WALL_CONFIG || {};
  const enabled = Boolean(cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase && window.supabase.createClient);
  const sb = enabled ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey) : null;
  return { enabled, sb, user: null, profile: null, signedUrls: new Map(), names: new Map(), blocks: new Set(), channel: null, chat: null };
})();

const EMPTY_PROFILE = {
  full_name: '', headline: '', about: '', city: '', region: '', profession: '', looking_for: '',
  education: [], military: [], experience: [], avatar_path: '', cv_path: '', visibility: 'members', consent_at: null,
  skills: [], languages: [], projects: [], certifications: [], links: [], open_to_work: true
};

// The local copy: used before sign-in and as a draft that moves to the account on first sign-in.
let localProfile = { ...EMPTY_PROFILE, ...store('profile', {}) };

function myProfile() {
  return COMMUNITY.profile || localProfile;
}

function signedIn() {
  return Boolean(COMMUNITY.enabled && COMMUNITY.user);
}

// ---------- Sign in / out ----------
function openSignIn() {
  if (!COMMUNITY.enabled) {
    showToast(t('Accounts are coming soon. Your profile is saved on this device for now.'));
    return;
  }
  document.getElementById('signInDialog').showModal();
}

function closeSignIn() {
  document.getElementById('signInDialog').close();
}

function requireConsent() {
  const ok = document.getElementById('consentBox').checked;
  if (!ok) showToast(t('Please agree first'));
  return ok;
}

async function signInWithEmail(event) {
  event.preventDefault();
  if (!requireConsent()) return;
  const email = document.getElementById('signInEmail').value.trim();
  if (!email) return;
  persist('consentAt', new Date().toISOString());
  const { error } = await COMMUNITY.sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname + '#profile' } });
  if (error) return showToast(t('Could not send the link: {x}', { x: error.message }));
  document.getElementById('signInStatus').innerText = t('We sent a sign-in link to {x}. Open it on this device.', { x: email });
}

async function signInWithGoogle() {
  if (!requireConsent()) return;
  persist('consentAt', new Date().toISOString());
  const { error } = await COMMUNITY.sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname + '#profile' } });
  if (error) showToast(t('Google sign-in is not available: {x}', { x: error.message }));
}

async function signOut() {
  if (!COMMUNITY.enabled) return;
  await COMMUNITY.sb.auth.signOut();
  showToast(t('Signed out'));
}

async function onSession(session) {
  COMMUNITY.user = session ? session.user : null;
  COMMUNITY.profile = null;
  if (COMMUNITY.user) {
    await loadMyProfile();
    await loadBlocks();
  } else {
    leaveChannel();
  }
  renderAccountButton();
  renderProfileView();
  refreshForYou();
  if (document.body.dataset.page === 'people') renderPeople();
  if (document.body.dataset.page === 'chat') renderChat();
}

async function loadMyProfile() {
  const { data, error } = await COMMUNITY.sb.from('profiles').select('*').eq('id', COMMUNITY.user.id).maybeSingle();
  if (error) return showToast(t('Could not load your profile: {x}', { x: error.message }));
  if (data) {
    COMMUNITY.profile = { ...EMPTY_PROFILE, ...data };
    return;
  }
  // First sign-in: move the on-device draft into the account.
  const draft = { ...EMPTY_PROFILE, ...localProfile, avatar_path: '', cv_path: '' };
  delete draft.avatar_data;
  const row = { ...draft, id: COMMUNITY.user.id, consent_at: store('consentAt', null) || new Date().toISOString() };
  if (!row.full_name) row.full_name = (COMMUNITY.user.user_metadata && COMMUNITY.user.user_metadata.full_name) || '';
  const { data: created, error: insertError } = await COMMUNITY.sb.from('profiles').insert(row).select().single();
  if (insertError) return showToast(t('Could not create your profile: {x}', { x: insertError.message }));
  COMMUNITY.profile = { ...EMPTY_PROFILE, ...created };
  showToast(t('Profile saved'));
}

async function loadBlocks() {
  const { data } = await COMMUNITY.sb.from('blocks').select('blocked').eq('blocker', COMMUNITY.user.id);
  COMMUNITY.blocks = new Set((data || []).map(b => b.blocked));
}

// ---------- Files ----------
async function signedUrl(bucket, path) {
  if (!path || !COMMUNITY.enabled) return '';
  const key = bucket + '/' + path;
  const hit = COMMUNITY.signedUrls.get(key);
  if (hit && hit.until > Date.now()) return hit.url;
  const { data, error } = await COMMUNITY.sb.storage.from(bucket).createSignedUrl(path, 3600);
  if (error || !data) return '';
  COMMUNITY.signedUrls.set(key, { url: data.signedUrl, until: Date.now() + 50 * 60000 });
  return data.signedUrl;
}

// Shrinks a photo to a 400px square JPEG before it is stored.
function squarePhoto(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const size = 400;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const s = Math.min(img.width, img.height);
      canvas.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      canvas.toBlob(b => (b ? resolve(b) : reject(new Error('could not read the photo'))), 'image/jpeg', 0.86);
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => reject(new Error('could not read the photo'));
    img.src = URL.createObjectURL(file);
  });
}

async function uploadPhoto(file) {
  if (!file) return;
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return showToast(t('Use a JPG, PNG or WEBP photo'));
  try {
    const blob = await squarePhoto(file);
    if (!signedIn()) {
      const reader = new FileReader();
      reader.onload = () => { localProfile.avatar_data = reader.result; persist('profile', localProfile); renderProfileView(); };
      reader.readAsDataURL(blob);
      return;
    }
    const path = `${COMMUNITY.user.id}/avatar.jpg`;
    const { error } = await COMMUNITY.sb.storage.from('avatars').upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
    if (error) throw error;
    COMMUNITY.signedUrls.delete('avatars/' + path);
    await saveProfileFields({ avatar_path: path }, t('Photo updated'));
  } catch (err) {
    showToast(t('Photo upload failed: {x}', { x: err.message }));
  }
}

async function uploadCv(file) {
  if (!file) return;
  if (!signedIn()) return openSignIn();
  if (file.type !== 'application/pdf') return showToast(t('Upload your CV as a PDF'));
  if (file.size > 5 * 1024 * 1024) return showToast(t('The CV must be under 5 MB'));
  const path = `${COMMUNITY.user.id}/cv.pdf`;
  const { error } = await COMMUNITY.sb.storage.from('cvs').upload(path, file, { upsert: true, contentType: 'application/pdf' });
  if (error) return showToast(t('CV upload failed: {x}', { x: error.message }));
  COMMUNITY.signedUrls.delete('cvs/' + path);
  await saveProfileFields({ cv_path: path }, t('CV uploaded'));
}

async function removeCv() {
  if (!signedIn() || !myProfile().cv_path) return;
  await COMMUNITY.sb.storage.from('cvs').remove([myProfile().cv_path]);
  await saveProfileFields({ cv_path: '' }, t('CV removed'));
}

async function openCv(userId, path) {
  const url = await signedUrl('cvs', path);
  if (url) window.open(url, '_blank', 'noopener');
  else showToast(t('Could not open the CV'));
}

// ---------- Profile editor ----------
// Profile sections, LinkedIn-style. Each field: [key, label, placeholder, datalist id (suggestions; free text still allowed)]
const LIST_FIELDS = {
  experience: { title: 'Work experience', add: 'Add a job', fields: [['company', 'Company', 'e.g. Wix', 'dl-companies'], ['title', 'Title', 'e.g. QA student'], ['start', 'From', 'e.g. 2025'], ['end', 'To', 'Leave empty if current']] },
  education: { title: 'Education', add: 'Add a school', fields: [['school', 'School or university', 'e.g. Technion', 'dl-schools'], ['degree', 'Degree', 'e.g. B.Sc.'], ['field', 'Field of study', 'e.g. Computer Science'], ['start', 'From', 'e.g. 2024'], ['end', 'To', 'e.g. 2028 (expected)']] },
  military: { title: 'Military or national service', add: 'Add service', fields: [['unit', 'Unit or framework', 'e.g. 8200, Air Force, National Service', 'dl-service'], ['role', 'Position', 'e.g. Software developer'], ['start', 'From', 'e.g. 2020'], ['end', 'To', 'e.g. 2023']] },
  projects: { title: 'Projects', add: 'Add a project', fields: [['name', 'Project', 'e.g. Final project: drone navigation'], ['link', 'Link', 'https://github.com/…'], ['description', 'What you did', 'One or two lines']] },
  certifications: { title: 'Courses and certifications', add: 'Add a certificate', fields: [['name', 'Name', 'e.g. AWS Cloud Practitioner'], ['issuer', 'Issued by', 'e.g. Amazon, Coursera'], ['year', 'Year', 'e.g. 2025']] },
  languages: { title: 'Languages', add: 'Add a language', fields: [['name', 'Language', 'e.g. English', 'dl-languages'], ['level', 'Level', 'e.g. Native, Fluent, Good']] },
  links: { title: 'Links', add: 'Add a link', fields: [['label', 'Label', 'e.g. GitHub, Portfolio, LinkedIn'], ['url', 'Address', 'https://…']] }
};

// Lists the site loads from data/ (see loadBoard in jobs.js)
function nameIn(item) {
  return LANG === 'he' ? (item.he || item.name_he || item.en || item.name_en) : (item.en || item.name_en || item.he || item.name_he);
}

// Free text -> id of a known school / company, so its logo can be shown
function matchId(list, text) {
  const n = normalize(text);
  if (!n) return '';
  const hit = (list || []).find(x => [x.name_en, x.name_he, x.id].some(v => v && normalize(v) === n));
  return hit ? hit.id : '';
}

function datalistsHtml() {
  const opts = (items) => [...new Set(items.filter(Boolean))].map(v => `<option value="${escapeHtml(v)}"></option>`).join('');
  return `
    <datalist id="dl-schools">${opts((board.schools || []).flatMap(s => [s.name_he, s.name_en]))}</datalist>
    <datalist id="dl-companies">${opts((board.companyList || []).flatMap(c => [c.name_en, c.name_he]))}</datalist>
    <datalist id="dl-service">${opts((board.service || []).flatMap(s => [s.he, s.en]))}</datalist>
    <datalist id="dl-skills">${opts((board.skills || []).filter(s => s.group !== 'Languages').map(nameIn))}</datalist>
    <datalist id="dl-languages">${opts((board.skills || []).filter(s => s.group === 'Languages').map(nameIn))}</datalist>
    <datalist id="dl-cities">${opts(['Tel Aviv', 'Jerusalem', 'Haifa', "Be'er Sheva", 'Herzliya', 'Petah Tikva', 'Ramat Gan', 'Rishon LeZion', 'Netanya', 'Rehovot', 'Holon', 'Ashdod', 'Yokneam', 'Kfar Saba', "Ra'anana", 'Modi\'in', 'תל אביב', 'ירושלים', 'חיפה', 'באר שבע', 'הרצליה', 'פתח תקווה', 'רמת גן', 'ראשון לציון', 'נתניה', 'רחובות', 'חולון', 'אשדוד', 'יקנעם', 'כפר סבא', 'רעננה', 'מודיעין'])}</datalist>`;
}

// ---------- Skills: free text chips with suggestions ----------
let draftSkills = null;

function skillChipsHtml(list) {
  return list.map(s => `<span class="skill-chip" dir="auto">${escapeHtml(s)}<button type="button" ${act('removeSkill', s)} aria-label="${escapeHtml(t('Remove {x}', { x: s }))}">×</button></span>`).join('');
}

function addSkill(text) {
  const value = String(text || '').replace(/[,;]+$/, '').trim().slice(0, 40);
  if (!value || !draftSkills) return;
  if (!draftSkills.some(s => normalize(s) === normalize(value)) && draftSkills.length < 40) draftSkills.push(value);
  document.getElementById('skillChips').innerHTML = skillChipsHtml(draftSkills);
}

function removeSkill(value) {
  if (!draftSkills) return;
  draftSkills = draftSkills.filter(s => s !== value);
  document.getElementById('skillChips').innerHTML = skillChipsHtml(draftSkills);
}

function onSkillKey(event) {
  const input = event.target;
  if (event.key === 'Enter' || event.key === ',') {
    event.preventDefault();
    addSkill(input.value);
    input.value = '';
  }
}

function onSkillInput(event) {
  // Picking a suggestion from the list adds it right away
  const input = event.target;
  const known = (board.skills || []).some(s => [s.en, s.he].includes(input.value));
  if (known || /,$/.test(input.value)) {
    addSkill(input.value);
    input.value = '';
  }
}

function profileFormValues() {
  const f = document.getElementById('profileForm');
  const val = name => (f.elements[name] ? String(f.elements[name].value || '').trim() : '');
  const out = {
    full_name: val('full_name').slice(0, 80),
    headline: val('headline').slice(0, 140),
    about: val('about').slice(0, 1500),
    city: val('city').slice(0, 60),
    region: val('region'),
    profession: val('profession'),
    looking_for: val('looking_for'),
    visibility: f.elements.visibility && f.elements.visibility.checked ? 'hidden' : 'members',
    open_to_work: Boolean(f.elements.open_to_work && f.elements.open_to_work.checked),
    skills: (draftSkills || []).slice(0, 40)
  };
  // Whatever is still typed in the skill box counts too
  const pending = val('skill_input');
  if (pending && !out.skills.some(s => normalize(s) === normalize(pending))) out.skills.push(pending.slice(0, 40));
  for (const [key, def] of Object.entries(LIST_FIELDS)) {
    out[key] = [...f.querySelectorAll(`[data-list="${key}"] .entry`)].map(entry => {
      const item = {};
      for (const [k] of def.fields) item[k] = String(entry.querySelector(`[data-k="${k}"]`).value || '').trim().slice(0, k === 'description' ? 200 : 120);
      if (item.url && !/^https?:\/\//i.test(item.url)) item.url = 'https://' + item.url;
      if (item.link && !/^https?:\/\//i.test(item.link)) item.link = 'https://' + item.link;
      if (key === 'education') item.school_id = matchId(board.schools, item.school);
      if (key === 'experience') item.company_id = matchId(board.companyList, item.company);
      return item;
    }).filter(item => Object.entries(item).some(([k, v]) => v && !k.endsWith('_id'))).slice(0, 12);
  }
  return out;
}

async function saveProfileFields(fields, message) {
  if (!signedIn()) {
    localProfile = { ...localProfile, ...fields };
    persist('profile', localProfile);
    showToast(message || t('Profile saved on this device.'));
  } else {
    const { data, error } = await COMMUNITY.sb.from('profiles').update(fields).eq('id', COMMUNITY.user.id).select().single();
    if (error) return showToast(t('Could not save: {x}', { x: error.message }));
    COMMUNITY.profile = { ...EMPTY_PROFILE, ...data };
    showToast(message || t('Profile saved'));
  }
  renderProfileView();
  renderAccountButton();
  refreshForYou();
}

function saveProfile(event) {
  event.preventDefault();
  saveProfileFields(profileFormValues());
}

function addListEntry(key) {
  const box = document.querySelector(`[data-list="${key}"]`);
  box.insertAdjacentHTML('beforeend', listEntryHtml(key, {}));
}

function removeListEntry(btn) {
  btn.closest('.entry').remove();
}

function listEntryHtml(key, item) {
  return `
    <div class="entry">
      ${LIST_FIELDS[key].fields.map(([k, label, ph, list]) => `
        <label class="entry-field"><span>${t(label)}</span>
          <input class="field" data-k="${k}" value="${escapeHtml(item[k] || '')}" placeholder="${escapeHtml(t(ph))}" maxlength="${k === 'description' ? 200 : 120}" ${list ? `list="${list}"` : ''} dir="${k === 'url' || k === 'link' ? 'ltr' : 'auto'}">
        </label>`).join('')}
      <button type="button" class="btn-ghost text-sm font-bold entry-remove" onclick="removeListEntry(this)">${t('Remove')}</button>
    </div>`;
}

function optionList(pairs, selected, empty) {
  return `<option value="">${empty}</option>` + pairs.map(([v, l]) => `<option value="${escapeHtml(v)}" ${v === selected ? 'selected' : ''}>${escapeHtml(l)}</option>`).join('');
}

function roleOptions(selected) {
  const roles = (board.roles || []).filter(r => r.id !== 'other');
  return optionList(roles.map(r => [r.id, roleName(r.id)]), selected, t('Choose your profession'));
}

function regionOptions(selected) {
  return optionList([['center', t('Center (Tel Aviv area)')], ['north', t('North (Haifa area)')], ['south', t("South (Be'er Sheva area)")], ['jerusalem', t('Jerusalem area')], ['remote', t('Remote only')]], selected, t('Where do you want to work?'));
}

async function avatarHtml(p, size = 96, userId = '') {
  let src = p.avatar_data || '';
  if (!src && p.avatar_path) src = await signedUrl('avatars', p.avatar_path);
  const initial = escapeHtml((p.full_name || '?').trim().charAt(0).toUpperCase() || '?');
  return src
    ? `<img class="avatar" src="${escapeHtml(src)}" alt="" width="${size}" height="${size}" style="width:${size}px;height:${size}px">`
    : `<span class="avatar avatar-empty" style="width:${size}px;height:${size}px;font-size:${Math.round(size / 2.6)}px" aria-hidden="true">${initial}</span>`;
}

async function renderProfileView() {
  const el = document.getElementById('profileBody');
  if (!el) return;
  const p = myProfile();
  const account = signedIn()
    ? `<div class="notice"><b>${escapeHtml(t('Signed in as {x}.', { x: COMMUNITY.user.email || '' }))}</b> ${p.visibility === 'hidden' ? t('Hidden from others.') : t('Visible to members and recruiters.')} <button type="button" class="btn-ghost font-bold" onclick="signOut()">${t('Sign out')}</button></div>`
    : `<div class="notice"><b>${t('Saved on this device only.')}</b> ${COMMUNITY.enabled ? t('Sign in to share your profile and CV with recruiters and join the chat.') : t('Accounts, CV sharing and chat are coming soon.')} ${COMMUNITY.enabled ? `<button type="button" class="btn btn-primary btn-sm" onclick="openSignIn()">${t('Sign in')}</button>` : ''}</div>`;

  draftSkills = Array.isArray(p.skills) ? [...p.skills] : [];
  el.innerHTML = `
    ${account}
    ${datalistsHtml()}
    <form id="profileForm" class="profile-form" onsubmit="saveProfile(event)">
      <section class="panel p-5 sm:p-7 profile-card">
        <div class="profile-top">
          <div class="profile-photo">
            ${await avatarHtml(p, 104)}
            <label class="btn btn-secondary btn-sm cursor-pointer">${t('Photo')}<input type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" onchange="uploadPhoto(this.files[0]); this.value=''"></label>
          </div>
          <div class="profile-main">
            <label class="entry-field"><span>${t('Full name')}</span><input class="field" name="full_name" value="${escapeHtml(p.full_name)}" maxlength="80" ${signedIn() ? 'required' : ''} dir="auto"></label>
            <label class="entry-field"><span>${t('Headline')}</span><input class="field" name="headline" value="${escapeHtml(p.headline)}" maxlength="140" placeholder="${escapeHtml(t('e.g. 3rd-year CS student at Tel Aviv University'))}" dir="auto"></label>
          </div>
        </div>
        <div class="grid sm:grid-cols-2 gap-4 mt-5">
          <label class="entry-field"><span>${t("What's your profession?")}</span><select class="field" name="profession">${roleOptions(p.profession)}</select></label>
          <label class="entry-field"><span>${t("I'm looking for")}</span><select class="field" name="looking_for">${optionList([['student', t('A student job')], ['intern', t('An internship')], ['junior', t('A junior role')]], p.looking_for, t('Any of these'))}</select></label>
          <label class="entry-field"><span>${t('Where are you from?')}</span><input class="field" name="city" value="${escapeHtml(p.city)}" maxlength="60" placeholder="${escapeHtml(t('City, e.g. Haifa'))}" list="dl-cities" dir="auto"></label>
          <label class="entry-field"><span>${t('Where do you want to work?')}</span><select class="field" name="region">${regionOptions(p.region)}</select></label>
        </div>
        <label class="entry-field mt-4"><span>${t('About you')}</span><textarea class="field" name="about" rows="4" maxlength="1500" placeholder="${escapeHtml(t("A few lines about you, your skills and what you're looking for"))}" dir="auto">${escapeHtml(p.about)}</textarea></label>
        <label class="check-row mt-4 open-to-work"><input type="checkbox" name="open_to_work" ${p.open_to_work !== false ? 'checked' : ''}> <span><b>${t('Open to work')}</b> · ${t('Recruiters see that you are looking')}</span></label>
      </section>

      <section class="panel p-5 sm:p-7">
        <h2 class="text-lg font-bold mb-1">${t('What do you do?')}</h2>
        <p class="text-sm muted mb-3">${t('Skills, tools and topics, in your own words. Press Enter after each one.')}</p>
        <div id="skillChips" class="skill-chips">${skillChipsHtml(draftSkills)}</div>
        <input class="field mt-3" name="skill_input" list="dl-skills" maxlength="40" placeholder="${escapeHtml(t('e.g. Python, Figma, Customer service'))}" dir="auto" onkeydown="onSkillKey(event)" oninput="onSkillInput(event)">
      </section>

      ${Object.entries(LIST_FIELDS).map(([key, def]) => `
        <section class="panel p-5 sm:p-7">
          <div class="flex items-center justify-between gap-3 mb-3"><h2 class="text-lg font-bold">${t(def.title)}</h2>
            <button type="button" class="btn btn-secondary btn-sm" ${act('addListEntry', key)}>+ ${t(def.add)}</button></div>
          <div data-list="${key}" class="space-y-3">${(p[key] && p[key].length ? p[key] : [{}]).map(item => listEntryHtml(key, item)).join('')}</div>
        </section>`).join('')}

      ${COMMUNITY.enabled ? `<section class="panel p-5 sm:p-7">
        <h2 class="text-lg font-bold mb-1">${t('CV')}</h2>
        <p class="text-sm muted mb-4">${t('PDF, up to 5 MB. Signed-in members and recruiters can open it.')}</p>
        <div class="flex flex-wrap items-center gap-3">
          ${p.cv_path ? `<button type="button" class="btn btn-secondary btn-sm" ${act('openCv', COMMUNITY.user ? COMMUNITY.user.id : '', p.cv_path)}>${t('Open my CV')}</button><button type="button" class="btn-ghost text-sm font-bold" onclick="removeCv()">${t('Remove')}</button>` : ''}
          <label class="btn btn-secondary btn-sm cursor-pointer">${p.cv_path ? t('Replace CV') : t('Upload CV')}<input type="file" accept="application/pdf" class="sr-only" onchange="uploadCv(this.files[0]); this.value=''"></label>
          ${signedIn() ? '' : `<span class="text-sm muted">${t('Needs sign-in.')}</span>`}
        </div>
      </section>` : ''}

      ${signedIn() ? `
      <section class="panel p-5 sm:p-7">
        <h2 class="text-lg font-bold mb-3">${t('Privacy')}</h2>
        <label class="check-row"><input type="checkbox" name="visibility" ${p.visibility === 'hidden' ? 'checked' : ''}> ${t('Hide my profile and CV from other members')}</label>
        <p class="text-sm muted mt-3">${t('Deleting your account removes your profile, photo, CV, connections and messages.')}</p>
        <button type="button" class="btn-ghost text-sm font-bold mt-2 danger" onclick="deleteMyAccount()">${t('Delete my account')}</button>
      </section>` : ''}

      <div class="profile-save">
        <button type="submit" class="btn btn-primary">${t('Save profile')}</button>
        <button type="button" class="btn btn-secondary" ${act('previewMyProfile')}>${t('Preview')}</button>
        <button type="button" class="btn btn-secondary" onclick="showView('mine')">${t('My jobs')}</button>
      </div>
    </form>`;
}

async function deleteMyAccount() {
  if (!signedIn()) return;
  if (!window.confirm(t('Delete your Wall account? Your profile, photo, CV, connections and messages will be removed. This cannot be undone.'))) return;
  const p = myProfile();
  const files = [];
  if (p.avatar_path) files.push(['avatars', p.avatar_path]);
  if (p.cv_path) files.push(['cvs', p.cv_path]);
  for (const [bucket, path] of files) await COMMUNITY.sb.storage.from(bucket).remove([path]);
  const { error } = await COMMUNITY.sb.rpc('delete_my_account');
  if (error) return showToast(t('Could not delete the account: {x}', { x: error.message }));
  await COMMUNITY.sb.auth.signOut();
  localProfile = { ...EMPTY_PROFILE };
  persist('profile', localProfile);
  showToast(t('Your account was deleted'));
  showView('home');
}

// ---------- Jobs for you ----------
function hasJobPrefs() {
  const p = myProfile();
  return Boolean(p.profession || p.region);
}

function matchesMe(job) {
  const p = myProfile();
  if (p.profession && (job.role || 'other') !== p.profession) return false;
  if (p.region && p.region !== 'remote' && job.region !== p.region && job.region !== 'remote') return false;
  if (p.region === 'remote' && job.region !== 'remote') return false;
  if (p.looking_for && job.level !== p.looking_for) return false;
  return true;
}

function refreshForYou() {
  if (typeof renderBoard === 'function' && board.loaded) renderBoard();
  if (typeof renderHome === 'function' && board.loaded) renderHome();
}

// ---------- Header account button ----------
async function renderAccountButton() {
  const btn = document.getElementById('accountBtn');
  if (!btn) return;
  const p = myProfile();
  if (signedIn() || p.full_name) {
    btn.innerHTML = await avatarHtml(p, 32);
    btn.setAttribute('aria-label', t('My profile'));
    btn.onclick = () => showView('profile');
  } else {
    const label = COMMUNITY.enabled ? t('Sign in') : t('Profile');
    btn.innerHTML = `<span class="account-label">${label}</span>`;
    btn.setAttribute('aria-label', label);
    btn.onclick = () => (COMMUNITY.enabled ? openSignIn() : showView('profile'));
  }
}

// ---------- People directory ----------
function signInGate(what) {
  return `
    <div class="panel text-center py-14 px-6">
      <h3 class="text-xl font-bold mb-2">${t(what)}</h3>
      <p class="muted mb-6 max-w-md mx-auto">${COMMUNITY.enabled ? t('Profiles and chat are for signed-in members.') : t('Accounts and chat are coming soon. Set up your profile on this device meanwhile.')}</p>
      ${COMMUNITY.enabled ? `<button class="btn btn-primary" onclick="openSignIn()">${t('Sign in')}</button>` : `<button class="btn btn-primary" onclick="showView('profile')">${t('Set up my profile')}</button>`}
    </div>`;
}

let peopleTimer = null;
function onPeopleSearch() {
  clearTimeout(peopleTimer);
  peopleTimer = setTimeout(renderPeople, 250);
}

async function renderPeople() {
  const el = document.getElementById('peopleList');
  if (!el) return;
  const roleSel = document.getElementById('peopleRole');
  if (roleSel && roleSel.options.length <= 1) roleSel.innerHTML = roleOptions(roleSel.value).replace(t('Choose your profession'), t('All professions'));
  if (!signedIn()) {
    el.innerHTML = signInGate('Sign in to meet other students and recruiters');
    return;
  }
  el.innerHTML = '<div class="skeleton"></div>';
  const q = document.getElementById('peopleSearch').value.trim();
  const role = roleSel.value;
  const region = document.getElementById('peopleRegion').value;
  let query = COMMUNITY.sb.from('profiles')
    .select('id, full_name, headline, city, region, profession, education, avatar_path, cv_path, skills, open_to_work')
    .neq('id', COMMUNITY.user.id)
    .order('updated_at', { ascending: false })
    .limit(60);
  if (role) query = query.eq('profession', role);
  if (region) query = query.eq('region', region);
  if (q) {
    const safe = q.replace(/[%,()]/g, ' ').slice(0, 40);
    // Name, headline, city, or an exact skill ("Python")
    const skill = safe.replace(/[{}"]/g, '').trim();
    query = query.or(`full_name.ilike.%${safe}%,headline.ilike.%${safe}%,city.ilike.%${safe}%,skills.cs.{"${skill}"}`);
  }
  const { data, error } = await query;
  if (error) {
    el.innerHTML = `<p class="muted">${escapeHtml(t('Could not load people: {x}', { x: error.message }))}</p>`;
    return;
  }
  const people = (data || []).filter(p => !COMMUNITY.blocks.has(p.id));
  if (!people.length) {
    el.innerHTML = `<p class="muted py-8 text-center">${t('No one matches yet. Invite your classmates!')}</p>`;
    return;
  }
  const cards = await Promise.all(people.map(async p => {
    COMMUNITY.names.set(p.id, p.full_name);
    const school = (p.education || [])[0];
    return `
      <button class="person-card" ${act('openPerson', p.id)}>
        ${await avatarHtml(p, 56)}
        <span class="min-w-0 flex-1">
          <span class="block font-bold truncate" dir="auto">${escapeHtml(p.full_name || t('Wall member'))}</span>
          <span class="block text-sm muted truncate" dir="auto">${escapeHtml(p.headline || roleName(p.profession) || '')}</span>
          <span class="block text-xs text-subtle truncate" dir="auto">${[p.profession ? roleName(p.profession) : '', p.city, school && school.school].filter(Boolean).map(escapeHtml).join(' · ')}</span>
        </span>
        ${p.cv_path ? '<span class="tag info">CV</span>' : ''}
      </button>`;
  }));
  el.innerHTML = `<div class="people-grid">${cards.join('')}</div>`;
}

// ---------- One person's profile ----------
async function openPerson(id) {
  showView('person');
  const el = document.getElementById('personBody');
  el.innerHTML = '<div class="skeleton"></div>';
  if (!signedIn()) {
    el.innerHTML = signInGate('Sign in to see profiles');
    return;
  }
  const { data: p, error } = await COMMUNITY.sb.from('profiles').select('*').eq('id', id).maybeSingle();
  if (error || !p) {
    el.innerHTML = `<p class="muted">${t('This profile is hidden or no longer exists.')}</p>`;
    return;
  }
  const conn = await connectionWith(id);
  const connBtn = id === COMMUNITY.user.id ? '' :
    !conn ? `<button class="btn btn-primary" ${act('requestConnection', id)}>${t('Connect')}</button>` :
    conn.status === 'accepted' ? `<span class="tag good">${t('Connected')}</span>` :
    conn.addressee === COMMUNITY.user.id ? `<button class="btn btn-primary" ${act('acceptConnection', id)}>${t('Accept connection')}</button>` :
    `<span class="tag info">${t('Request sent')}</span>`;
  el.innerHTML = `
    <section class="panel p-6 sm:p-8 person-head">
      ${await avatarHtml(p, 112)}
      <div class="min-w-0 flex-1">
        ${profileHeadHtml(p)}
        <div class="flex flex-wrap gap-2 mt-5">
          ${connBtn}
          ${id !== COMMUNITY.user.id ? `<button class="btn btn-secondary" ${act('messagePerson', id)}>${t('Message')}</button>` : ''}
          ${p.cv_path ? `<button class="btn btn-secondary" ${act('openCv', id, p.cv_path)}>${t('Open CV')}</button>` : ''}
        </div>
      </div>
    </section>
    ${profileSectionsHtml(p)}
    ${id !== COMMUNITY.user.id ? `<p class="text-sm text-subtle"><button class="btn-ghost text-sm" ${act('reportItem', 'profile', id)}>${t('Report profile')}</button> · <button class="btn-ghost text-sm" ${act('blockPerson', id)}>${COMMUNITY.blocks.has(id) ? t('Unblock') : t('Block')}</button></p>` : ''}`;
}

// ---------- Profile display (person page and "Preview my profile") ----------
function profileHeadHtml(p) {
  return `
    <h1 class="display-3" dir="auto">${escapeHtml(p.full_name || t('Wall member'))}</h1>
    ${p.open_to_work !== false ? `<span class="open-badge">● ${t('Open to work')}</span>` : ''}
    <p class="text-lg muted mt-1" dir="auto">${escapeHtml(p.headline || '')}</p>
    <p class="text-sm text-subtle mt-2" dir="auto">${[p.profession ? roleName(p.profession) : '', p.city, p.looking_for ? t('Looking for: {x}', { x: t(LEVEL_SHORT[p.looking_for] || '') }) : ''].filter(Boolean).map(escapeHtml).join(' · ')}</p>`;
}

function profileSectionsHtml(p) {
  const years = i => [i.start, i.end].filter(Boolean).map(escapeHtml).join(' – ');
  const list = (title, items, row) => Array.isArray(items) && items.length ? `
    <section class="panel p-5 sm:p-6"><h2 class="text-lg font-bold mb-4">${t(title)}</h2>
      <ul class="profile-list">${items.map(i => `<li>${row(i)}</li>`).join('')}</ul></section>` : '';
  const link = (url, text) => /^https?:\/\//i.test(url || '') ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener nofollow ugc" class="text-accent" dir="ltr">${escapeHtml(text || url)}</a>` : escapeHtml(text || '');
  const skills = Array.isArray(p.skills) ? p.skills : [];
  return `
    ${p.about ? `<section class="panel p-5 sm:p-6"><h2 class="text-lg font-bold mb-2">${t('About')}</h2><p class="muted whitespace-pre-line" dir="auto">${escapeHtml(p.about)}</p></section>` : ''}
    ${skills.length ? `<section class="panel p-5 sm:p-6"><h2 class="text-lg font-bold mb-3">${t('What do you do?')}</h2><div class="skill-chips">${skills.map(x => `<span class="skill-chip" dir="auto">${escapeHtml(x)}</span>`).join('')}</div></section>` : ''}
    ${list('Work experience', p.experience, i => `${logoHtml('companies', i.company_id || matchId(board.companyList, i.company), i.company, 40)}<div dir="auto"><b>${escapeHtml(i.title || '')}</b><div class="muted">${escapeHtml(i.company || '')}</div><div class="text-subtle text-sm">${years(i)}</div></div>`)}
    ${list('Education', p.education, i => `${logoHtml('schools', i.school_id || matchId(board.schools, i.school), i.school, 40)}<div dir="auto"><b>${escapeHtml(i.school || '')}</b><div class="muted">${[i.degree, i.field].filter(Boolean).map(escapeHtml).join(', ')}</div><div class="text-subtle text-sm">${years(i)}</div></div>`)}
    ${list('Military or national service', p.military, i => `<span class="company-badge" style="width:40px;height:40px" aria-hidden="true">★</span><div dir="auto"><b>${escapeHtml(i.unit || '')}</b><div class="muted">${escapeHtml(i.role || '')}</div><div class="text-subtle text-sm">${years(i)}</div></div>`)}
    ${list('Projects', p.projects, i => `<div dir="auto"><b>${link(i.link, i.name)}</b><div class="muted">${escapeHtml(i.description || '')}</div></div>`)}
    ${list('Courses and certifications', p.certifications, i => `<div dir="auto"><b>${escapeHtml(i.name || '')}</b><div class="muted">${[i.issuer, i.year].filter(Boolean).map(escapeHtml).join(' · ')}</div></div>`)}
    ${list('Languages', p.languages, i => `<div dir="auto"><b>${escapeHtml(i.name || '')}</b><span class="muted"> · ${escapeHtml(i.level || '')}</span></div>`)}
    ${list('Links', p.links, i => `<div>${link(i.url, i.label || i.url)}</div>`)}`;
}

async function previewMyProfile() {
  const p = { ...myProfile(), ...(document.getElementById('profileForm') ? profileFormValues() : {}) };
  const box = document.getElementById('profilePreview');
  box.innerHTML = `
    <section class="panel p-6 sm:p-8 person-head">
      ${await avatarHtml(p, 112)}
      <div class="min-w-0 flex-1">${profileHeadHtml(p)}</div>
    </section>
    ${profileSectionsHtml(p)}`;
  document.getElementById('previewDialog').showModal();
}

// Leaving the page (Back button, a link) closes the preview.
window.addEventListener('hashchange', () => {
  const d = document.getElementById('previewDialog');
  if (d && d.open) d.close();
});

// ---------- Connections ----------
async function connectionWith(id) {
  const me = COMMUNITY.user.id;
  const { data } = await COMMUNITY.sb.from('connections').select('*')
    .or(`and(requester.eq.${me},addressee.eq.${id}),and(requester.eq.${id},addressee.eq.${me})`).limit(1);
  return (data || [])[0] || null;
}

async function requestConnection(id) {
  const { error } = await COMMUNITY.sb.from('connections').insert({ requester: COMMUNITY.user.id, addressee: id });
  if (error) return showToast(t('Could not send the request: {x}', { x: error.message }));
  showToast(t('Connection request sent'));
  openPerson(id);
}

async function acceptConnection(id) {
  const { error } = await COMMUNITY.sb.from('connections').update({ status: 'accepted' }).eq('requester', id).eq('addressee', COMMUNITY.user.id);
  if (error) return showToast(t('Could not accept: {x}', { x: error.message }));
  showToast(t('You are now connected'));
  openPerson(id);
}

// ---------- Safety ----------
async function reportItem(type, id) {
  const reason = window.prompt(t('What is wrong? (optional)'));
  if (reason === null) return;
  const { error } = await COMMUNITY.sb.from('reports').insert({ target_type: type, target_id: String(id), reason: reason.slice(0, 500) });
  showToast(error ? t('Could not send the report') : t('Thanks, we will look into it'));
}

async function blockPerson(id) {
  if (COMMUNITY.blocks.has(id)) {
    await COMMUNITY.sb.from('blocks').delete().eq('blocker', COMMUNITY.user.id).eq('blocked', id);
    COMMUNITY.blocks.delete(id);
    showToast(t('Unblocked'));
  } else {
    if (!window.confirm(t('Block this person? You will not see their messages and they cannot message you.'))) return;
    await COMMUNITY.sb.from('blocks').insert({ blocker: COMMUNITY.user.id, blocked: id });
    COMMUNITY.blocks.add(id);
    showToast(t('Blocked'));
  }
  openPerson(id);
}

// ---------- Chat ----------
async function messagePerson(id) {
  const me = COMMUNITY.user.id;
  const [a, b] = me < id ? [me, id] : [id, me];
  let { data } = await COMMUNITY.sb.from('conversations').select('*').eq('user_a', a).eq('user_b', b).maybeSingle();
  if (!data) {
    const res = await COMMUNITY.sb.from('conversations').insert({ user_a: a, user_b: b }).select().single();
    if (res.error) return showToast(t('Could not start the chat: {x}', { x: res.error.message }));
    data = res.data;
  }
  COMMUNITY.chat = { kind: 'dm', id: data.id, other: id };
  showView('chat');
}

function openRoom(id) {
  COMMUNITY.chat = { kind: 'room', id };
  renderChat();
}

function openConversation(id, other) {
  COMMUNITY.chat = { kind: 'dm', id, other };
  renderChat();
}

function leaveChannel() {
  if (COMMUNITY.channel) {
    COMMUNITY.sb.removeChannel(COMMUNITY.channel);
    COMMUNITY.channel = null;
  }
}

async function namesFor(ids) {
  const missing = [...new Set(ids)].filter(id => !COMMUNITY.names.has(id));
  if (missing.length) {
    const { data } = await COMMUNITY.sb.from('profiles').select('id, full_name').in('id', missing);
    for (const p of data || []) COMMUNITY.names.set(p.id, p.full_name || t('Wall member'));
    for (const id of missing) if (!COMMUNITY.names.has(id)) COMMUNITY.names.set(id, t('Wall member'));
  }
}

function messageHtml(m) {
  const mine = m.sender_id === COMMUNITY.user.id;
  const name = mine ? t('You') : COMMUNITY.names.get(m.sender_id) || t('Wall member');
  const time = new Date(m.created_at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  return `
    <div class="msg ${mine ? 'mine' : ''}" data-id="${escapeHtml(String(m.id))}">
      <div class="msg-meta">${mine ? '' : `<button class="msg-name" ${act('openPerson', m.sender_id)}>${escapeHtml(name)}</button>`}<span>${escapeHtml(time)}</span>
        ${mine ? '' : `<button class="msg-report" ${act('reportItem', 'message', String(m.id))} aria-label="${escapeHtml(t('Report message'))}">⚑</button>`}</div>
      <div class="msg-body" dir="auto">${escapeHtml(m.body)}</div>
    </div>`;
}

function roomName(r) {
  if (LANG !== 'he') return r.name;
  return r.id === 'general' ? 'כללי' : roleName(r.id) || r.name;
}

async function renderChat() {
  const el = document.getElementById('chatBody');
  if (!el) return;
  if (!signedIn()) {
    el.innerHTML = signInGate('Sign in to join the chat');
    return;
  }
  const me = COMMUNITY.user.id;
  const [{ data: rooms }, { data: convs }] = await Promise.all([
    COMMUNITY.sb.from('rooms').select('*').order('sort'),
    COMMUNITY.sb.from('conversations').select('*').order('last_at', { ascending: false }).limit(50)
  ]);
  const others = (convs || []).map(c => (c.user_a === me ? c.user_b : c.user_a));
  await namesFor(others);
  if (!COMMUNITY.chat) {
    const myRoom = myProfile().profession && (rooms || []).some(r => r.id === myProfile().profession) ? myProfile().profession : 'general';
    COMMUNITY.chat = { kind: 'room', id: myRoom };
  }
  const cur = COMMUNITY.chat;
  const title = cur.kind === 'room'
    ? escapeHtml(roomName((rooms || []).find(r => r.id === cur.id) || { name: t('Room') }))
    : escapeHtml(COMMUNITY.names.get(cur.other) || t('Private chat'));

  el.innerHTML = `
    <div class="chat">
      <aside class="chat-side">
        <p class="chat-label">${t('Rooms')}</p>
        ${(rooms || []).map(r => `<button class="chat-item ${cur.kind === 'room' && cur.id === r.id ? 'on' : ''}" ${act('openRoom', r.id)}># ${escapeHtml(roomName(r))}</button>`).join('')}
        <p class="chat-label mt-4">${t('Private messages')}</p>
        ${(convs || []).length ? (convs || []).map(c => {
          const other = c.user_a === me ? c.user_b : c.user_a;
          return `<button class="chat-item ${cur.kind === 'dm' && cur.id === c.id ? 'on' : ''}" ${act('openConversation', c.id, other)}>${escapeHtml(COMMUNITY.names.get(other) || t('Wall member'))}</button>`;
        }).join('') : `<p class="text-sm text-subtle px-3">${t("Open someone's profile and tap Message.")}</p>`}
      </aside>
      <section class="chat-main">
        <header class="chat-head"><b>${cur.kind === 'room' ? '# ' : ''}${title}</b>${cur.kind === 'dm' ? `<button class="btn-ghost text-sm" ${act('openPerson', cur.other)}>${t('View profile')}</button>` : `<span class="text-sm text-subtle">${t('Be kind. No CVs or phone numbers in public rooms.')}</span>`}</header>
        <div id="chatMessages" class="chat-messages"><div class="skeleton"></div></div>
        <form class="chat-compose" onsubmit="sendMessage(event)">
          <input id="chatInput" class="field" maxlength="2000" placeholder="${t('Write a message')}" autocomplete="off" dir="auto">
          <button class="btn btn-primary">${t('Send')}</button>
        </form>
      </section>
    </div>`;
  await loadMessages();
}

async function loadMessages() {
  const cur = COMMUNITY.chat;
  const col = cur.kind === 'room' ? 'room_id' : 'conversation_id';
  const { data, error } = await COMMUNITY.sb.from('messages').select('*').eq(col, cur.id).order('created_at', { ascending: false }).limit(80);
  const box = document.getElementById('chatMessages');
  if (error) {
    box.innerHTML = `<p class="muted p-4">${escapeHtml(t('Could not load messages: {x}', { x: error.message }))}</p>`;
    return;
  }
  const msgs = (data || []).reverse().filter(m => !COMMUNITY.blocks.has(m.sender_id));
  await namesFor(msgs.map(m => m.sender_id));
  box.innerHTML = msgs.length ? msgs.map(messageHtml).join('') : `<p class="muted p-6 text-center">${t('No messages yet. Start the conversation!')}</p>`;
  box.scrollTop = box.scrollHeight;

  leaveChannel();
  COMMUNITY.channel = COMMUNITY.sb.channel(`${col}:${cur.id}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `${col}=eq.${cur.id}` }, async payload => {
      const m = payload.new;
      if (COMMUNITY.blocks.has(m.sender_id) || document.querySelector(`.msg[data-id="${CSS.escape(String(m.id))}"]`)) return;
      await namesFor([m.sender_id]);
      const b = document.getElementById('chatMessages');
      if (!b) return;
      if (!b.querySelector('.msg')) b.innerHTML = '';
      b.insertAdjacentHTML('beforeend', messageHtml(m));
      b.scrollTop = b.scrollHeight;
    })
    .subscribe();
}

async function sendMessage(event) {
  event.preventDefault();
  const input = document.getElementById('chatInput');
  const body = input.value.trim();
  if (!body) return;
  const cur = COMMUNITY.chat;
  const row = cur.kind === 'room' ? { room_id: cur.id, body } : { conversation_id: cur.id, body };
  input.value = '';
  const { data, error } = await COMMUNITY.sb.from('messages').insert(row).select().single();
  if (error) {
    input.value = body;
    return showToast(t('Could not send: {x}', { x: error.message }));
  }
  const b = document.getElementById('chatMessages');
  if (b && !b.querySelector(`.msg[data-id="${CSS.escape(String(data.id))}"]`)) {
    if (!b.querySelector('.msg')) b.innerHTML = '';
    b.insertAdjacentHTML('beforeend', messageHtml(data));
    b.scrollTop = b.scrollHeight;
  }
}

// ---------- Click actions (see act() in js/app.js) ----------
Object.assign(ACTIONS, {
  removeSkill,
  previewMyProfile,
  addListEntry, openCv, openPerson, requestConnection, acceptConnection, messagePerson,
  reportItem, blockPerson, openRoom, openConversation
});

// ---------- Start ----------
function startCommunity() {
  // Until accounts are configured, People and Chat have nothing to show: keep them out of the menus.
  document.querySelectorAll('[data-tab="people"], [data-tab="chat"], [data-community-only]').forEach(el => { el.hidden = !COMMUNITY.enabled; });
  renderAccountButton();
  renderProfileView();
  if (!COMMUNITY.enabled) return;
  COMMUNITY.sb.auth.getSession().then(({ data }) => onSession(data.session));
  COMMUNITY.sb.auth.onAuthStateChange((_event, session) => {
    if ((session && session.user && session.user.id) !== (COMMUNITY.user && COMMUNITY.user.id)) onSession(session);
  });
}
