// ===== Shared helpers: storage, toast, scrolling, installing the app =====

const STORE_PREFIX = 'wall.';
const OLD_PREFIX = 'done.'; // the site's earlier name; data is carried over once

function store(key, fallback) {
  try {
    let raw = localStorage.getItem(STORE_PREFIX + key);
    if (raw == null) {
      raw = localStorage.getItem(OLD_PREFIX + key);
      if (raw != null) localStorage.setItem(STORE_PREFIX + key, raw);
    }
    return raw ? JSON.parse(raw) : fallback;
  } catch (err) {
    return fallback;
  }
}

function persist(key, value) {
  try {
    localStorage.setItem(STORE_PREFIX + key, JSON.stringify(value));
  } catch (err) {
    // Storage unavailable: keep state in memory only
  }
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------- Safe click handling ----------
// Never build JavaScript inside an HTML attribute from data (an inline handler that calls fn with an id): the browser decodes
// &#39; back to a quote before it runs the code, so data could break out. Instead, buttons carry
// data-act="name" plus plain-text arguments (data-arg, data-arg2), and one listener calls
// the named function from this allowlist. Each script registers its own actions.
const ACTIONS = Object.create(null);

function act(name, ...args) {
  return `data-act="${escapeHtml(name)}"` + args.map((a, i) => ` data-arg${i ? i + 1 : ''}="${escapeHtml(a == null ? '' : a)}"`).join('');
}

function actArgs(el) {
  const out = [];
  for (let i = 1; ('arg' + (i > 1 ? i : '')) in el.dataset; i++) out.push(el.dataset['arg' + (i > 1 ? i : '')]);
  return out;
}

document.addEventListener('click', e => {
  const el = e.target.closest && e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = ACTIONS[el.dataset.act];
  if (typeof fn !== 'function') return;
  const hadFocus = document.activeElement === el;
  const box = hadFocus && el.parentElement ? el.parentElement.closest('[id]') : null;
  fn(...actArgs(el));
  if (box) keepFocus(el, box);
});

// Lists are redrawn after most actions. Put keyboard focus back on the same button,
// or on the list around it when the button is gone.
function keepFocus(el, box) {
  const shown = x => x.isConnected && x.getClientRects().length > 0;
  if (document.activeElement !== document.body && document.activeElement !== el) return;
  if (shown(el) || !shown(box)) return;
  const twin = [...box.querySelectorAll('[data-act]')].find(b =>
    b.dataset.act === el.dataset.act && b.dataset.arg === el.dataset.arg && b.dataset.arg2 === el.dataset.arg2 && shown(b));
  if (!twin && !box.hasAttribute('tabindex')) box.setAttribute('tabindex', '-1');
  (twin || box).focus({ preventScroll: true });
}

// <select data-change="name" data-arg="id">: calls name(id, value)
document.addEventListener('change', e => {
  const el = e.target.closest && e.target.closest('[data-change]');
  if (!el) return;
  const fn = ACTIONS[el.dataset.change];
  if (typeof fn === 'function') fn(...actArgs(el), el.value);
});

// Ids that come from outside (an imported file) must look like ids.
function isSafeId(id) {
  return typeof id === 'string' && /^[\w:.-]{1,80}$/.test(id);
}

let toastTimer = null;

// undo (optional): a function that reverses what just happened; adds an Undo button
let toastUndo = null;

function showToast(msg, undo = null) {
  const toast = document.getElementById('toast');
  document.getElementById('toastText').innerText = msg;
  toastUndo = undo;
  document.getElementById('toastUndo').hidden = !undo;
  toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, undo ? 8000 : 4000);
}

function undoToast() {
  const undo = toastUndo;
  hideToast();
  if (undo) undo();
}

function skipToContent() {
  const view = document.querySelector('main[data-view]:not([hidden])');
  if (view) { view.setAttribute('tabindex', '-1'); view.focus(); }
}

function hideToast() {
  toastUndo = null;
  document.getElementById('toast').classList.add('hidden');
}

function scrollToSection(id) {
  const el = document.getElementById(id);
  if (!el) return;
  // Sections live inside tab views; open the right tab first
  const view = el.closest('[data-view]');
  if (view && view.hidden && typeof showView === 'function') showView(view.dataset.view, { keepScroll: true });
  el.scrollIntoView({ behavior: 'smooth' });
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
  showToast(t('Install Early') + ' ✓');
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
  const note = document.getElementById('installedNote');
  note.classList.toggle('hidden', !standalone);
  note.innerText = standalone ? '✓ ' + t('Install Early') : '';
  const ua = navigator.userAgent;
  document.getElementById('iosCard').classList.toggle('highlight', /iPhone|iPad|iPod/i.test(ua));
  document.getElementById('androidCard').classList.toggle('highlight', /Android/i.test(ua));
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
