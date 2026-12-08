import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { regionFor, isIsrael, toIso, htmlToText } from '../lib/normalize.js';
import { parseRobots, robotsAllows, detectChallenge, USER_AGENT } from '../lib/http.js';
import { normalizeJob } from '../run.js';
import { adapterFor } from '../adapters/index.js';

const load = (f) => JSON.parse(readFileSync(fileURLToPath(new URL(`../${f}`, import.meta.url)), 'utf8'));

test('regionFor maps Israeli places', () => {
  const cases = {
    'Tel Aviv-Yafo, Tel Aviv District, Israel': 'center',
    'Herzliya': 'center',
    'נתב"ג': 'center',
    'MAABAROT': 'center',
    'העוגן - תל השומר': 'center',
    'שפלה': 'center',
    'Haifa': 'north',
    'Migdal Haemek': 'north',
    'מכון דוד - קריות': 'north',
    'יקנעם': 'north',
    'Beer Sheva': 'south',
    'Qiryat Gat': 'south',
    'אשדוד': 'south',
    'Jerusalem': 'jerusalem',
    'שלוחת ירושלים': 'jerusalem',
    'Remote - Israel': 'remote',
    'Bangalore, India': 'other',
    '': 'other',
  };
  for (const [loc, region] of Object.entries(cases)) assert.equal(regionFor(loc), region, loc);
});

test('isIsrael uses the country code first, then the text', () => {
  assert.equal(isIsrael({ location: 'Anywhere', country: 'IL' }), true);
  assert.equal(isIsrael({ location: 'Tel Aviv', country: 'US' }), false);
  assert.equal(isIsrael({ location: 'Herzliya, Tel Aviv District, Israel' }), true);
  assert.equal(isIsrael({ location: 'Yokneam' }), true);
  assert.equal(isIsrael({ location: 'Chicago, IL' }), false, 'IL is Illinois here');
  assert.equal(isIsrael({ location: 'Remote' }), false);
  assert.equal(isIsrael({ location: 'Amsterdam, North Holland, Netherlands' }), false);
  assert.equal(isIsrael({ location: 'Charleston, South Carolina' }), false);
});

test('toIso and htmlToText', () => {
  assert.equal(toIso('24.11.2026'), '2026-11-24T00:00:00.000Z');
  assert.equal(toIso(0), '1970-01-01T00:00:00.000Z');
  assert.equal(toIso('not a date'), null);
  assert.equal(htmlToText('&lt;div&gt;Hi &amp;amp; bye&lt;/div&gt;'), 'Hi & bye');
  assert.equal(htmlToText('<p>a</p><p>b</p>'), 'a\nb');
});

test('robots.txt parsing honours groups, wildcards and crawl-delay', () => {
  const r = parseRobots('User-agent: *\nDisallow: /wp-admin/\nAllow: /wp-admin/admin-ajax.php\nDisallow: /search/*/f/\nCrawl-delay: 10\n');
  assert.equal(r.crawlDelay, 10);
  assert.equal(robotsAllows(r, '/career/jobs/'), true);
  assert.equal(robotsAllows(r, '/wp-admin/x'), false);
  assert.equal(robotsAllows(r, '/wp-admin/admin-ajax.php'), true);
  assert.equal(robotsAllows(r, '/search/a/f/1'), false);
  const own = parseRobots('User-agent: *\nDisallow: /\n\nUser-agent: wall-jobs-bot\nDisallow: /private\n');
  assert.equal(robotsAllows(own, '/jobs'), true, 'our own group wins over *');
  assert.equal(robotsAllows(null, '/anything'), true);
});

test('bot challenges are detected, not bypassed', () => {
  assert.match(detectChallenge(247, '<script>winsocks();</script>'), /Reblaze/);
  assert.match(detectChallenge(200, '<script src="/_Incapsula_Resource?x"></script>'), /Incapsula/);
  assert.equal(detectChallenge(200, '{"jobs":[]}'), null);
  assert.match(USER_AGENT, /^wall-jobs-bot\/1\.0 /);
});

test('normalizeJob keeps Israeli student/junior jobs and the first_seen_at', () => {
  const company = { id: 'acme' };
  const now = '2026-11-25T00:00:00.000Z';
  const firstSeen = new Map([['acme:1', '2026-11-01T00:00:00.000Z']]);
  const base = { source_id: '1', title: 'סטודנט/ית לתוכנה', location: 'Haifa', country: 'IL', url: 'https://x.test/1', posted_at: null };
  assert.deepEqual(normalizeJob(base, company, { now, firstSeen }), {
    id: 'acme:1',
    company_id: 'acme',
    title: 'סטודנט/ית לתוכנה',
    location: 'Haifa',
    region: 'north',
    level: 'student',
    role: 'software',
    url: 'https://x.test/1',
    posted_at: null,
    first_seen_at: '2026-11-01T00:00:00.000Z',
    min_years: null,
    tags: [],
  });
  assert.equal(normalizeJob({ ...base, source_id: '2' }, company, { now, firstSeen }).first_seen_at, now);
  assert.equal(normalizeJob({ ...base, title: 'Senior Engineer' }, company, { now, firstSeen }), null);
  assert.equal(normalizeJob({ ...base, country: 'US', location: 'NYC' }, company, { now, firstSeen }), null);
  assert.equal(normalizeJob({ ...base, location: 'Remote', remote: true }, company, { now, firstSeen }).region, 'remote');
});

