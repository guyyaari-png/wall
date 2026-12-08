// ===== Cookie-free, anonymous counting =====
// Loads Plausible or Umami only when js/config.js names one, and only for
// visitors who haven't turned on "Do Not Track". Events carry no personal
// data: just which company, role and level a click was for.

const analytics = (() => {
  const cfg = (window.WALL_CONFIG && window.WALL_CONFIG.analytics) || {};
  const dnt = navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true;
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  // On only when the chosen provider also has its id; otherwise nothing would ever load.
  const configured = (cfg.provider === 'plausible' && Boolean(cfg.domain)) || (cfg.provider === 'umami' && Boolean(cfg.websiteId));
  const enabled = configured && !dnt && !local;

  if (enabled && cfg.provider === 'plausible') {
    // Manual mode: we send page views ourselves, because tabs change the #hash.
    window.plausible = window.plausible || function () { (window.plausible.q = window.plausible.q || []).push(arguments); };
    const s = document.createElement('script');
    s.defer = true;
    s.src = 'https://plausible.io/js/script.manual.js';
    s.dataset.domain = cfg.domain;
    document.head.appendChild(s);
  }

  if (enabled && cfg.provider === 'umami') {
    const s = document.createElement('script');
    s.defer = true;
    s.src = 'https://cloud.umami.is/script.js';
    s.dataset.websiteId = cfg.websiteId;
    s.dataset.autoTrack = 'false';
    document.head.appendChild(s);
  }

  // Strip search words and other filters from the URL we report: we count pages, not people's searches.
  const cleanUrl = () => location.origin + location.pathname + (location.hash || '');

  function pageview() {
    if (!enabled) return;
    if (cfg.provider === 'plausible' && window.plausible) window.plausible('pageview', { u: cleanUrl() });
    if (cfg.provider === 'umami') {
      const send = () => window.umami && window.umami.track(props => ({ ...props, url: location.pathname + (location.hash || ''), referrer: '' }));
      window.umami ? send() : window.addEventListener('load', send, { once: true });
    }
  }

  function track(name, props = {}) {
    if (!enabled) return;
    const clean = Object.fromEntries(Object.entries(props).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, String(v).slice(0, 80)]));
    if (cfg.provider === 'plausible' && window.plausible) window.plausible(name, { props: clean, u: cleanUrl() });
    if (cfg.provider === 'umami' && window.umami) window.umami.track(name, clean);
  }

  return { enabled, pageview, track };
})();
