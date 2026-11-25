function scrollToSection(id) {
  const el = document.getElementById(id);
  if (!el) return;
  // Sections live inside tab views; open the right tab first
  const view = el.closest('[data-view]');
  if (view && view.hidden && typeof showView === 'function') showView(view.dataset.view, { keepScroll: true });
  el.scrollIntoView({ behavior: 'smooth' });
}

function toggleReadMore() {
  const details = document.getElementById('moreDetails');
  const btn = document.getElementById('readMoreBtn');
  if (details.classList.contains('hidden')) {
    details.classList.remove('hidden');
    btn.innerText = 'פחות';
  } else {
    details.classList.add('hidden');
    btn.innerText = 'קראו עוד';
  }
}

function openApplyModal() {
  document.getElementById('applyModal').classList.remove('hidden');
}
function closeApplyModal() {
  document.getElementById('applyModal').classList.add('hidden');
}

function openHostModal() {
  document.getElementById('hostModal').classList.remove('hidden');
}
function closeHostModal() {
  document.getElementById('hostModal').classList.add('hidden');
}

function showToast(msg) {
  const toast = document.getElementById('toast');
  document.getElementById('toastText').innerText = msg;
  toast.classList.remove('hidden');
  setTimeout(() => {
    toast.classList.add('hidden');
  }, 5000);
}
function hideToast() {
  document.getElementById('toast').classList.add('hidden');
}

let isAudioPlaying = false;
function toggleAudio() {
  isAudioPlaying = !isAudioPlaying;
  const btn = document.getElementById('playBtn');
  if (isAudioPlaying) {
    btn.innerText = 'השהיה';
    showToast('מחובר/ת לשידור החי');
  } else {
    btn.innerText = 'האזנה בשידור חי';
    showToast('השידור הושהה');
  }
}

function raiseHand() {
  showToast('הרמת יד! המראיינת תזמין אותך לשידור');
}

function registerSession(host, topic, seatElementId) {
  const el = document.getElementById(seatElementId);
  if (el) {
    el.innerText = 'נרשמת בהצלחה ✓';
    el.classList.add('text-[#5B67EA]');
  }
  showToast('נרשמת למפגש עם ' + host);
}

function respondOffer(name) {
  showToast('בקשת חיבור נשלחה אל ' + name);
}

function handleApplySubmit(e) {
  e.preventDefault();
  const isAnon = document.getElementById('anonCheck').checked;
  const category = document.getElementById('applyCategory').value;
  const title = document.getElementById('applyTitle').value;
  const details = document.getElementById('applyDetails').value;

  const randomId = Math.floor(100 + Math.random() * 900);
  const author = isAnon ? 'חבר/ת קהילה אנונימי/ת (' + randomId + ')' : profile.name;
  const badge = isAnon ? 'זהות מוגנת' : 'חבר/ת קהילה';

  const newCard = document.createElement('div');
  newCard.className = 'clean-card p-6 bg-white';
  newCard.innerHTML = `
    <div class="flex items-center justify-between gap-3 mb-2">
      <div class="flex items-center gap-2">
        <span class="w-7 h-7 rounded-lg bg-[#5B67EA] text-white flex items-center justify-center font-bold text-xs">N</span>
        <span class="text-xs font-bold text-[#181938]">${author}</span>
        <span class="text-[10px] text-[#5B67EA] bg-[#F4F6FE] px-2 py-0.5 rounded-full border border-[#E2E6FA]">${badge}</span>
      </div>
      <span class="text-[11px] text-[#64688A]">עכשיו</span>
    </div>
    <h3 class="text-base font-bold text-[#181938] mb-1">${title}</h3>
    <p class="text-xs text-[#64688A] leading-relaxed mb-4">${details}</p>
    <button onclick="respondOffer('${author}')" class="btn-outline px-4 py-2 text-xs">
      הצעת עזרה
    </button>
  `;

  const feed = document.getElementById('requestFeed');
  feed.insertBefore(newCard, feed.firstChild);

  closeApplyModal();
  e.target.reset();
  showToast('הבקשה פורסמה בקהילה');
}

function handleHostSubmit(e) {
  e.preventDefault();
  const name = document.getElementById('hostName').value;
  const topic = document.getElementById('hostTopic').value;

  closeHostModal();
  e.target.reset();
  showToast('המפגש פורסם: ' + topic);
}

// ===== Account, guided tour and app install =====
let account = hubLoad('account', null);
let pendingAction = null;

const FEATURES = [
  { icon: '💼', title: 'משרות מכל החברות', what: 'משרות סטודנט, התמחויות וג׳וניור מחברות ההייטק והתעשייה בישראל, מתעדכן אוטומטית.', how: 'בלשונית משרות בוחרים תחום, סוג משרה ואזור, ושומרים משרות עם ♥.', cta: 'למשרות', go: () => showView('jobs') },
  { icon: '💬', title: 'שאלו בצ׳אט הפתוח', what: 'מגייסים ובכירים עונים על שאלות על קורות חיים, הגשות וראיונות.', how: 'בוחרים קהילה, כותבים בתיבה למטה ולוחצים שליחה.', cta: 'לצ׳אט', go: () => { scrollToSection('hub'); setTimeout(() => document.getElementById('chatInput').focus({ preventScroll: true }), 700); } },
  { icon: '📄', title: 'ביקורת על קורות החיים', what: 'מפרסמים בקשה ספציפית, כמו קורות חיים, פרופיל LinkedIn או מטלת בית, ואנשים שמגייסים מציעים עזרה.', how: 'לוחצים בקשת עזרה, בוחרים נושא וכותבים כותרת ופרטים.', cta: 'לבקש עכשיו', go: () => openApplyModal() },
  { icon: '🎥', title: 'מפגשים בשידור חי', what: 'מפגשים קבוצתיים בחינם: ראיונות תרגול, סדנאות קורות חיים ושיחות על איך מגייסים.', how: 'לוחצים הרשמה ומקבלים מיד קישור לזום.', cta: 'למפגשים', go: () => scrollToSection('sessions') },
  { icon: '📞', title: 'ראיונות תרגול אמיתיים', what: 'מנהל גיוס מראיין מועמד בטלפון ונותן משוב, וכולם מקשיבים.', how: 'לוחצים האזנה בשידור חי. רוצים לשאול? מרימים יד.', cta: 'להאזנה', go: () => scrollToSection('podcast') },
  { icon: '🎭', title: 'השאלות המביכות', what: 'שכר, דחיות, חור בקורות החיים. שואלים בלי שאף אחד ידע שזה אתם.', how: 'מסמנים אנונימי בצ׳אט או בבקשת עזרה. השם שלכם נשאר מוסתר.', cta: 'לשאול באנונימיות', go: () => openApplyModal() },
  { icon: '🔄', title: 'החלפת עזרה', what: 'מלמדים בכיר כלי AI, TikTok או אנגלית לעבודה, ומקבלים בחזרה ליווי.', how: 'בהרשמה בוחרים מה אתם מלמדים ולומדים, ואז פותחים את החלפת עזרה.', cta: 'להתאמות שלי', go: () => scrollToSection('swap') },
  { icon: '📲', title: 'done בכיס', what: 'מתקינים את done בטלפון ולא מפספסים אף משרה חדשה.', how: 'בתחתית לשונית המשרות יש הוראות התקנה לאייפון ולאנדרואיד.', cta: 'להתקנה', go: () => scrollToSection('app') }
];

