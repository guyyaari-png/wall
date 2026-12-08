import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, cleanUrl } from '../adapters/comeet.js';

const pos = (uid, page) => ({ uid, name: 'Office Assistant', experience_level: 'Intern', url_active_page: page, url_comeet_hosted_page: `https://www.comeet.com/jobs/x/1/${uid}` });

test('comeet: level_hints:false ignores the experience level field', () => {
  assert.equal(parse([pos('A', 'https://x.com/a')])[0].level_hint, 'intern');
  assert.equal(parse([pos('A', 'https://x.com/a')], { level_hints: false })[0].level_hint, null);
});

test('comeet: a careers page shared by several jobs is replaced by each job\'s own page', () => {
  const urls = parse([pos('A', 'https://x.com/career'), pos('B', 'https://x.com/career'), pos('C', 'https://x.com/c')]).map((j) => j.url);
  assert.deepEqual(urls, ['https://www.comeet.com/jobs/x/1/A', 'https://www.comeet.com/jobs/x/1/B', 'https://x.com/c']);
});

test('comeet: ad tracking parameters are removed and real ones kept', () => {
  assert.equal(cleanUrl('https://x.com/apply?position=6D.C6F&utm_id=1&hsa_ad=2&fbclid=z'), 'https://x.com/apply?position=6D.C6F');
});
