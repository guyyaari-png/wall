// Decides whether a job is for students, interns or juniors.
// classify(title, description?, hint?) -> 'student' | 'intern' | 'junior' | null
//
// Rules, in order:
//  0. A Hebrew title that starts with סטודנט/מתמחה is student/intern.
//  1. A seniority word in the title (senior, lead, manager, ראש צוות, מנהל …) -> null.
//  2. Student / intern / junior keywords in the title decide the level.
//  3. A structured hint from the source (e.g. SmartRecruiters "internship",
//     Rafael/IAI "משרת סטודנט") decides it.
//  4. Only strong phrases in the description count (and a junior phrase is
//     ignored when the description also asks for 3+ years of experience) ("משרת סטודנט",
//     "student position", "entry level", "ללא ניסיון" …). Loose words like
//     "graduate" are ignored there, because senior ads say "B.Sc graduate".

// Hebrew letters are not \w, so build our own boundaries.
const HE = '\\u0590-\\u05FF';
const B = `(?<![A-Za-z${HE}])`; // start boundary
const E = `(?![A-Za-z${HE}])`; // end boundary
// Hebrew gender suffixes: סטודנט/ית, סטודנט.ית, סטודנט(ית), סטודנטית, סטודנטים
const HE_SFX = `(?:\\s*[./\\\\(]?\\s*(?:ית|ה|ת|ים|יות|ות)\\)?)?`;

const rx = (s) => new RegExp(s, 'iu');

const EXCLUDE_TITLE = [
  rx(`${B}(?:senior|sr)${E}`),
  rx(`${B}(?:team|tech|technical|group)?\\s*lead(?:er|ing)?${E}`),
  rx(`${B}manag(?:er|ers|ement)${E}`),
  rx(`${B}(?:head|director|principal|staff|chief|vp|vice president|architect|expert)${E}`),
  rx(`${B}ראש(?:\\s|-)+(?:צוות|תחום|מדור|מחלקה|קבוצה|ענף)`),
  rx(`${B}ר["״]צ${E}`),
  // מנהל, מנהלת, מנהל/ת, מנהלים — but not מנהלה (administration).
  rx(`${B}מנהל(?:\\s*[./\\\\(]?\\s*(?:ת|ים|ות)\\)?)?${E}`),
  rx(`${B}מנהלי${E}`),
  rx(`${B}בכיר${HE_SFX}${E}`),
];

const STUDENT_TITLE = [
  rx(`${B}סטודנט${HE_SFX}${E}`),
  rx(`${B}students?${E}`),
  rx(`${B}working student${E}`),
];

const INTERN_TITLE = [
  rx(`${B}intern(?:s|ship|ships)?${E}`),
  rx(`${B}התמחות${E}`),
  rx(`${B}מתמח(?:ה|ים|ות)${HE_SFX}${E}`),
  rx(`${B}co-?op${E}`),
];

const JUNIOR_TITLE = [
  rx(`${B}junior${E}`),
  rx(`${B}jr${E}\\.?`),
  rx(`${B}ג['׳’\`]?וניור${HE_SFX}${E}`),
  rx(`${B}(?:new\\s+)?grad(?:uate)?s?${E}`),
  rx(`${B}entry[\\s-]?level${E}`),
  rx(`${B}בוגר${HE_SFX}${E}`),
  rx(`${B}בוגרי${E}`),
  rx(`${B}ללא ניסיון${E}`),
  rx(`${B}מתחיל${HE_SFX}${E}`),
  rx(`${B}tier[\\s-]?(?:1|i|one)${E}`), // "Tier 1 SOC Analyst", "Tier-1 Support"
];