// Start narrow: three communities are open, the rest open by vote
const OPEN_COMMUNITIES = ['עבודה ראשונה', 'הכנה לראיון', 'שכר ומשא ומתן'];
const SIGNUP_COMMUNITIES = OPEN_COMMUNITIES;
const VOTE_GOAL = 100;

const SKILLS = ['קורות חיים ו־LinkedIn', 'הכנה לראיונות', 'אסטרטגיית חיפוש עבודה', 'מטלות בית', 'תיק עבודות ו־GitHub', 'משא ומתן על שכר', 'כלי AI', 'TikTok וסרטונים קצרים', 'מיתוג אישי', 'אנגלית לעבודה', 'Excel ונתונים', 'פרונטאנד', 'בקאנד', 'דאטה ו־AI', 'עיצוב UX/UI', 'דיבור מול קהל'];

function skillChips(containerId, selected) {
  document.getElementById(containerId).innerHTML = SKILLS.map(sk => `
    <label class="cursor-pointer"><input type="checkbox" value="${escapeHtml(sk)}" class="peer sr-only" ${selected.includes(sk) ? 'checked' : ''}><span class="chip-pill">${escapeHtml(sk)}</span></label>`).join('');
}

function checkedValues(containerId) {
  return [...document.querySelectorAll('#' + containerId + ' input:checked')].map(i => i.value);
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function openSignup() {
  const box = document.getElementById('signupCommunities');
  if (!box.children.length) {
    box.innerHTML = SIGNUP_COMMUNITIES.map(c => `
      <label class="cursor-pointer"><input type="checkbox" value="${escapeHtml(c)}" class="peer sr-only" checked><span class="chip-pill">${escapeHtml(c)}</span></label>`).join('');
    skillChips('signupTeach', []);
    skillChips('signupLearn', []);
  }
  document.getElementById('signupError').classList.add('hidden');
  document.getElementById('signupModal').classList.remove('hidden');
  setTimeout(() => document.getElementById('signupEmail').focus(), 50);
}

function closeSignup() {
  document.getElementById('signupModal').classList.add('hidden');
  pendingAction = null;
}

function signupError(msg, fieldId) {
  const el = document.getElementById('signupError');
  el.innerText = msg;
  el.classList.remove('hidden');
  if (fieldId) document.getElementById(fieldId).focus();
}

function handleSignup(e) {
  e.preventDefault();
  const email = document.getElementById('signupEmail').value.trim().toLowerCase();
  const name = document.getElementById('signupName').value.trim();
  const role = document.getElementById('signupRole').value.trim();
  const teach = checkedValues('signupTeach');
  const learn = checkedValues('signupLearn');
  const chosen = [...document.querySelectorAll('#signupCommunities input:checked')].map(i => i.value);

  if (!isValidEmail(email)) return signupError('נא להזין כתובת אימייל תקינה.', 'signupEmail');
  if (!name) return signupError('נא להזין שם.', 'signupName');
  if (!teach.length) return signupError('בחרו לפחות דבר אחד שאתם יכולים ללמד. לכל אחד יש משהו!');
  if (!learn.length) return signupError('בחרו לפחות דבר אחד שאתם רוצים ללמוד.');
  if (!chosen.length) return signupError('בחרו לפחות קהילה אחת.');

  account = { email, name, reminders: document.getElementById('signupReminders').checked, createdAt: new Date().toISOString() };
  profile = { name, role: role || 'חבר/ת done', bio: '', skills: teach, learn, helped: 0 };
  joinedCommunities = chosen;
  activeCommunity = chosen[0];
  hubSave('account', account);
  hubSave('profile', profile);
  hubSave('joined', joinedCommunities);

  const next = pendingAction;
  closeSignup();
  e.target.reset();
  renderAccountUI();
  renderProfile();
  renderCommunities();
  renderChat();
  renderSwap();
  showToast('ברוכים הבאים ל־done, ' + name.split(' ')[0] + '!');
  if (next) next();
  else openTour(0);
}

function signOut() {
  account = null;
  try { localStorage.removeItem('helpers.account'); } catch (err) {}
  renderAccountUI();
  renderProfile();
  renderChat();
  renderSwap();
  showToast('התנתקת');
}

function renderAccountUI() {
  const action = document.getElementById('headerAction');
  const avatar = document.getElementById('headerAvatar');
  if (account) {
    action.innerText = 'בקשת עזרה';
    action.onclick = () => openApplyModal();
    avatar.innerText = initialsOf(profile.name);
    avatar.classList.remove('hidden');
  } else {
    action.innerText = 'הצטרפות חינם';
    action.onclick = () => openSignup();
    avatar.classList.add('hidden');
  }
  document.getElementById('profileJoin').classList.toggle('hidden', !!account);
  document.getElementById('profileView').classList.toggle('hidden', !account);
  document.getElementById('profileForm').classList.add('hidden');
  document.getElementById('profileEditBtn').innerText = 'עריכה';
  document.getElementById('profileEditBtn').classList.toggle('hidden', !account);
  if (document.getElementById('plusBtn')) renderPlus();
}

// done Plus: no payments yet, the waitlist measures demand and remembers the chosen period
let plusPlan = 'monthly';
let plusWaitlist = hubLoad('plusWaitlist', null);

function setPlusPlan(plan) {
  plusPlan = plan;
  renderPlus();
}

function renderPlus() {
  const yearly = plusPlan === 'yearly';
  document.getElementById('billMonthly').classList.toggle('active', !yearly);
  document.getElementById('billYearly').classList.toggle('active', yearly);
  document.getElementById('plusPrice').innerText = yearly ? '$48' : '$5';
  document.getElementById('plusPeriod').innerText = yearly ? 'לשנה' : 'לחודש';
  document.getElementById('plusNote').innerText = yearly ? 'רק $4 לחודש, בחיוב שנתי.' : 'אפשר לבטל בכל רגע.';

  const btn = document.getElementById('plusBtn');
  const onList = plusWaitlist && account && plusWaitlist.email === account.email;
  btn.innerText = onList ? '✓ את/ה ברשימת ההמתנה' : 'הצטרפות לרשימת ההמתנה';
  btn.disabled = !!onList;
  btn.classList.toggle('opacity-70', !!onList);
}

function joinPlusWaitlist() {
  plusWaitlist = { email: account.email, plan: plusPlan, joinedAt: new Date().toISOString() };
  hubSave('plusWaitlist', plusWaitlist);
  renderPlus();
  showToast('נרשמת לרשימת ההמתנה של done Plus. נשלח מייל ל־' + account.email);
}

// Actions that need a profile: ask to sign up first, then continue where the user was
['openApplyModal', 'openHostModal', 'registerSession', 'respondOffer', 'raiseHand', 'toggleJoin', 'joinPlusWaitlist', 'openSwapEdit', 'proposeSwap', 'voteCommunity', 'openThanks'].forEach(name => {
  const original = window[name];
  window[name] = function (...args) {
    if (account) return original.apply(this, args);
    pendingAction = () => original.apply(this, args);
    openSignup();
  };
});

function renderFeatures() {
  document.getElementById('featureGrid').innerHTML = FEATURES.map((f, i) => `
    <div class="rounded-3xl border border-[#E2E6FA] bg-white p-5 flex flex-col">
      <div class="flex items-center justify-between mb-4">
        <span class="w-11 h-11 rounded-2xl bg-[#F4F6FE] border border-[#E2E6FA] flex items-center justify-center text-xl">${f.icon}</span>
        <span class="text-[11px] font-extrabold text-[#CAD0F6]">0${i + 1}</span>
      </div>
      <h3 class="text-sm font-black text-[#181938] mb-1.5">${f.title}</h3>
      <p class="text-xs text-[#64688A] leading-relaxed mb-3">${f.what}</p>
      <p class="text-[11px] text-[#181938] leading-relaxed bg-[#F4F6FE] rounded-xl p-3 mb-4"><b class="text-[#5B67EA]">איך:</b> ${f.how}</p>
      <button onclick="runFeature(${i})" class="mt-auto self-start text-xs font-bold text-[#5B67EA] hover:underline">${f.cta} ←</button>
    </div>`).join('');
}

function runFeature(i) {
  closeTour();
  FEATURES[i].go();
}

let tourStep = 0;

function openTour(i) {
  tourStep = i || 0;
  renderTour();
  document.getElementById('tourModal').classList.remove('hidden');
}

function closeTour() {
  document.getElementById('tourModal').classList.add('hidden');
}

function tourMove(delta) {
  tourStep = Math.max(0, Math.min(FEATURES.length - 1, tourStep + delta));
  renderTour();
}

function renderTour() {
  const f = FEATURES[tourStep];
  const last = tourStep === FEATURES.length - 1;
  document.getElementById('tourBody').innerHTML = `
    <p class="text-[11px] font-extrabold text-[#5B67EA] uppercase tracking-wider mb-5">שלב ${tourStep + 1} מתוך ${FEATURES.length}</p>
    <span class="w-16 h-16 rounded-3xl bg-[#F4F6FE] border border-[#E2E6FA] flex items-center justify-center text-3xl mb-4">${f.icon}</span>
    <h3 class="text-2xl font-black text-[#181938] mb-2">${f.title}</h3>
    <p class="text-sm text-[#64688A] leading-relaxed mb-4">${f.what}</p>
    <div class="text-xs text-[#181938] leading-relaxed bg-[#F4F6FE] border border-[#E2E6FA] rounded-2xl p-4 mb-6"><b class="text-[#5B67EA]">איך:</b> ${f.how}</div>
    <div class="flex gap-1.5 mb-6">${FEATURES.map((_, j) => `<span class="exchange-dot inline-block ${j === tourStep ? 'active' : ''}"></span>`).join('')}</div>
    <div class="flex items-center justify-between gap-3">
      <button onclick="tourMove(-1)" class="text-xs font-bold text-[#64688A] ${tourStep === 0 ? 'invisible' : ''}">→ הקודם</button>
      <div class="flex gap-2">
        <button onclick="runFeature(${tourStep})" class="btn-outline px-4 py-2.5 text-xs font-bold">תראו לי</button>
        <button onclick="${last ? 'closeTour()' : 'tourMove(1)'}" class="btn-periwinkle px-5 py-2.5 text-xs uppercase tracking-wider">${last ? 'יאללה, מתחילים' : 'הבא'}</button>
      </div>
    </div>`;
}

// Install as an app: native prompt where the browser offers one, steps otherwise
let installPrompt = null;

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  installPrompt = e;
  document.getElementById('installBtn').classList.remove('hidden');
});

