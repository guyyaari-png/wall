// Practical tags students filter by, read from the full ad text (which the
// site never receives). Each tag needs an explicit phrase; nothing is guessed.
//   part_time      משרה חלקית, part-time, 16-24 שעות שבועיות, 2-3 ימים בשבוע
//   no_experience  ללא ניסיון, no experience required, entry level, 0-1 years
//   flexible_hours גמישות בשעות, התאמה למערכת השעות, flexible hours
//   hybrid         היברידי, hybrid
//   remote         מהבית, remote (or the source marks the job remote)
//   exam_flex      גמישות בתקופת מבחנים, flexibility during exams
//   miluim         מתאים/תומך במשרתי מילואים, reservists welcome
const RULES = {
  part_time: [
    /משרה\s+חלקית|חלקיות\s+משרה|part[\s-]?time/i,
    /\d{1,2}\s*[-–]\s*\d{1,2}\s*(?:שעות|hours)\s*(?:שבועיות|בשבוע|per\s+week|a\s+week|weekly)/i,
    /\d\s*[-–]\s*\d\s*ימים\s+בשבוע|\d\s*[-–]\s*\d\s*days\s+(?:a|per)\s+week/i,
    /משרת\s+סטודנט/,
  ],
  no_experience: [
    /ללא\s+ניסיון|אין\s+צורך\s+בניסיון|לא\s+נדרש\s+ניסיון/,
    /no\s+(?:prior\s+|previous\s+)?experience\s+(?:is\s+)?(?:required|needed|necessary)/i,
    /\bentry[\s-]?level\b/i,
    /\b0\s*[-–]\s*1\s*(?:years?|yrs?|שנות|שנים)/i,
  ],
  flexible_hours: [
    /גמישות\s+(?:בשעות|בהיקף|במשמרות)|שעות\s+גמישות|התאמה\s+(?:ל|את\s+ה)?מערכת\s+(?:ה)?שעות|בהתאם\s+למערכת\s+(?:ה)?שעות/,
    /flexible\s+(?:hours|schedule|working\s+hours)/i,
  ],
  hybrid: [/היברידי|hybrid/i],
  remote: [/עבודה\s+מהבית|\bfully\s+remote\b|\bremote[\s-]first\b/i],
  exam_flex: [/(?:גמישות|התחשבות|חופש)[^.\n]{0,25}(?:מבחנים|בחינות|תקופת\s+המבחנים)/, /flexib\w*[^.\n]{0,25}exams?/i],
  miluim: [/מילואים|מילואימניק|reservists?\b|reserve\s+duty/i],
};

// Lowest number of years of experience the ad asks for, or null.
// "3+ years", "at least 2 years", "2-4 years", "3 שנות ניסיון", "ניסיון של שנתיים".
const HE_NUM = { 'שנה': 1, 'שנתיים': 2, 'שלוש': 3, 'ארבע': 4, 'חמש': 5 };
export function minYears(description = '') {
  const text = String(description || '').slice(0, 8000);
  const found = [];
  for (const m of text.matchAll(/\b(\d{1,2})\s*(?:\+|\s*[-–]\s*\d{1,2})?\s*(?:\+\s*)?(?:years?|yrs?)\b(?:\s+of)?(?:\s+\S+){0,4}?\s+experience/gi)) found.push(+m[1]);
  for (const m of text.matchAll(/(?:at\s+least|minimum(?:\s+of)?)\s+(\d{1,2})\s+years?/gi)) found.push(+m[1]);
  for (const m of text.matchAll(/(\d{1,2})\s*\+?\s*(?:[-–]\s*\d{1,2}\s*)?שנות\s+ניסיון/g)) found.push(+m[1]);
  for (const m of text.matchAll(/ניסיון\s+של\s+(?:לפחות\s+|מעל\s+)?(\d{1,2}|שנה|שנתיים|שלוש|ארבע|חמש)/g)) found.push(HE_NUM[m[1]] ?? +m[1]);
  // "ניסיון של עד שנה" / "up to 1 year" mean no minimum.
  const real = found.filter((n) => Number.isFinite(n) && n > 0 && n < 30);
  if (/עד\s+שנה|up\s+to\s+(?:1|one)\s+year|0\s*[-–]\s*[12]\s*(?:years?|שנות|שנים)/i.test(text) && (!real.length || Math.min(...real) <= 2)) return 0;
  return real.length ? Math.min(...real) : null;
}

const NEG = /(?:\bnot|\bno|לא|אינה|אינו)\s+(?:\S+\s+)?$/i;

function has(rules, text) {
  for (const r of rules) {
    const g = new RegExp(r.source, r.flags.includes('g') ? r.flags : r.flags + 'g');
    for (const m of text.matchAll(g)) {
      if (!NEG.test(text.slice(Math.max(0, m.index - 20), m.index))) return true;
    }
  }
  return false;
}

export function jobTags(title = '', description = '', { remote = false } = {}) {
  const text = `${title}\n${description || ''}`.slice(0, 8000);
  const tags = Object.keys(RULES).filter((k) => has(RULES[k], text));
  if (remote && !tags.includes('remote')) tags.push('remote');
  // "3+ years" ads are not "no experience", whatever else they say.
  if (tags.includes('no_experience') && /\b(?:[3-9]|1\d)\s*\+?\s*(?:years?|שנות\s+ניסיון)/i.test(text)) {
    tags.splice(tags.indexOf('no_experience'), 1);
  }
  return tags;
}
