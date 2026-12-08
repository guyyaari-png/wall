// Shared helpers: location -> region, Israel detection, HTML -> text, dates.

const REGION_PATTERNS = [
  // Order matters: specific names before broad words like "center" or "north".
  ['remote', [/\bremote\b/, /work from home/, /מהבית/, /היברידי מלא/]],
  ['jerusalem', [/jerusalem/, /ירושלים/, /beit shemesh/, /בית שמש/, /mevaseret/, /מבשרת/, /har hotzvim/, /הר חוצבים/, /maale adumim/, /מעלה אדומים/]],
  ['south', [
    /be.?er.?shev/, /beersheba/, /beer seva/, /באר שבע/, /ashdod/, /אשדוד/, /ashkelon/, /אשקלון/,
    /(kiryat|qiryat) ?gat/, /קרי?ית גת/, /sderot/, /שדרות/, /eilat/, /אילת/, /dimona/, /דימונה/,
    /(kiryat|qiryat) ?malakhi/, /קרי?ית מלאכי/, /ofakim/, /אופקים/, /netivot/, /נתיבות/, /yeruham/, /ירוחם/,
    /mitzpe ramon/, /מצפה רמון/, /\barad\b/, /\bomer\b/, /עומר/, /negev/, /נגב/, /\bsouth\b/, /דרום/,
  ]],
  ['north', [
    /haifa/, /חיפה/, /yokneam/, /yoqneam/, /יקנעם/, /migdal ha.?emek/, /מגדל העמק/, /nazar/, /nazeret/, /נצרת/,
    /karmiel/, /כרמיאל/, /krayot/, /קריות/, /(kiryat|qiryat) ?(bialik|ata|motzkin|yam|shmona)/, /קרי?ית (ביאליק|אתא|מוצקין|ים|שמונה)/,
    /tirat carmel/, /טירת כרמל/, /nesher/, /נשר/, /akko/, /\bacre\b/, /עכו/, /nahariya/, /נהריה/, /afula/, /עפולה/,
    /tiberias/, /טבריה/, /beit she.?an/, /בית שאן/, /beit hashita/, /biet hashita/, /בית השיטה/, /ramat hashofet/, /רמת השופט/,
    /golan/, /גולן/, /shlomi/, /שלומי/, /misgav/, /משגב/, /tefen/, /תפן/, /hadera/, /חדרה/, /caesarea/, /קיסריה/,
    /galil/, /galilee/, /גליל/, /gush segev/, /גוש שגב/, /\bnorth\b/, /צפון/,
  ]],
  ['center', [
    /tel.?aviv/, /\btlv\b/, /תל.?אביב/, /ת"א/, /herzl?iya/, /הרצליה/, /ramat.?gan/, /רמת.?גן/, /petah?.?tik?va/, /petach/, /פתח.?תקו?וה/,
    /ra.?anana/, /רעננה/, /netanya/, /נתניה/, /hod.?hasharon/, /הוד.?השרון/, /kfar.?saba/, /כפר.?סבא/, /rishon/, /ראשון.?לציון/,
    /rehovot/, /רחובות/, /holon/, /חולון/, /bat.?yam/, /בת.?ים/, /givatayim/, /גבעתיים/, /bnei.?brak/, /בני.?ברק/,
    /or.?yehuda/, /אור.?יהודה/, /yehud/, /יהוד/, /airport city/, /איירפורט/, /נתב"ג/, /natbag/, /ben.?gurion airport/,
    /\blod\b/, /לוד/, /ramla/, /רמלה/, /modi.?in/, /מודיעין/, /ness.?ziona/, /nes.?tziona/, /נס.?ציונה/, /rosh.?ha.?ayin/, /ראש.?העין/,
    /shoham/, /שוהם/, /be.?er.?ya.?a?kov/, /באר.?יעקב/, /kiryat.?ono/, /קרית.?אונו/, /ramat.?hasharon/, /רמת.?השרון/,
    /ma.?abarot/, /מעברות/, /kfar.?qasim/, /כפר.?קאסם/, /gush.?dan/, /גוש.?דן/, /sharon/, /שרון/, /shfela/, /שפלה/,
    /tel.?hashomer/, /תל.?השומר/, /\bcent(er|re|ral)\b/, /מרכז/, /givat.?shmuel/, /גבעת.?שמואל/, /\byavne\b/, /יבנה/, /gedera/, /גדרה/,
  ]],
];

export function regionFor(location = '') {
  const s = String(location).toLowerCase();
  if (!s.trim()) return 'other';
  for (const [region, patterns] of REGION_PATTERNS) {
    if (patterns.some((p) => p.test(s))) return region;
  }
  return 'other';
}

// Not a bare "IL": that is also Illinois ("Chicago, IL").
const ISRAEL_TEXT = /israel|ישראל|\bisr\b/i;

/** True when a location string or country code points to Israel. */
export function isIsrael({ location = '', country = '' } = {}) {
  const c = String(country || '').trim().toLowerCase();
  if (c) return c === 'il' || c === 'isr' || c === 'israel';
  if (ISRAEL_TEXT.test(location)) return true;
  // English direction words are not Israeli places ("North Holland", "South Carolina").
  const r = regionFor(String(location).replace(/\b(?:north|south|cent(?:er|re|ral)|sharon)\b/gi, ' '));
  return r !== 'other' && r !== 'remote';
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(s = '') {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Turns (possibly entity-escaped) HTML into plain text. */
export function htmlToText(html = '', max = 4000) {
  let s = String(html || '');
  if (/&lt;\/?[a-z]/i.test(s)) s = decodeEntities(s); // escaped HTML (Greenhouse, Elbit)
  s = s
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  s = decodeEntities(s).replace(/[ \t ]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
  return s.length > max ? s.slice(0, max) : s;
}

/** Returns an ISO string or null. Accepts ISO, epoch ms, and dd.mm.yyyy. */
export function toIso(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number') return new Date(value).toISOString();
  const s = String(value).trim();
  const dmy = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
  if (dmy) {
    const d = new Date(Date.UTC(+dmy[3], +dmy[2] - 1, +dmy[1]));
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function cleanTitle(t = '') {
  return decodeEntities(String(t))
    .replace(/\s+/g, ' ')
    // Internal requisition codes: "… [76044504]", "… (Req 12345)", "… - 8213508"
    .replace(/\s*[[(](?:(?:req(?:uisition)?\.?\s*#?\s*|מס['׳]?\s*משרה\s*:?\s*)\d{3,}|\d{5,})[\])]\s*$/i, '')
    .replace(/\s+[-–]\s*\d{5,}\s*$/, '')
    .trim()
    // "Chip Design Student, Chip Design Student" -> "Chip Design Student"
    .replace(/^(.{4,}?)\s*,\s*\1$/iu, '$1');
}
