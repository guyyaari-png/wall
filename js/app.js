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

let toastTimer = null;

function showToast(msg) {
  const toast = document.getElementById('toast');
  document.getElementById('toastText').innerText = msg;
  toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 4000);
}

function hideToast() {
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
  showToast('Wall was added to your home screen');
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