const STUDENT_DESC = [
  rx(`משרת\\s+סטודנט`),
  rx(`${B}student (?:position|job|role)${E}`),
  rx(`${B}(?:for|open to) students${E}`),
  rx(`לסטודנטי?ם?${HE_SFX}\\s+(?:לתואר|בשנה|להנדסת|למדעי)`),
];
// Not bare "התמחות": in Hebrew ads it often means "specialisation".
const INTERN_DESC = [rx(`${B}internship (?:position|program|role)${E}`), rx(`תכנית\\s+התמחות`)];
const JUNIOR_DESC = [
  rx(`${B}entry[\\s-]?level${E}`),
  rx(`${B}new grad(?:uate)?s?${E}`),
  rx(`${B}recent graduates?${E}`),
  rx(`${B}no (?:prior |previous )?experience (?:is )?(?:required|needed)${E}`),
  rx(`${B}ללא ניסיון${E}`),
  rx(`${B}(?:ג['׳’\`]?וניור|junior) (?:position|role|משרה)${E}`),
  // 0-2 / 0–1 / 0 to 2 years of experience
  rx(`${B}0\\s*(?:-|–|to)\\s*[12]\\+?\\s*(?:years?|yrs?|שנות|שנים)`),
  rx(`${B}(?:up to|less than|under)\\s+(?:1|one|a)\\s+years?${E}`),
  rx(`${B}(?:b\\.?\\s?sc|b\\.?\\s?a|bachelor'?s?)\\.?\\s+graduates${E}`), // plural: "open to B.Sc. graduates"
  rx(`${B}בוגר${HE_SFX}\\s+(?:תואר|תואר ראשון|קורס)`),
  rx(`ניסיון\\s+של\\s+עד\\s+(?:שנה|שנתיים)`),
  rx(`עד\\s+שנת\\s+ניסיון`),
];

// A description that asks for 3+ years of experience is not entry level,
// whatever else it says ("בוגר/ת תואר ... 5 שנות ניסיון").
const SENIOR_YEARS = [
  rx(`${B}(?:[3-9]|1\\d)\\s*\\+?\\s*(?:-\\s*\\d+\\s*)?(?:years?|yrs?)${E}`),
  rx(`${B}(?:[3-9]|1\\d)\\s*\\+?\\s*(?:-\\s*\\d+\\s*)?שנות\\s+ניסיון`),
  rx(`ניסיון\\s+של\\s+(?:לפחות\\s+)?(?:[3-9]|1\\d|שלוש|ארבע|חמש)`),
  rx(`${B}(?:three|four|five|six|seven|eight|ten)\\+?\\s+years${E}`),
];

const LEVELS = new Set(['student', 'intern', 'junior']);

/** Normalizes geresh/quote variants and whitespace. */
function norm(s) {
  return String(s || '')
    .replace(/[׳’‘`´]/g, "'")
    .replace(/[״“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

const any = (list, s) => list.some((r) => r.test(s));

// "this is not a junior role", "לא מתאים לסטודנטים" … must not count.
const NEGATION = /(?:\bnot(?: an?)?|\bno|\bnon|לא|אינו|אינה|אין)[\s-]+(?:\S+[\s-]+)?$/iu;
function anyAffirmed(list, s) {
  for (const r of list) {
    const g = new RegExp(r.source, r.flags.includes('g') ? r.flags : r.flags + 'g');
    for (const m of s.matchAll(g)) {
      if (!NEGATION.test(s.slice(Math.max(0, m.index - 24), m.index))) return true;
    }
  }
  return false;
}

// Hebrew titles that open with the student/intern word describe the role even
// when they also name the boss: "סטודנט/ית מזכיר/ת ראש תחום".
const STUDENT_FIRST = [rx(`^סטודנט${HE_SFX}${E}`), rx(`^מתמח(?:ה|ים|ות)${HE_SFX}${E}`)];

export function isExcludedTitle(title) {
  return any(EXCLUDE_TITLE, norm(title));
}

export function classify(title, description = '', hint = null) {
  const t = norm(title);
  if (!t) return null;
  if (any(STUDENT_FIRST, t)) return /^סטודנט/.test(t) ? 'student' : 'intern';
  if (any(EXCLUDE_TITLE, t)) return null;

  if (any(STUDENT_TITLE, t)) return 'student';
  if (any(INTERN_TITLE, t)) return 'intern';
  if (any(JUNIOR_TITLE, t)) return 'junior';

  if (hint && LEVELS.has(hint)) return hint;

  const d = norm(description).slice(0, 6000);
  if (d) {
    if (anyAffirmed(STUDENT_DESC, d)) return 'student';
    if (anyAffirmed(INTERN_DESC, d)) return 'intern';
    if (anyAffirmed(JUNIOR_DESC, d) && !any(SENIOR_YEARS, d)) return 'junior';
  }
  return null;
}

export default classify;