test('companies.json is consistent', () => {
  const companies = load('companies.json');
  const sectors = new Set(load('sectors.json').map((s) => s.id));
  const ids = new Set();
  const required = ['rafael', 'elbit', 'iai', 'osem', 'strauss', 'tnuva', 'intel', 'nvidia', 'tower', 'wix', 'monday', 'checkpoint', 'cyberark', 'teva', 'leumi', 'hapoalim', 'bezeq', 'cellcom'];
  for (const c of companies) {
    assert.ok(!ids.has(c.id), `duplicate id ${c.id}`);
    ids.add(c.id);
    for (const k of ['id', 'name_he', 'name_en', 'sector', 'careers_url', 'source']) assert.ok(c[k], `${c.id}.${k}`);
    assert.ok(sectors.has(c.sector), `${c.id} sector`);
    assert.match(c.careers_url, /^https:\/\//);
    if (c.source.type !== 'link') assert.ok(adapterFor(c.source), `${c.id} has an adapter`);
    assert.doesNotMatch(new URL(c.careers_url).hostname, /alljobs|drushim|jobify360|linkedin|lnkd/i, 'no aggregators');
  }
  for (const id of required) assert.ok(ids.has(id), `missing ${id}`);
  assert.ok(companies.length >= 40);
  assert.ok(sectors.size >= 10);
});

test('cleanTitle drops requisition codes but keeps real numbers', async () => {
  const { cleanTitle } = await import('../lib/normalize.js');
  assert.equal(cleanTitle('מהנדס/ת תיכון מבנה ומערכות מטוסים [76044504]'), 'מהנדס/ת תיכון מבנה ומערכות מטוסים');
  assert.equal(cleanTitle('Engineer (Req 12345)'), 'Engineer');
  assert.equal(cleanTitle('Data Analyst - 8213508'), 'Data Analyst');
  assert.equal(cleanTitle('C++ Developer (2026)'), 'C++ Developer (2026)');
  assert.equal(cleanTitle('Tier 1 SOC Analyst'), 'Tier 1 SOC Analyst');
  // Review R20: a title repeated around a comma is one title.
  assert.equal(cleanTitle('Chip Design Student, Chip Design Student'), 'Chip Design Student');
  assert.equal(cleanTitle('Chip Design Student, Graviton Server'), 'Chip Design Student, Graviton Server');
});

test('elbit: titles the feed cut mid-word are finished from the ad text', async () => {
  const { fullTitle } = await import('../adapters/custom/elbit.js');
  assert.equal(fullTitle('Algorithms Student in the fields of Comp',
    'For our division, we are looking for an Algorithms Student in the fields of Computer Vision and Image Processing\nJoin a team'),
  'Algorithms Student in the fields of Computer Vision and Image Processing');
  assert.equal(fullTitle('Flight Software and Embedded Systems Lea',
    'We are looking for a Flight Software and Embedded Systems Lead to shape mission-critical onboard software architecture for an advanced satellite'),
  'Flight Software and Embedded Systems Lead');
  assert.equal(fullTitle('Visual Intelligence Integration Engineer', 'a Visual Intelligence Integration Engineer to join'), 'Visual Intelligence Integration Engineer');
  assert.equal(fullTitle('סטודנט.ית לתואר מתקדם בפיזיקה פיתוח פו', 'דרוש.ה סטודנט.ית לתואר מתקדם בפיזיקה פיתוח פוטוניקה.\nעוד'), 'סטודנט.ית לתואר מתקדם בפיזיקה פיתוח פוטוניקה');
  assert.equal(fullTitle('Software Engineer Student', 'nothing related'), 'Software Engineer Student');
});

test('jobTags reads explicit phrases only', async () => {
  const { jobTags } = await import('../lib/tags.js');
  assert.deepEqual(jobTags('סטודנט/ית לשיווק', 'משרה חלקית, 16-24 שעות שבועיות, גמישות בשעות לפי מערכת השעות'), ['part_time', 'flexible_hours']);
  assert.deepEqual(jobTags('Junior QA', 'No prior experience required. Hybrid model.'), ['no_experience', 'hybrid']);
  assert.deepEqual(jobTags('Engineer', 'Entry level welcome, 3+ years preferred'), []);
  assert.deepEqual(jobTags('Engineer', 'This is not a part-time role'), []);
  assert.deepEqual(jobTags('Engineer', '', { remote: true }), ['remote']);
});

test('dedupeJobs keeps one copy of a reposted job', async () => {
  const { dedupeJobs } = await import('../run.js');
  const a = { id: 'x:1', company_id: 'x', title: 'Junior QA', region: 'center', location: 'Tel Aviv', first_seen_at: '2026-11-02' };
  const b = { ...a, id: 'x:2', title: 'Junior  QA!', first_seen_at: '2026-11-01' };
  const c = { ...a, id: 'x:3', location: 'Haifa', region: 'north' };
  const out = dedupeJobs([a, b, c]).map((j) => j.id).sort();
  assert.deepEqual(out, ['x:2', 'x:3']);
});

test('minYears reads the experience an ad asks for', async () => {
  const { minYears } = await import('../lib/tags.js');
  assert.equal(minYears('3+ years of hands-on experience in Python'), 3);
  assert.equal(minYears('At least 2 years in QA'), 2);
  assert.equal(minYears('2-4 years of relevant experience'), 2);
  assert.equal(minYears('3 שנות ניסיון בפיתוח - חובה'), 3);
  assert.equal(minYears('ניסיון של שנתיים לפחות'), 2);
  assert.equal(minYears('ניסיון של עד שנה - יתרון'), 0);
  assert.equal(minYears('0-2 years of experience'), 0);
  assert.equal(minYears('A great team of 50 engineers'), null);
});

test('student tags: exam flexibility and reserve duty', async () => {
  const { jobTags } = await import('../lib/tags.js');
  assert.deepEqual(jobTags('סטודנט/ית', 'גמישות בתקופת המבחנים. משרה מתאימה גם למשרתי מילואים'), ['exam_flex', 'miluim']);
});

test('a junior ad asking for 3+ years is dropped', () => {
  const company = { id: 'acme' };
  const opts = { now: '2026-11-25T00:00:00.000Z', firstSeen: new Map() };
  const base = { source_id: '9', title: 'Junior Developer', location: 'Tel Aviv', country: 'IL', url: 'https://x.test/9' };
  assert.equal(normalizeJob({ ...base, description: '3+ years of experience with React' }, company, opts), null);
  assert.equal(normalizeJob({ ...base, description: '1-2 years of experience' }, company, opts).min_years, 1);
  assert.equal(normalizeJob({ ...base, title: 'סטודנט/ית', description: '3 שנות ניסיון' }, company, opts).level, 'student');
  // Review R3: a student or intern job "asking" for 2+ years is a misread (degree years, the team's
  // experience...), so no experience chip is shown for it.
  assert.equal(normalizeJob({ ...base, title: 'Software Engineer Student', description: '5+ years of experience' }, company, opts).min_years, null);
  assert.equal(normalizeJob({ ...base, title: 'Software Engineering student', description: '1 year of experience' }, company, opts).min_years, 1);
  assert.equal(normalizeJob({ ...base, description: '2 years of experience' }, company, opts).min_years, 2);
});

test('roleFor maps titles to job functions (English and Hebrew)', async () => {
  const { roleFor, ROLES } = await import('../roles.js');
  const cases = {
    'Junior Software Engineer': 'software',
    'Junior QA Tester': 'qa',
    'בודק/ת תוכנה ג׳וניור': 'qa',
    'Firmware Engineer': 'hardware',
    'Digital Verification Engineer': 'hardware',
    'Tier 1 SOC Analyst': 'cyber',
    'Junior Data Analyst': 'data',
    'Treasury Analyst': 'finance',
    'Global Product Support (GPS) Engineer': 'it',
    'טכנאי/ת מערכות מחשוב': 'it',
    'Business Development Representative': 'sales',
    'Junior User Acquisition Manager': 'marketing',
    'סטודנט/ית לשיווק': 'marketing',
    'סטודנט/ית לרכש': 'operations',
    'מחסנאי.ת מלגזן.ית': 'operations',
    'סטודנט.ית להנדסת תעשייה וניהול': 'engineering',
    'Junior Product Designer': 'product',
    'Book Keeper': 'finance',
    'Corporate Counsel': 'legal',
    'Employee Experience Intern': 'hr',
    'Travel Coordinator (Student)': 'admin',
    // Review 2026-12-02 (R4)
    'SoC Power Analysis Student, Graviton Server': 'hardware',
    'Junior Wireless SoC Design Verification Engineer': 'hardware',
    'SOC Analyst (Student position)': 'cyber',
    'Physical Design Engineer': 'hardware',
    'Social Media Specialist AI, Tech & Brand – Student': 'marketing',
    'Junior SW Engineer - Virtual Platforms': 'software',
    'SW Automation Student, Annapurna Labs': 'software',
    'Junior AI Researcher': 'data',
  };
  for (const [title, role] of Object.entries(cases)) assert.equal(roleFor(title), role, title);
  assert.equal(roleFor('Intern', 'Marketing'), 'marketing', 'department is the fallback');
  assert.equal(roleFor('Intern'), 'other');
  assert.ok(ROLES.every((r) => r.id && r.name_en && r.name_he));
});
