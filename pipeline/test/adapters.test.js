// Adapter tests against real responses saved in pipeline/fixtures/
// (trimmed; recruiter names and email aliases removed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import * as greenhouse from '../adapters/greenhouse.js';
import * as lever from '../adapters/lever.js';
import * as ashby from '../adapters/ashby.js';
import * as smartrecruiters from '../adapters/smartrecruiters.js';
import * as comeet from '../adapters/comeet.js';
import * as rafael from '../adapters/custom/rafael.js';
import * as elbit from '../adapters/custom/elbit.js';
import * as strauss from '../adapters/custom/strauss.js';
import * as osem from '../adapters/custom/osem.js';
import * as iai from '../adapters/custom/iai.js';
import * as tower from '../adapters/custom/tower.js';
import * as ness from '../adapters/custom/ness.js';

const fx = (name) => readFileSync(fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url)), 'utf8');
const json = (name) => JSON.parse(fx(name));
const byId = (jobs, id) => jobs.find((j) => j.source_id === id);

function assertShape(jobs) {
  assert.ok(jobs.length > 0, 'parsed some jobs');
  for (const j of jobs) {
    assert.equal(typeof j.source_id, 'string');
    assert.ok(j.source_id.length > 0);
    assert.ok(j.title && typeof j.title === 'string', 'title');
    assert.match(j.url, /^https:\/\//, 'absolute https url');
    assert.equal(typeof j.location, 'string');
    if (j.posted_at !== null) assert.ok(!Number.isNaN(Date.parse(j.posted_at)), 'posted_at is ISO');
  }
}

test('greenhouse: parses Payoneer board', () => {
  const jobs = greenhouse.parse(json('greenhouse.json'));
  assertShape(jobs);
  const j = byId(jobs, '8355124');
  assert.equal(j.title, 'AI Platform Engineer, VibeOps');
  assert.match(j.location, /Herzliya/);
  assert.equal(j.posted_at.slice(0, 10), '2026-11-09');
  assert.ok(j.description.length > 0 && !/<[a-z]/i.test(j.description), 'description is plain text');
  assert.equal(greenhouse.apiUrl('payoneer'), 'https://boards-api.greenhouse.io/v1/boards/payoneer/jobs?content=true');
});

test('lever: parses WalkMe postings with country', () => {
  const jobs = lever.parse(json('lever.json'));
  assertShape(jobs);
  const tlv = byId(jobs, '5c859e64-95f2-41f0-b8ff-ee92c49048a4');
  assert.equal(tlv.location, 'Tel Aviv');
  assert.equal(tlv.country, 'IL');
  assert.match(tlv.url, /^https:\/\/jobs\.lever\.co\/walkme\//);
  assert.throws(() => lever.parse({ ok: false }));
});

test('ashby: parses monday.com board', () => {
  const jobs = ashby.parse(json('ashby.json'));
  assertShape(jobs);
  const j = byId(jobs, '9b0ac730-cce6-402d-bf3d-3713bcaf9488');
  assert.equal(j.location, 'Tel Aviv');
  assert.equal(j.country, 'IL');
  assert.equal(byId(jobs, '0706b6b9-7371-4945-b1a1-cd594afb0ecd').country, 'Germany');
});

test('smartrecruiters: parses Wix postings and builds job urls', () => {
  const jobs = smartrecruiters.parse(json('smartrecruiters.json'), { company: 'Wix2' });
  assertShape(jobs);
  const j = byId(jobs, '744000163091929');
  assert.equal(j.title, 'Travel Coordinator (Student)');
  assert.equal(j.country, 'IL');
  assert.equal(j.url, 'https://jobs.smartrecruiters.com/Wix2/744000163091929');
  assert.match(smartrecruiters.apiUrl('Wix2', 100), /country=il&limit=100&offset=100$/);
});

test('comeet: parses Pentera positions', () => {
  const jobs = comeet.parse(json('comeet.json'));
  assertShape(jobs);
  const j = byId(jobs, '20.376');
  assert.equal(j.title, 'AI Security Researcher');
  assert.equal(j.country, 'IL');
  assert.match(j.location, /Tel Aviv/);
  assert.equal(byId(jobs, '1A.372').country, 'SG');
  assert.equal(
    comeet.apiUrl('C5.00D', 'TOKEN'),
    'https://www.comeet.co/careers-api/2.0/company/C5.00D/positions?token=TOKEN&details=true',
  );
});

test('rafael: parses /api/jobs and flags student jobs', () => {
  const jobs = rafael.parse(json('rafael.json'));
  assertShape(jobs);
  const s = byId(jobs, '14027');
  assert.equal(s.title, 'סטודנט.ית להנדסת תעשייה וניהול');
  assert.equal(s.level_hint, 'student');
  assert.equal(s.location, 'מכון דוד - קריות');
  assert.equal(s.url, 'https://career.rafael.co.il/job/14027');
  assert.equal(byId(jobs, '13916').level_hint, null);
  assert.equal(byId(jobs, '11431').location, 'מכון דוד - קריות / מכון לשם - גוש שגב');
});

test('elbit: parses jobs.json without copying recruiter fields', () => {
  const jobs = elbit.parse(json('elbit.json'));
  assertShape(jobs);
  const j = byId(jobs, '21104');
  assert.equal(j.title, 'AI and Signal Processing Research- Student Position');
  assert.equal(j.location, 'צפון');
  assert.equal(j.url, 'https://elbitsystemscareer.com/job/?jid=21104');
  assert.ok(!/&lt;|<div/.test(j.description), 'description decoded to text');
  for (const job of jobs) assert.deepEqual(Object.keys(job).sort(), ['country', 'description', 'level_hint', 'location', 'location_extra', 'posted_at', 'source_id', 'title', 'url']);
});

test('iai: parses jobs.json and uses the job type as a hint', () => {
  const jobs = iai.parse(json('iai.json'));
  assertShape(jobs);
  assert.equal(byId(jobs, '76050932').level_hint, 'student');
  assert.equal(byId(jobs, '76050932').location, 'נתב"ג');
  assert.equal(byId(jobs, '76050954').level_hint, null);
  assert.equal(byId(jobs, '76050954').url, 'https://jobs.iai.co.il/job/76050954');
});

test('strauss: parses the server-rendered jobs page', () => {
  const jobs = strauss.parse(fx('strauss.html'));
  assertShape(jobs);
  const j = byId(jobs, '118214');
  assert.equal(j.title, 'מפעיל.ת מתחיל.ה');
  assert.equal(j.location, 'צפון');
  assert.equal(j.posted_at, '2026-11-09T00:00:00.000Z');
  assert.equal(j.url, 'https://www.strauss-group.co.il/career/jobs/?jobid=118214');
  assert.ok(byId(jobs, '118265').description.length > 20);
});

test('osem: parses Nestlé search results, Israel only, with total', () => {
  const { jobs, total } = osem.parse(fx('osem.html'));
  assertShape(jobs);
  assert.ok(total >= jobs.length);
  const j = byId(jobs, '1453641933');
  assert.equal(j.title, 'סטודנט/ית למחלקת האיכות במפעל מטרנה אסם נסטלה');
  assert.equal(j.location, 'MAABAROT');
  assert.match(j.url, /^https:\/\/jobdetails\.nestle\.com\/job\//);
  assert.equal(j.posted_at.slice(0, 7), '2026-11');
});

test('tower: parses the jobs table and drops non-Israel rows', () => {
  const html = fx('tower.html');
  const jobs = tower.parse(html);
  assertShape(jobs);
  const rows = (html.match(/data-job_id=/g) || []).length;
  assert.ok(rows > jobs.length, 'fixture has non-Israel rows that are dropped');
  const j = byId(jobs, '9493');
  assert.equal(j.title, 'ERS Student');
  assert.equal(j.location, 'Migdal Haemek');
  assert.equal(j.url, 'https://careers.towersemi.com/job-description/?job_id=9493');
});

test('ness: parses the careers API without recruiter fields', () => {
  const jobs = ness.parse(json('ness.json'));
  assertShape(jobs);
  const j = byId(jobs, '43561');
  assert.equal(j.title, "בודק/ת תוכנה ג'וניור");
  assert.equal(j.location, 'המרכז');
  assert.equal(j.posted_at, '2026-11-24T00:00:00.000Z');
  assert.equal(j.url, 'https://www.ness-tech.co.il/careers/');
  assert.equal(byId(jobs, '43693').location, 'השרון');
  assert.ok(!JSON.stringify(jobs).includes('@'), 'no emails copied');
});
