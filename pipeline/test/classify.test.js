import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify } from '../classify.js';

const cases = [
  // [title, expected, description?, hint?]
  ['סטודנט/ית להנדסת תוכנה', 'student'],
  ['Senior Backend Engineer', null],
  ['Junior Data Analyst', 'junior'],
  ['סטודנט.ית לשיווק', 'student'],
  ['סטודנטית למחלקת כספים', 'student'],
  ['משרת סטודנט - רכש', 'student'],
  ['קניין.ית רכש תפעולי - משרת סטודנט.ית', 'student'],
  ['AI and Signal Processing Research- Student Position', 'student'],
  ['Travel Coordinator (Student)', 'student'],
  ['ERS Student', 'student'],
  ['Internship Software Engineer', 'intern'],
  ['Software Engineering Intern', 'intern'],
  ['מתמחה במשרד עורכי דין', 'intern'],
  ['התמחות בראיית חשבון', 'intern'],
  ['ג׳וניור QA', 'junior'],
  ["ג'וניור מפתח/ת Full Stack", 'junior'],
  ['Jr. Developer', 'junior'],
  ['בוגר/ת תואר במדעי המחשב', 'junior'],
  ['Graduate Program - Finance', 'junior'],
  ['Entry Level Sales Representative', 'junior'],
  ['Entry-level Data Engineer', 'junior'],
  ['מהנדס.ת תוכנה ללא ניסיון', 'junior'],
  ['מפעיל.ת מתחיל.ה', 'junior'],
  // exclusions
  ['Team Lead, Students', null],
  ['Student Program Manager', null],
  ['Engineering Manager', null],
  ['Director of Product', null],
  ['Senior Junior-Talent Recruiter', null],
  ['מנהל.ת צוות טכנולוגי', null],
  ['מנהל/ת משמרת במבה', null],
  ['ראש צוות בייצור', null],
  ['ר"צ תפעול מצונן - אתר שוהם', null],
  // a Hebrew title that opens with the student word names the role, not the boss
  ['סטודנט/ית מזכיר/ת ראש תחום', 'student'],
  // not seniority words
  ['סטודנטית למנהלה', 'student'],
  // no level at all
  ['Software Engineer', null],
  ['Internal Auditor', null],
  ['International Sales', null],
  ['מהנדס/ת מערכת אוויוניקה בהתמחות במערכות תקשורת', null],
  ['', null],
];

for (const [title, expected, description, hint] of cases) {
  test(`classify: ${title || '(empty)'} -> ${expected}`, () => {
    assert.equal(classify(title, description, hint), expected);
  });
}

test('structured hint is used when the title is neutral', () => {
  assert.equal(classify('בקרת חוזי רכש', '', 'student'), 'student');
  assert.equal(classify('Associate Analyst', '', 'junior'), 'junior');
  assert.equal(classify('Associate Analyst', '', 'bogus'), null);
});

test('hint never overrides a seniority word in the title', () => {
  assert.equal(classify('Senior Analyst', '', 'intern'), null);
});

test('description: strong phrases count', () => {
  assert.equal(classify('רכז.ת פיתוח ארגוני', 'דרוש.ה רכז.ת פיתוח ארגוני במשרת סטודנט.ית או משרה חלקית'), 'student');
  assert.equal(classify('כלכלן/ית פרויקטים', 'שנה עד שנתיים ניסיון - יתרון (אפשרי גם ללא ניסיון)'), 'junior');
  assert.equal(classify('Data Analyst', 'This is an entry-level role on our BI team.'), 'junior');
  assert.equal(classify('Data Analyst', 'Part of our summer internship program.'), 'intern');
});

test('description: loose or negated phrases do not count', () => {
  assert.equal(classify('AI Solutions Builder', 'but this is not a junior role, and it is technical'), null);
  assert.equal(classify('Backend Engineer', 'B.Sc. graduate in Computer Science, 5+ years of experience'), null);
  assert.equal(classify('מהנדס/ת', 'התמחות בתחום הרשתות - יתרון'), null);
  assert.equal(classify('Software Engineer', 'Not an entry level position.'), null);
});