window.addEventListener('appinstalled', () => {
  document.getElementById('installBtn').classList.add('hidden');
  showToast('done נוסף למסך הבית');
});

async function installApp() {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  document.getElementById('installBtn').classList.add('hidden');
}

function renderInstallState() {
  const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
  document.getElementById('installedNote').classList.toggle('hidden', !standalone);
  const ua = navigator.userAgent;
  document.getElementById('iosCard').classList.toggle('highlight', /iPhone|iPad|iPod/i.test(ua));
  document.getElementById('androidCard').classList.toggle('highlight', /Android/i.test(ua));
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// ===== Community Hub: Profile / Communities / Chat =====
const COMMUNITY_DOMAINS = [
  { name: 'הנדסה ופיתוח', icon: '💻', subs: ['פרונטאנד', 'בקאנד', 'DevOps וענן', 'מובייל', 'דאטה ו־AI', 'סייבר', 'QA ובדיקות'] },
  { name: 'מוצר ועיצוב', icon: '🎨', subs: ['ניהול מוצר', 'מחקר UX', 'עיצוב UI', 'מערכות עיצוב'] },
  { name: 'צעדים בקריירה', icon: '🧭', subs: ['עבודה ראשונה', 'הכנה לראיון', 'שכר ומשא ומתן', 'הסבת קריירה', 'עבודה מהבית'] },
  { name: 'ניהול והובלה', icon: '🚀', subs: ['מנהלים חדשים', 'ראשי צוותים', 'יזמים וסטארטאפים'] },
  { name: 'יוצרים ושיווק', icon: '🎬', subs: ['TikTok ווידאו קצר', 'כתיבת תוכן', 'שיווק צמיחה', 'מותג אישי'] },
  { name: 'עסקים', icon: '📈', subs: ['מכירות', 'פיננסים', 'משאבי אנוש וגיוס', 'פרילנס'] },
  { name: 'חיים ורווחה', icon: '🌱', subs: ['שחיקה ואיזון', 'רילוקיישן', 'הורים בעבודה'] }
];

// Seeded conversations; communities without one get a welcome message
const SEED_MESSAGES = {
  'עבודה ראשונה': [
    { author: 'יעל מזרחי', role: 'יועצת קריירה', text: 'ברוכים הבאים! ספרו לאיזה תפקיד אתם מכוונים, ומה הדבר האחד שתוקע אתכם עכשיו.', time: '08:30' },
    { author: 'אנונימי/ת', role: 'זהות מוגנת', text: 'שלחתי 60 קורות חיים למשרות QA ג׳וניור וקיבלתי 2 תשובות. מה אני עושה לא נכון?', time: '09:02' },
    { author: 'נועה שפירא', role: 'מגייסת בכירה', text: 'כנראה קורות החיים, לא אתה. תעלה אותם לכאן בלי פרטים אישיים ואעבור עליהם היום.', time: '09:15' }
  ],
  'הכנה לראיון': [
    { author: 'נועה שפירא', role: 'מגייסת בכירה', text: 'טיפ היום: הכינו שלושה סיפורים שמתאימים לרוב השאלות ההתנהגותיות. קונפליקט, כישלון והצלחה.', time: '09:12' },
    { author: 'אנונימי/ת', role: 'זהות מוגנת', text: 'יש לי ראיון System Design ביום חמישי. יש חומרים טובים לג׳וניור?', time: '09:40' },
    { author: 'אורן לוין', role: 'מהנדס בכיר', text: 'תתחיל מדרישות והערכת עומסים לפני שמציירים קופסאות. אשמח לעשות איתך ראיון תרגול של 20 דקות, שלח לי הודעה.', time: '09:47' }
  ],
  'שכר ומשא ומתן': [
    { author: 'אנונימי/ת', role: 'זהות מוגנת', text: 'קיבלתי הצעה 15% מתחת למה שביקשתי. זה לא מנומס להציע נגדית פעמיים?', time: '08:05' },
    { author: 'מאיה גולן', role: 'מנהלת משאבי אנוש', text: 'בכלל לא. תציע פעם אחת מספר ברור עם נימוק. אם הבסיס קבוע, תשאל על מענק חתימה או אופציות.', time: '08:21' }
  ],
  'TikTok ווידאו קצר': [
    { author: 'שירה בן דוד', role: 'יוצרת תוכן, 400K', text: 'השנייה הראשונה מחליטה הכל. תתחילו מהתוצאה, ואז תסבירו איך הגעתם אליה.', time: '11:02' },
    { author: 'רועי בר לב', role: 'CTO', text: 'היפוך תפקידים: אני CTO ואני צריך עזרה בסרטון גיוס לצוות שלנו. מישהו פנוי לשיחה?', time: '11:15' }
  ],
  'פרונטאנד': [
    { author: 'איתי שגב', role: 'מפתח ג׳וניור', text: 'עדיין שווה ללמוד Redux ב־2026, או להתמקד ב־Server Components?', time: '10:30' },
    { author: 'ליאור כץ', role: 'ראש צוות פרונטאנד', text: 'קודם תלמד את העקרונות של ניהול State. הספרייה פחות חשובה מלהבין איפה ה־State צריך לחיות.', time: '10:44' }
  ]
};

const AUTO_REPLIES = [
  'שאלה מעולה! עברתי את אותו הדבר בשנה שעברה, אשמח לשתף מה עבד לי.',
  'תודה ששיתפת. מתאים לך שיחה קצרה השבוע?',
  'עוקב/ת, גם אני אשמח לשמוע עוד תשובות.',
  'אני יכול/ה לעזור בזה. שלחו לי הודעה ונמצא זמן.'
];
const AUTO_REPLIERS = [
  { author: 'דנה קפלן', role: 'סמנכ״לית מוצר' },
  { author: 'עמית פרץ', role: 'מנהל פיתוח' },
  { author: 'יעל מזרחי', role: 'יועצת קריירה' }
];

function hubLoad(key, fallback) {
  try {
    const raw = localStorage.getItem('helpers.' + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (err) {
    return fallback;
  }
}

function hubSave(key, value) {
  try {
    localStorage.setItem('helpers.' + key, JSON.stringify(value));
  } catch (err) {
    // Storage unavailable, keep state in memory only
  }
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function initialsOf(name) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
}

// Stable pseudo member counts per community name
function memberCount(name) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return 120 + (h % 2400);
}

let profile = hubLoad('profile', {
  name: 'גיא יערי',
  role: 'מייסד, done',
  bio: 'בונה מקום חינמי שבו סטודנטים וג׳וניורים מוצאים עבודה ראשונה ועוזרים זה לזה.',
  skills: ['בניית קהילה', 'מוצר', 'סטארטאפים'],
  helped: 12
});
let joinedCommunities = hubLoad('joined', []).filter(c => OPEN_COMMUNITIES.includes(c));
let myVotes = hubLoad('votes', []);
let chatHistory = hubLoad('chats', {});
let openDomains = new Set();
let activeCommunity = 'הכנה לראיון';

function domainOf(sub) {
  return COMMUNITY_DOMAINS.find(d => d.subs.includes(sub));
}

function messagesFor(sub) {
  if (!chatHistory[sub]) {
    chatHistory[sub] = SEED_MESSAGES[sub]
      ? SEED_MESSAGES[sub].map(m => ({ ...m }))
      : [{ author: 'done', role: 'הבוט של done', text: 'ברוכים הבאים ל־' + sub + '! זה מקום פתוח לשאול, לשתף ולעזור. היו נחמדים ונדיבים.', time: '' }];
  }
  return chatHistory[sub];
}

function renderProfile() {
  document.getElementById('profileAvatar').innerText = initialsOf(profile.name);
  document.getElementById('profileName').innerText = profile.name;
  document.getElementById('profileRole').innerText = profile.role;
  document.getElementById('profileBio').innerText = profile.bio;
  document.getElementById('profileBio').classList.toggle('hidden', !profile.bio);
  document.getElementById('profileBioLabel').classList.toggle('hidden', !profile.bio);
  document.getElementById('profileEmail').innerText = account ? account.email : '';
  document.getElementById('profileSkills').innerHTML = profile.skills
    .map(s => `<span class="text-[11px] font-bold text-[#5B67EA] bg-[#F4F6FE] px-2.5 py-1 rounded-full border border-[#E2E6FA]">${escapeHtml(s)}</span>`)
    .join('');
  document.getElementById('profileLearn').innerHTML = (profile.learn || [])
    .map(s => `<span class="text-[11px] font-bold text-[#181938] bg-white px-2.5 py-1 rounded-full border border-[#E2E6FA]">${escapeHtml(s)}</span>`)
    .join('') || '<span class="text-xs text-[#64688A]">עוד אין</span>';

  const myCount = Object.values(chatHistory).flat().filter(m => m.mine).length;
  document.getElementById('statHelped').innerText = profile.helped;
  document.getElementById('statMessages').innerText = myCount;
  document.getElementById('statJoined').innerText = joinedCommunities.length;

  const list = document.getElementById('profileCommunities');
  list.innerHTML = joinedCommunities.length
    ? joinedCommunities.map(c => `
        <button onclick="selectCommunity('${escapeHtml(c)}')" class="sub-community ${c === activeCommunity ? 'active' : ''}">
          <span class="truncate">${domainOf(c).icon} ${escapeHtml(c)}</span>
        </button>`).join('')
    : '<p class="text-xs text-[#64688A]">הצטרפו לקהילה והיא תופיע כאן.</p>';
}

function toggleProfileEdit() {
  const form = document.getElementById('profileForm');
  const view = document.getElementById('profileView');
  const editing = form.classList.contains('hidden');
  form.classList.toggle('hidden', !editing);
  view.classList.toggle('hidden', editing);
  document.getElementById('profileEditBtn').innerText = editing ? 'ביטול' : 'עריכה';
  if (editing) {
    document.getElementById('editName').value = profile.name;
    document.getElementById('editRole').value = profile.role;
    document.getElementById('editBio').value = profile.bio;
    document.getElementById('editSkills').value = profile.skills.join(', ');
    document.getElementById('editEmail').value = account ? account.email : '';
    document.getElementById('editLearn').value = (profile.learn || []).join(', ');
  }
}

function saveProfile(e) {
  e.preventDefault();
  profile.name = document.getElementById('editName').value.trim();
  profile.role = document.getElementById('editRole').value.trim();
  profile.bio = document.getElementById('editBio').value.trim();
  profile.skills = document.getElementById('editSkills').value.split(',').map(s => s.trim()).filter(Boolean);
  profile.learn = document.getElementById('editLearn').value.split(',').map(s => s.trim()).filter(Boolean);
  const newEmail = document.getElementById('editEmail').value.trim().toLowerCase();
  if (account && isValidEmail(newEmail)) {
    account.email = newEmail;
    hubSave('account', account);
  }
  hubSave('profile', profile);
  toggleProfileEdit();
  renderProfile();
  renderChat();
  renderSwap();
  showToast('הפרופיל עודכן');
}

function votesFor(sub) {
  return 15 + (memberCount(sub) % 70) + (myVotes.includes(sub) ? 1 : 0);
}

function renderCommunities() {
  const query = document.getElementById('communitySearch').value.trim().toLowerCase();
  const list = document.getElementById('communityList');
  const matches = sub => !query || sub.toLowerCase().includes(query) || domainOf(sub).name.toLowerCase().includes(query);

  const openNow = OPEN_COMMUNITIES.filter(matches);
  const openHtml = openNow.length ? `
    <p class="text-[10px] font-extrabold text-[#5B67EA] uppercase tracking-wider px-1 pt-1">פתוחות עכשיו</p>
    <div class="rounded-2xl border border-[#CAD0F6] bg-white p-1.5 space-y-0.5">
      ${openNow.map(s => `
        <button onclick="selectCommunity('${escapeHtml(s)}')" class="sub-community ${s === activeCommunity ? 'active' : ''}">
          <span class="truncate">${domainOf(s).icon} ${escapeHtml(s)}</span>
          <span class="sub-count text-[10px] font-semibold text-[#64688A] shrink-0">${joinedCommunities.includes(s) ? '✓ ' : ''}${memberCount(s).toLocaleString()}</span>
        </button>`).join('')}
    </div>` : '';

  const soonHtml = COMMUNITY_DOMAINS.map(domain => {
    const subs = domain.subs.filter(sub => !OPEN_COMMUNITIES.includes(sub) && matches(sub));
    if (!subs.length) return '';
    const isOpen = query || openDomains.has(domain.name) || subs.includes(activeCommunity);

    return `
      <div class="rounded-2xl border border-[#E2E6FA] bg-white">
        <button onclick="toggleDomain('${escapeHtml(domain.name)}')" class="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-start">
          <span class="flex items-center gap-2 min-w-0">
            <span class="text-base">${domain.icon}</span>
            <span class="text-xs font-extrabold text-[#181938] truncate">${escapeHtml(domain.name)}</span>
          </span>
          <span class="flex items-center gap-2 shrink-0">
            <span class="text-[10px] font-semibold text-[#64688A]">${subs.length} בקרוב</span>
            <span class="text-[10px] text-[#5B67EA] transition-transform ${isOpen ? 'rotate-90' : ''}">▶</span>
          </span>
        </button>
        ${isOpen ? `
          <div class="px-1.5 pb-1.5 space-y-0.5">
            ${subs.map(s => `
              <button onclick="selectCommunity('${escapeHtml(s)}')" class="sub-community ${s === activeCommunity ? 'active' : ''}">
                <span class="truncate soon-label"># ${escapeHtml(s)}</span>
                <span class="vote-pill ${myVotes.includes(s) ? 'voted' : ''}">▲ ${votesFor(s)}</span>
              </button>`).join('')}
          </div>` : ''}
      </div>`;
  }).join('');

  list.innerHTML = (openHtml + (soonHtml ? `
    <p class="text-[10px] font-extrabold text-[#64688A] uppercase tracking-wider px-1 pt-3">נפתחות בקרוב · הצביעו לבאה</p>
    ${soonHtml}` : '')) || '<p class="text-xs text-[#64688A] px-2">לא נמצאו קהילות.</p>';
}

function voteCommunity(sub) {
  const target = sub || activeCommunity;
  if (myVotes.includes(target)) {
    myVotes = myVotes.filter(v => v !== target);
    showToast('ההצבעה בוטלה');
  } else {
    myVotes.push(target);
    showToast('הצבעת! נשלח מייל כש־# ' + target + ' תיפתח');
  }
  hubSave('votes', myVotes);
  renderCommunities();
  renderChat();
}

function toggleDomain(name) {
  if (openDomains.has(name)) openDomains.delete(name);
  else openDomains.add(name);
  renderCommunities();
}

function selectCommunity(sub) {
  activeCommunity = sub;
  openDomains.add(domainOf(sub).name);
  renderCommunities();
  renderProfile();
  renderChat();
  document.getElementById('chatInput').focus({ preventScroll: true });
}

function toggleJoin() {
  if (joinedCommunities.includes(activeCommunity)) {
    joinedCommunities = joinedCommunities.filter(c => c !== activeCommunity);
    showToast('יצאת מ־' + activeCommunity);
  } else {
    joinedCommunities.push(activeCommunity);
    showToast('הצטרפת ל־' + activeCommunity);
  }
  hubSave('joined', joinedCommunities);
  renderCommunities();
  renderProfile();
  renderChat();
}

function renderChat() {
  const domain = domainOf(activeCommunity);
  const members = memberCount(activeCommunity);
  const joined = joinedCommunities.includes(activeCommunity);

  const isOpen = OPEN_COMMUNITIES.includes(activeCommunity);
  document.getElementById('chatDomain').innerText = domain.icon + ' ' + domain.name;
  document.getElementById('chatTitle').innerText = '# ' + activeCommunity;

  const joinBtn = document.getElementById('joinBtn');
  const chatForm = document.getElementById('chatInput').form;
  chatForm.classList.toggle('hidden', !isOpen);

  if (!isOpen) {
    const votes = votesFor(activeCommunity);
    const voted = myVotes.includes(activeCommunity);
    document.getElementById('chatMeta').innerText = 'נפתחת בקרוב · ' + votes + ' מתוך ' + VOTE_GOAL + ' קולות';
    joinBtn.innerText = voted ? '✓ הצבעת' : '▲ הצבעה לפתיחה';
    joinBtn.className = (voted ? 'btn-outline' : 'btn-periwinkle') + ' px-4 py-2 text-xs uppercase tracking-wider shrink-0';
    joinBtn.onclick = () => voteCommunity(activeCommunity);
    document.getElementById('chatMessages').innerHTML = `
      <div class="h-full flex flex-col items-center justify-center text-center max-w-sm mx-auto py-6">
        <span class="w-16 h-16 rounded-3xl bg-[#F4F6FE] border border-[#E2E6FA] flex items-center justify-center text-3xl mb-4">${domain.icon}</span>
        <h4 class="text-lg font-black text-[#181938] mb-1"># ${escapeHtml(activeCommunity)} תיפתח ב־${VOTE_GOAL} קולות</h4>
        <p class="text-xs text-[#64688A] leading-relaxed mb-5">אנחנו פותחים קהילות אחת אחרי השנייה, כדי שכל חדר יהיה מלא אנשים מהיום הראשון. הצביעו ונשלח לכם מייל כשהיא תיפתח.</p>
        <div class="w-full vote-progress mb-2"><span style="width: ${Math.min(100, votes / VOTE_GOAL * 100)}%"></span></div>
        <p class="text-[11px] font-bold text-[#5B67EA] mb-6">${votes} / ${VOTE_GOAL} קולות${voted ? ' · כולל שלך' : ''}</p>
        <p class="text-[11px] font-bold text-[#64688A] uppercase tracking-wider mb-2">פתוחות עכשיו</p>
        <div class="flex flex-wrap justify-center gap-2">
          ${OPEN_COMMUNITIES.map(c => `<button onclick="selectCommunity('${escapeHtml(c)}')" class="skill-tag">${escapeHtml(c)}</button>`).join('')}
        </div>
      </div>`;
    return;
  }

  document.getElementById('chatMeta').innerText = members.toLocaleString() + ' חברים · ' + Math.round(members * 0.06) + ' מחוברים';
  joinBtn.innerText = joined ? '✓ חבר/ה' : 'הצטרפות';
  joinBtn.className = (joined ? 'btn-outline' : 'btn-periwinkle') + ' px-4 py-2 text-xs uppercase tracking-wider shrink-0';
  joinBtn.onclick = () => toggleJoin();
  document.getElementById('chatInput').placeholder = account ? 'כתבו ל־# ' + activeCommunity + '...' : 'הצטרפו בחינם כדי לכתוב ב־# ' + activeCommunity;

  const box = document.getElementById('chatMessages');
  box.innerHTML = messagesFor(activeCommunity).map(m => {
    const anon = m.author === 'אנונימי/ת';
    const avatar = anon ? '🎭' : initialsOf(m.author);
    if (m.mine) {
      return `
        <div class="flex flex-col items-end">
          <span class="text-[10px] font-semibold text-[#64688A] mb-1">${anon ? 'את/ה, באנונימיות' : 'את/ה'} · ${escapeHtml(m.time)}</span>
          <div class="chat-bubble mine">${escapeHtml(m.text)}</div>
        </div>`;
    }
    return `
      <div class="flex items-start gap-2.5">
        <span class="w-8 h-8 rounded-xl ${anon ? 'bg-[#E2E6FA]' : 'bg-[#181938] text-white'} flex items-center justify-center font-bold text-[11px] shrink-0">${avatar}</span>
        <div class="min-w-0">
          <p class="text-[11px] mb-1"><span class="font-bold text-[#181938]">${escapeHtml(m.author)}</span> <span class="text-[#64688A]">${escapeHtml(m.role)}${m.time ? ' · ' + escapeHtml(m.time) : ''}</span></p>
          <div class="chat-bubble theirs">${escapeHtml(m.text)}</div>
          ${m.author !== 'done' ? `<button onclick="openThanks('${escapeHtml(m.author).replace(/'/g, '&#39;')}', '')" class="thank-btn">🙏 תודה</button>` : ''}
        </div>
      </div>`;
  }).join('');
  box.scrollTop = box.scrollHeight;
}

function currentTime() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function sendChatMessage(e) {
  e.preventDefault();
  if (!account) {
    openSignup();
    return;
  }
  const input = document.getElementById('chatInput');
  const text = input.value.trim();
  if (!text) return;

  const anon = document.getElementById('chatAnon').checked;
  const community = activeCommunity;
  messagesFor(community).push({
    author: anon ? 'אנונימי/ת' : profile.name,
    role: anon ? 'זהות מוגנת' : profile.role,
    text,
    time: currentTime(),
    mine: true
  });
  hubSave('chats', chatHistory);
  input.value = '';
  renderChat();
  renderProfile();
  simulateReply(community);
}

// A community member answers shortly after you post
function simulateReply(community) {
  const box = document.getElementById('chatMessages');
  const typing = document.createElement('div');
  typing.id = 'typingIndicator';
  typing.className = 'flex items-center gap-1.5 ps-11';
  typing.innerHTML = '<span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span>';
  if (community === activeCommunity) {
    box.appendChild(typing);
    box.scrollTop = box.scrollHeight;
  }

  setTimeout(() => {
    const who = AUTO_REPLIERS[Math.floor(Math.random() * AUTO_REPLIERS.length)];
    messagesFor(community).push({
      ...who,
      text: AUTO_REPLIES[Math.floor(Math.random() * AUTO_REPLIES.length)],
      time: currentTime()
    });
    hubSave('chats', chatHistory);
    typing.remove();
    if (community === activeCommunity) renderChat();
  }, 1600);
}

// ===== Help Swap: match on what you teach and what you want to learn =====
const MEMBERS = [
  { name: 'דנה קפלן', role: 'סמנכ״לית מוצר', teach: ['הכנה לראיונות', 'אסטרטגיית חיפוש עבודה'], learn: ['כלי AI', 'TikTok וסרטונים קצרים'] },
  { name: 'רועי בר לב', role: 'CTO', teach: ['בקאנד', 'מטלות בית'], learn: ['TikTok וסרטונים קצרים', 'מיתוג אישי'] },
  { name: 'שירה בן דוד', role: 'יוצרת תוכן, 19', teach: ['TikTok וסרטונים קצרים', 'מיתוג אישי'], learn: ['קורות חיים ו־LinkedIn', 'הכנה לראיונות', 'בקאנד'] },
  { name: 'איתי שגב', role: 'מפתח ג׳וניור', teach: ['פרונטאנד', 'כלי AI'], learn: ['הכנה לראיונות', 'משא ומתן על שכר'] },
  { name: 'מאיה גולן', role: 'מנהלת משאבי אנוש', teach: ['משא ומתן על שכר', 'קורות חיים ו־LinkedIn', 'הכנה לראיונות'], learn: ['דאטה ו־AI', 'Excel ונתונים'] },
  { name: 'רות אמיר', role: 'מנכ״לית', teach: ['דיבור מול קהל', 'אסטרטגיית חיפוש עבודה'], learn: ['כלי AI', 'TikTok וסרטונים קצרים'] },
  { name: 'אורן לוין', role: 'מהנדס בכיר', teach: ['הכנה לראיונות', 'מטלות בית', 'בקאנד'], learn: ['כלי AI', 'מיתוג אישי'] },
  { name: 'ליאור כץ', role: 'ראש צוות פרונטאנד', teach: ['תיק עבודות ו־GitHub', 'פרונטאנד', 'עיצוב UX/UI'], learn: ['כלי AI', 'אנגלית לעבודה'] },
  { name: 'נועה שפירא', role: 'מגייסת בכירה', teach: ['קורות חיים ו־LinkedIn', 'אסטרטגיית חיפוש עבודה', 'הכנה לראיונות'], learn: ['TikTok וסרטונים קצרים', 'Excel ונתונים'] },
  { name: 'עמית פרץ', role: 'מנהל פיתוח', teach: ['מטלות בית', 'בקאנד'], learn: ['כלי AI', 'דיבור מול קהל'] },
  { name: 'יעל מזרחי', role: 'יועצת קריירה', teach: ['דיבור מול קהל', 'קורות חיים ו־LinkedIn'], learn: ['דאטה ו־AI', 'פרונטאנד'] },
  { name: 'תמר וייס', role: 'סטודנטית, 22', teach: ['אנגלית לעבודה', 'Excel ונתונים'], learn: ['הכנה לראיונות', 'קורות חיים ו־LinkedIn', 'פרונטאנד'] }
];

let swaps = hubLoad('swaps', {});

function overlap(a, b) {
  const lower = (b || []).map(x => x.toLowerCase());
  return (a || []).filter(x => lower.includes(x.toLowerCase()));
}

function swapMatches(me) {
  return MEMBERS
    .filter(m => m.name !== me.name)
    .map(m => ({ ...m, youLearn: overlap(m.teach, me.learn), theyLearn: overlap(m.learn, me.skills) }))
    .filter(m => m.youLearn.length || m.theyLearn.length)
    .map(m => ({ ...m, perfect: m.youLearn.length > 0 && m.theyLearn.length > 0, score: (m.youLearn.length && m.theyLearn.length ? 10 : 0) + m.youLearn.length * 2 + m.theyLearn.length }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
}

function tags(list, give) {
  return list.map(t => `<span class="skill-tag ${give ? 'give' : ''}">${escapeHtml(t)}</span>`).join(' ');
}

function renderSwap() {
  const grid = document.getElementById('swapGrid');
  const mine = document.getElementById('swapMine');

  if (!account) {
    document.getElementById('swapEditBtn').classList.add('hidden');
    // Signed out: show swaps happening between members, then invite to join
    const pairs = [];
    MEMBERS.forEach((a, i) => MEMBERS.slice(i + 1).forEach(b => {
      const aToB = overlap(a.teach, b.learn), bToA = overlap(b.teach, a.learn);
      if (aToB.length && bToA.length) pairs.push({ a, b, aToB, bToA });
    }));
    mine.innerHTML = `
      <div class="p-5 rounded-2xl bg-[#F4F6FE] border border-[#E2E6FA] flex flex-wrap items-center justify-between gap-4">
        <p class="text-sm text-[#181938] font-semibold">ספרו לנו דבר אחד שאתם יכולים ללמד ודבר אחד שאתם רוצים ללמוד, ונמצא לכם התאמות.</p>
        <button onclick="openSignup()" class="btn-periwinkle px-6 py-3 text-xs uppercase tracking-wider">מצאו לי התאמות</button>
      </div>`;
    grid.innerHTML = pairs.slice(0, 3).map(({ a, b, aToB, bToA }) => `
      <div class="swap-card perfect">
        <p class="text-[10px] font-extrabold text-[#5B67EA] uppercase tracking-wider mb-3">החלפה שקורית עכשיו</p>
        <div class="flex items-center gap-2 mb-4">
          <span class="person-avatar">${initialsOf(a.name)}</span>
          <span class="text-lg text-[#5B67EA] font-black">⇄</span>
          <span class="person-avatar dark">${initialsOf(b.name)}</span>
        </div>
        <p class="text-xs text-[#181938] mb-2"><b>${escapeHtml(a.name)}</b> <span class="text-[#64688A]">${escapeHtml(a.role)}</span> מלמד/ת ${tags(aToB.slice(0, 1))}</p>
        <p class="text-xs text-[#181938]"><b>${escapeHtml(b.name)}</b> <span class="text-[#64688A]">${escapeHtml(b.role)}</span> מלמד/ת ${tags(bToA.slice(0, 1))}</p>
      </div>`).join('');
    return;
  }

  document.getElementById('swapEditBtn').classList.remove('hidden');
  const me = { name: profile.name, skills: profile.skills || [], learn: profile.learn || [] };
  mine.innerHTML = `
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div class="p-4 rounded-2xl bg-[#F4F6FE] border border-[#E2E6FA]">
        <p class="text-[11px] font-extrabold text-[#181938] uppercase tracking-wider mb-2">🎓 את/ה מלמד/ת</p>
        <div class="flex flex-wrap gap-1.5">${me.skills.length ? tags(me.skills, true) : '<span class="text-xs text-[#64688A]">הוסיפו משהו שאתם יכולים ללמד</span>'}</div>
      </div>
      <div class="p-4 rounded-2xl bg-[#F4F6FE] border border-[#E2E6FA]">
        <p class="text-[11px] font-extrabold text-[#181938] uppercase tracking-wider mb-2">🌱 את/ה לומד/ת</p>
        <div class="flex flex-wrap gap-1.5">${me.learn.length ? tags(me.learn) : '<span class="text-xs text-[#64688A]">הוסיפו משהו שאתם רוצים ללמוד</span>'}</div>
      </div>
    </div>`;

  const matches = swapMatches(me);
  if (!matches.length) {
    grid.innerHTML = `<p class="text-sm text-[#64688A] col-span-full">עוד אין התאמות. הוסיפו עוד כמה דברים שאתם מלמדים או רוצים ללמוד.</p>`;
    return;
  }

  grid.innerHTML = matches.map(m => {
    const state = swaps[m.name];
    const safe = escapeHtml(m.name).replace(/'/g, '&#39;');
    const topic = escapeHtml((m.youLearn[0] || m.theyLearn[0] || '').toLowerCase()).replace(/'/g, '&#39;');
    let action;
    if (state === 'proposed') action = `<button disabled class="btn-outline w-full py-2.5 text-xs font-bold opacity-70">ממתינים לתשובה של ${escapeHtml(m.name.split(' ')[0])}...</button>`;
    else if (state === 'matched') action = `<button onclick="completeSwap('${safe}', '${topic}')" class="btn-periwinkle w-full py-2.5 text-xs uppercase tracking-wider">✓ סיימנו, להגיד תודה</button>`;
    else if (state === 'done') action = `<p class="text-xs font-bold text-[#5B67EA] text-center py-2.5">✓ הוחלף · התודה נשלחה</p>`;
    else action = `<button onclick="proposeSwap('${safe}')" class="btn-periwinkle w-full py-2.5 text-xs uppercase tracking-wider">הצעת החלפה</button>`;

    return `
      <div class="swap-card ${m.perfect ? 'perfect' : ''}">
        <span class="self-start mb-3 text-[10px] font-extrabold uppercase tracking-wider ${m.perfect ? 'text-white bg-[#5B67EA]' : 'text-[#5B67EA] bg-[#F4F6FE]'} px-2.5 py-1 rounded-full">${m.perfect ? '⇄ התאמה מלאה' : (m.youLearn.length ? 'יכול/ה לעזור לך' : 'צריך/ה אותך')}</span>
        <div class="flex items-center gap-3 mb-4">
          <span class="person-avatar dark">${initialsOf(m.name)}</span>
          <div class="min-w-0">
            <p class="text-sm font-black text-[#181938]">${escapeHtml(m.name)}</p>
            <p class="text-[11px] text-[#64688A]">${escapeHtml(m.role)}</p>
          </div>
        </div>
        <div class="space-y-2.5 text-xs mb-5 flex-1">
          ${m.youLearn.length ? `<div><p class="text-[10px] font-bold text-[#64688A] uppercase tracking-wider mb-1">מלמד/ת אותך</p>${tags(m.youLearn)}</div>` : ''}
          ${m.theyLearn.length ? `<div><p class="text-[10px] font-bold text-[#64688A] uppercase tracking-wider mb-1">לומד/ת ממך</p>${tags(m.theyLearn, true)}</div>` : ''}
        </div>
        ${action}
      </div>`;
  }).join('');
}

function proposeSwap(name) {
  swaps[name] = 'proposed';
  hubSave('swaps', swaps);
  renderSwap();
  showToast('הצעת החלפה נשלחה אל ' + name);
  // Demo: the other side accepts shortly after
  setTimeout(() => {
    if (swaps[name] !== 'proposed') return;
    swaps[name] = 'matched';
    hubSave('swaps', swaps);
    renderSwap();
    showToast(name.split(' ')[0] + ' אישר/ה את ההחלפה! קבעו זמן בצ׳אט ונפגשים ל־30 דקות.');
  }, 2200);
}

function completeSwap(name, topic) {
  swaps[name] = 'done';
  hubSave('swaps', swaps);
  renderSwap();
  openThanks(name, topic);
}

function openSwapEdit() {
  skillChips('editTeachChips', profile.skills || []);
  skillChips('editLearnChips', profile.learn || []);
  document.getElementById('swapEditError').classList.add('hidden');
  document.getElementById('swapModal').classList.remove('hidden');
}

function closeSwapEdit() {
  document.getElementById('swapModal').classList.add('hidden');
}

function saveSwapEdit() {
  const teach = checkedValues('editTeachChips');
  const learn = checkedValues('editLearnChips');
  const err = document.getElementById('swapEditError');
  if (!teach.length || !learn.length) {
    err.innerText = 'בחרו לפחות דבר אחד בכל רשימה.';
    err.classList.remove('hidden');
    return;
  }
  // Keep any custom skills typed in the profile that are not in the chip list
  profile.skills = [...teach, ...(profile.skills || []).filter(x => !SKILLS.includes(x))];
  profile.learn = [...learn, ...(profile.learn || []).filter(x => !SKILLS.includes(x))];
  hubSave('profile', profile);
  closeSwapEdit();
  renderProfile();
  renderSwap();
  showToast('עודכן. הנה ההתאמות שלך');
}

// ===== Thank-you card: a shareable image + LinkedIn post =====
function openThanks(to, what) {
  document.getElementById('thanksTo').value = to || '';
  document.getElementById('thanksWhat').value = what || '';
  document.getElementById('thanksMsg').value = '';
  document.getElementById('thanksModal').classList.remove('hidden');
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(drawThanksCard);
}

function closeThanks() {
  document.getElementById('thanksModal').classList.add('hidden');
}

function thanksValues() {
  return {
    to: document.getElementById('thanksTo').value.trim() || 'מישהו מדהים',
    what: document.getElementById('thanksWhat').value.trim(),
    msg: document.getElementById('thanksMsg').value.trim(),
    from: profile.name
  };
}

function wrapLines(ctx, text, maxWidth) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  words.forEach(w => {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  });
  if (line) lines.push(line);
  return lines;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawThanksCard() {
  const c = document.getElementById('thanksCanvas');
  const ctx = c.getContext('2d');
  const { to, what, msg, from } = thanksValues();
  const font = '"Rubik", -apple-system, sans-serif';
  const right = 1080;

  const sky = ctx.createLinearGradient(0, 0, 0, c.height);
  sky.addColorStop(0, '#2F73D9');
  sky.addColorStop(1, '#A9CFF3');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, c.width, c.height);

  ctx.save();
  ctx.shadowColor = 'rgba(10, 45, 100, 0.25)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = '#FFFFFF';
  roundRect(ctx, 60, 56, 1080, 515, 40);
  ctx.fill();
  ctx.restore();

  // Brand top right, label top left
  ctx.fillStyle = '#5B67EA';
  roundRect(ctx, right - 56, 112, 56, 56, 16);
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(right - 41, 141);
  ctx.lineTo(right - 31, 151);
  ctx.lineTo(right - 14, 131);
  ctx.stroke();
  ctx.direction = 'ltr';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#181938';
  ctx.font = `800 32px ${font}`;
  ctx.fillText('done.', right - 72, 142);
  ctx.direction = 'rtl';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#5B67EA';
  ctx.font = `800 20px ${font}`;
  ctx.fillText('🙏  כרטיס תודה', 120, 142);

  // Main message, right aligned
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#181938';
  ctx.font = `800 64px ${font}`;
  ctx.fillText('תודה רבה,', right, 262);
  ctx.fillStyle = '#5B67EA';
  ctx.fillText(wrapLines(ctx, to + '!', 960)[0], right, 340);

  let y = 402;
  if (what) {
    ctx.fillStyle = '#64688A';
    ctx.font = `600 30px ${font}`;
    wrapLines(ctx, 'שעזרת לי עם ' + what, 960).slice(0, 2).forEach(l => { ctx.fillText(l, right, y); y += 42; });
  }
  if (msg) {
    ctx.fillStyle = '#181938';
    ctx.font = `italic 500 26px ${font}`;
    wrapLines(ctx, '״' + msg + '״', 960).slice(0, 2).forEach(l => { ctx.fillText(l, right, y + 6); y += 36; });
  }

  // Footer
  ctx.fillStyle = '#E2E6FA';
  ctx.fillRect(120, 506, 960, 2);
  ctx.fillStyle = '#181938';
  ctx.font = `700 22px ${font}`;
  ctx.fillText(from + ' —', right, 544);
  ctx.fillStyle = '#64688A';
  ctx.font = `600 20px ${font}`;
  ctx.textAlign = 'left';
  ctx.fillText('לכל אחד יש מה ללמד.', 120, 544);
}

function thanksText() {
  const { to, what, msg } = thanksValues();
  return `תודה רבה ל${to} שעזרת לי${what ? ' עם ' + what : ''}! 🙏${msg ? '\n\n' + msg : ''}\n\nנפגשנו ב־done, המקום שבו סטודנטים וג׳וניורים מוצאים את העבודה הראשונה, ולכל אחד יש מה ללמד ומה ללמוד.`;
}

function recordThanks() {
  const list = hubLoad('thanks', []);
  list.push({ ...thanksValues(), at: new Date().toISOString() });
  hubSave('thanks', list);
}

function downloadThanks() {
  const link = document.createElement('a');
  link.download = 'done-thank-you.png';
  link.href = document.getElementById('thanksCanvas').toDataURL('image/png');
  link.click();
  recordThanks();
  showToast('התמונה נשמרה. צרפו אותה לפוסט ותייגו');
}

function shareThanksLinkedIn() {
  recordThanks();
  const canvas = document.getElementById('thanksCanvas');
  // On phones the native share sheet can send the image and text together
  if (navigator.canShare && window.matchMedia('(pointer: coarse)').matches) {
    canvas.toBlob(blob => {
      const file = new File([blob], 'done-thank-you.png', { type: 'image/png' });
      if (navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], text: thanksText() }).catch(() => {});
      } else {
        window.open('https://www.linkedin.com/feed/?shareActive=true&text=' + encodeURIComponent(thanksText()), '_blank', 'noopener');
      }
    });
    return;
  }
  window.open('https://www.linkedin.com/feed/?shareActive=true&text=' + encodeURIComponent(thanksText()), '_blank', 'noopener');
}

function copyThanksText() {
  navigator.clipboard.writeText(thanksText())
    .then(() => showToast('טקסט הפוסט הועתק'))
    .catch(() => showToast('לא הצלחנו להעתיק, סמנו את הטקסט ידנית'));
}

renderProfile();
renderCommunities();
renderChat();
renderSwap();
renderAccountUI();
renderFeatures();
renderInstallState();
renderPlus();

// Hero help exchange: rotate real-feeling pairs, seniority goes both ways
const EXCHANGES = [
  { giver: ['נועה שפירא', 'מגייסת בכירה'], receiver: ['תמר וייס', 'סטודנטית, 22'], topic: 'ביקורת קורות חיים ב־20 דקות' },
  { giver: ['תמר וייס', 'סטודנטית, 22'], receiver: ['רות אמיר', 'מנכ״לית'], topic: 'עבודה יומיומית עם כלי AI' },
  { giver: ['אורן לוין', 'מהנדס בכיר'], receiver: ['איתי שגב', 'מפתח ג׳וניור'], topic: 'ראיון טכני לתרגול' },
  { giver: ['מאיה גולן', 'מנהלת משאבי אנוש'], receiver: ['אנונימי/ת 🎭', 'זהות מוגנת'], topic: 'משא ומתן על הצעה ראשונה' }
];
let exchangeIndex = 0;

function renderExchange(i) {
  const ex = EXCHANGES[i];
  document.getElementById('exGiverAvatar').innerText = initialsOf(ex.giver[0]);
  document.getElementById('exGiverName').innerText = ex.giver[0];
  document.getElementById('exGiverRole').innerText = ex.giver[1];
  document.getElementById('exReceiverAvatar').innerText = ex.receiver[0].startsWith('אנונימי/ת') ? '🎭' : initialsOf(ex.receiver[0]);
  document.getElementById('exReceiverName').innerText = ex.receiver[0];
  document.getElementById('exReceiverRole').innerText = ex.receiver[1];
  document.getElementById('exTopic').innerText = ex.topic;
  document.getElementById('exchangeDots').innerHTML = EXCHANGES
    .map((_, j) => `<button class="exchange-dot ${j === i ? 'active' : ''}" onclick="goToExchange(${j})" aria-label="Example ${j + 1}"></button>`)
    .join('');
}

function goToExchange(i) {
  const stage = document.getElementById('exchangeStage');
  stage.classList.add('swapping');
  setTimeout(() => {
    exchangeIndex = i;
    renderExchange(i);
    stage.classList.remove('swapping');
  }, 350);
}

renderExchange(0);
if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  setInterval(() => goToExchange((exchangeIndex + 1) % EXCHANGES.length), 4200);
}
