// ===== Ads: off by default, configured in js/config.js =====
// Rules this file keeps:
//  * Ads only go in the three marked places ([data-ad-slot]); never in the job list or on job cards.
//  * Every ad is labelled "Sponsored" and its link is rel="sponsored".
//  * Direct ads can be matched to the visitor's profession and area from their own profile,
//    which never leaves the browser. Nothing about the visitor is sent to the sponsor.
//  * ?ads=preview shows a sample ad in each place, to check the layout before selling.

const ADS = (() => {
  const cfg = (window.WALL_CONFIG && window.WALL_CONFIG.ads) || {};
  const preview = new URLSearchParams(location.search).get('ads') === 'preview';
  return { cfg, preview, enabled: preview || Boolean(cfg.enabled), adsenseLoaded: false, shown: new Set() };
})();

const SAMPLE_AD = {
  sponsor: 'Sample sponsor',
  slots: ['home', 'jobs-side', 'jobs-bottom'],
  title: { en: 'Your brand in front of students', he: 'המותג שלכם מול סטודנטים' },
  text: { en: 'This is how an ad will look on Early.', he: 'כך תיראה מודעה ב-Early.' },
  cta: { en: 'Learn more', he: 'לפרטים' },
  url: 'https://example.com'
};

function adText(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return value[LANG] || value.en || value.he || '';
}

function adIsLive(ad, slot) {
  if (!ad || !ad.url || !/^https:\/\//i.test(ad.url)) return false;
  if (Array.isArray(ad.slots) && ad.slots.length && !ad.slots.includes(slot)) return false;
  const now = Date.now();
  if (ad.start && Date.parse(ad.start) > now) return false;
  if (ad.end && Date.parse(ad.end) + 864e5 < now) return false;
  // Optional targeting, from the visitor's own on-device profile
  const me = typeof myProfile === 'function' ? myProfile() : {};
  if (Array.isArray(ad.professions) && ad.professions.length && !ad.professions.includes(me.profession)) return false;
  if (Array.isArray(ad.regions) && ad.regions.length && !ad.regions.includes(me.region)) return false;
  return true;
}

function pickAd(slot) {
  if (ADS.preview) return SAMPLE_AD;
  const pool = (ADS.cfg.direct || []).filter(ad => adIsLive(ad, slot));
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
}

function directAdHtml(ad, slot) {
  const img = ad.image && /^https:\/\//i.test(ad.image) ? `<img class="ad-img" src="${escapeHtml(ad.image)}" alt="" loading="lazy">` : '';
  return `
    <a class="ad-card" href="${escapeHtml(ad.url)}" target="_blank" rel="sponsored noopener"
       ${act('adClick', slot, ad.sponsor || '')}>
      ${img}
      <span class="ad-body">
        <span class="ad-label">${t('Sponsored')}${ad.sponsor ? ' · ' + escapeHtml(ad.sponsor) : ''}</span>
        <b dir="auto">${escapeHtml(adText(ad.title))}</b>
        ${ad.text ? `<span class="ad-text" dir="auto">${escapeHtml(adText(ad.text))}</span>` : ''}
        ${ad.cta ? `<span class="ad-cta">${escapeHtml(adText(ad.cta))} ${LANG === 'he' ? '←' : '→'}</span>` : ''}
      </span>
    </a>`;
}

function adClick(slot, sponsor) {
  analytics.track('Ad click', { slot, sponsor });
}
ACTIONS.adClick = adClick;

function loadAdsense(client) {
  if (ADS.adsenseLoaded) return;
  const s = document.createElement('script');
  s.async = true;
  s.crossOrigin = 'anonymous';
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
  document.head.appendChild(s);
  ADS.adsenseLoaded = true;
}

function adsenseHtml(client, slotId) {
  return `
    <div class="ad-card ad-network">
      <span class="ad-label">${t('Sponsored')}</span>
      <ins class="adsbygoogle" style="display:block" data-ad-client="${escapeHtml(client)}" data-ad-slot="${escapeHtml(slotId)}" data-ad-format="auto" data-full-width-responsive="true"></ins>
    </div>`;
}

function renderAds() {
  document.querySelectorAll('[data-ad-slot]').forEach(el => {
    const slot = el.dataset.adSlot;
    el.innerHTML = '';
    el.hidden = true;
    if (!ADS.enabled) return;

    if (!ADS.preview && ADS.cfg.provider === 'adsense') {
      const client = (ADS.cfg.adsense || {}).client;
      const slotId = ((ADS.cfg.adsense || {}).slots || {})[slot];
      if (!client || !slotId) return;
      loadAdsense(client);
      el.innerHTML = adsenseHtml(client, slotId);
      el.hidden = false;
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (err) { /* blocked by an ad blocker */ }
      return;
    }

    const ad = pickAd(slot);
    if (!ad) return;
    el.innerHTML = directAdHtml(ad, slot);
    el.hidden = false;
    const key = slot + '|' + (ad.sponsor || '');
    if (!ADS.shown.has(key)) {
      ADS.shown.add(key);
      analytics.track('Ad view', { slot, sponsor: ad.sponsor || '' });
    }
  });
}