// Entry-level titles from a LinkedIn post the user shared (companies added to
// companies.json). Titles with a keyword must match from the title alone.
const POSTED_WITH_KEYWORD = [
  ['Junior Software Engineer', 'junior'], // Cisco
  ['Graduate Digital Design Engineer', 'junior'], // Ceva
  ['Junior Embedded Software & Integration Engineer', 'junior'], // Mentee Robotics
  ['Junior C# Software Developer', 'junior'], // SolarEdge
  ['Junior Control & Navigation Engineer', 'junior'], // Elbit
  ['Graduate QA Automation Engineer', 'junior'], // VAST Data
  ['Junior Embedded Software Engineer', 'junior'], // RAD, Medulla
  ['Junior Algorithm Engineer', 'junior'], // ZOLL
  ['Junior Data Analyst', 'junior'], // DRS RADA
  ['Junior System Integration Engineer', 'junior'], // Parallel Wireless
  ['Junior QA Automation Engineer', 'junior'], // SuperCom
  ['Junior Electronics Engineer', 'junior'], // commIT
  ['Junior BIM Modeler', 'junior'], // Exodigo
  ['Tier 1 SOC Analyst', 'junior'], // TCS: "Tier 1" is an entry-level signal
  ['Junior Full Stack Developer', 'junior'], // Logica-IT
  ['Junior Backend Developer (PHP)', 'junior'], // inManage
  ['Junior QA Tester', 'junior'], // WeDev
  ['Junior Electronics and System Tester', 'junior'], // QualityAI
];
for (const [title, expected] of POSTED_WITH_KEYWORD) {
  test(`posted entry-level title: ${title}`, () => assert.equal(classify(title), expected));
}

// Known exception: the seniority word wins, even with "Junior" in the title.
test('posted: "Junior User Acquisition Manager" (Moon Active) is excluded by "Manager"', () => {
  assert.equal(classify('Junior User Acquisition Manager'), null);
});

// Titles with no level keyword. From the title alone they are NOT kept, because
// "Firmware Engineer" is just as often a senior job. They are kept only when the
// source gives a level (hint) or the description says entry level, and not when
// the description also asks for 3+ years.
const NO_KEYWORD = [
  ['Firmware Engineer', 'Requirements: B.Sc. in Computer/Electrical Engineering, 0-2 years of experience in C'],
  ['Global Product Support (GPS) Engineer', 'Recent graduates in Mechanical or Electrical Engineering are welcome'],
  ['Digital Verification Engineer', 'Open to B.Sc. graduates; no experience required'],
  ['Tier 1 SOC Analyst', ''],
  ['טכנאי/ת מערכות מחשוב', 'בוגר/ת קורס טכנאי מחשבים, ניסיון של עד שנה - יתרון'],
  ['תמיכה טכנית', 'מתאים גם ללא ניסיון'],
];
for (const [title, description] of NO_KEYWORD) {
  test(`no-keyword title: ${title}`, () => {
    if (title !== 'Tier 1 SOC Analyst') assert.equal(classify(title), null, 'title alone: dropped');
    assert.equal(classify(title, description), 'junior', 'with an entry-level description: junior');
    assert.equal(classify(title, '', 'junior'), 'junior', 'with a source level hint: junior');
    assert.equal(classify(title, `${description}. 3+ years of experience required`), title === 'Tier 1 SOC Analyst' ? 'junior' : null, 'with 3+ years required: dropped');
  });
}

test('description: years-of-experience phrases', () => {
  assert.equal(classify('QA Engineer', 'ניסיון של עד שנה בבדיקות'), 'junior');
  assert.equal(classify('QA Engineer', 'Up to 1 year of experience'), 'junior');
  assert.equal(classify('Backend Developer', 'בוגר/ת תואר במדעי המחשב, 5 שנות ניסיון'), null);
  assert.equal(classify('Backend Developer', 'B.Sc. graduates, at least 4 years of experience'), null);
});
