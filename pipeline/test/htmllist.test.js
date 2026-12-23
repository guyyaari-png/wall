import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, fetchJobs, pageDate } from '../adapters/htmllist.js';

const run = (layout, html, url = 'https://jobs.example.co.il/list') => parse(html, { layout, url });

test('adam: id, title and place come from the card', () => {
  const [job] = run('adam', `<article class="job-card" data-job-id="77" data-job-title="סטודנט/ית לכלכלה"><div class="job-meta">מס' משרה: 77 גוש דן</div><div class="job-description-collapse">לימודי כלכלה<br>יתרון</div></article>`);
  assert.equal(job.source_id, '77');
  assert.equal(job.title, 'סטודנט/ית לכלכלה');
  assert.equal(job.location, 'גוש דן');
  assert.match(job.description, /כלכלה \. יתרון/);
});

test('weizmann: only the Students category sets the student level', () => {
  const card = (id, cat) => `<div class="job-item"><a href="/career/en/jobs/${id}">Archive Helper Category: ${cat} Capacity: Part Time</a></div>`;
  const jobs = run('weizmann', card(1, 'Students') + card(2, 'Finance'));
  assert.deepEqual(jobs.map((j) => [j.title, j.level_hint]), [['Archive Helper', 'student'], ['Archive Helper', null]]);
  assert.equal(jobs[0].url, 'https://jobs.example.co.il/career/en/jobs/1');
});

test('hadassah, technion, shapir: links lead to the job', () => {
  assert.equal(run('hadassah', '<a href="/wanted/position-1677/">סטודנט.ית למרכזיה</a>')[0].url, 'https://jobs.example.co.il/wanted/position-1677/');
  const tech = run('technion', '<div class="wrapper-job"><div class="wrap-job"><span class="col-3">מתכנת/ת</span></div><div class="wrap-inner-job">תיאור <a href="?jobid=9">x</a></div></div>')[0];
  assert.equal(tech.url, 'https://jobs.example.co.il/list?jobid=9');
  assert.equal(run('shapir', '<div class="job-collapsible" id="job-5"><div class="top"><p>מהנדס משרה 5</p></div></div>')[0].title, 'מהנדס');
});

test('the same job listed twice is kept once, and an empty page is an error', async () => {
  const a = '<a href="/wanted/position-1/">א</a>';
  assert.equal(run('hadassah', a + a).length, 1);
  await assert.rejects(fetchJobs({ layout: 'sano', url: 'https://x.co.il/' }, { fetchText: async () => '<p>maintenance</p>' }), /no jobs found/);
  assert.throws(() => run('nope', ''), /unknown html layout/);
});

test('hadassah: the real posting date is read from the job page', async () => {
  const page = '<meta property="article:published_time" content="2024-01-15T08:00:00+00:00">';
  assert.equal(pageDate(page), '2024-01-15T08:00:00.000Z');
  assert.equal(pageDate('<p></p>'), null);
  const http = { fetchText: async (u) => (u.includes('position-') ? page : '<a href="/wanted/position-3/">סטודנט.ית למרכזיה</a>') };
  assert.equal((await fetchJobs({ layout: 'hadassah', url: 'https://x.co.il/wanted/careers' }, http))[0].posted_at, '2024-01-15T08:00:00.000Z');
});
