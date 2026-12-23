// Careers pages that list every open job in their own HTML. One small layout per
// site design; source: { type: 'html', layout, url }. robots.txt is honoured.
import * as cheerio from 'cheerio';
import { cleanTitle } from '../lib/normalize.js';

const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const slug = (s) => squash(s).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 80);
// Keep line breaks between blocks so the classifier sees separate requirements.
const text = ($, el) => squash(($(el).html() || '').replace(/<(br|\/li|\/p|\/div)[^>]*>/gi, ' . ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ')).slice(0, 4000);

export const LAYOUTS = {
  // Adam Total career sites (Migdal, Pelephone…)
  adam: ($, url) => $('.job-card').map((_, el) => ({
    source_id: $(el).attr('data-job-id'),
    title: $(el).attr('data-job-title') || $(el).find('.job-title-button').text(),
    location: squash($(el).find('.job-meta').text()).replace(/^מס' משרה: \d+\s*/, ''),
    description: text($, $(el).find('.job-description-collapse')),
    url,
  })).get(),

  shapir: ($, url) => $('.job-collapsible').map((_, el) => {
    const groups = $(el).find('.collapse-toggler .bottom .group p').map((__, p) => squash($(p).text())).get();
    return {
      source_id: ($(el).attr('id') || '').replace('job-', ''),
      title: squash($(el).find('.top p').first().text()).replace(/\s*משרה \d+$/, ''),
      location: groups[0] || '',
      description: text($, $(el).find('.collapse')),
      url: `${url}#${$(el).attr('id')}`,
    };
  }).get(),

  tidhar: ($, url) => $('.c-career-accordion').map((_, el) => {
    const title = squash($(el).find('.c-career-accordion__info-title').first().text());
    const location = squash($(el).find('.c-career-accordion__info-location').first().text());
    return {
      source_id: slug(`${title} ${location}`),
      title,
      location,
      description: `${squash($(el).find('.c-career-accordion__info-type').first().text())}. ${text($, $(el).find('.c-career-accordion__content-grid'))}`,
      url,
    };
  }).get(),

  sano: ($, url) => $('.job').map((_, el) => {
    const title = squash($(el).find('.top-job .title').first().text());
    const location = squash($(el).find('.top-job .line').eq(1).find('.text').text());
    return { source_id: slug(`${title} ${location}`), title, location, description: text($, $(el).find('.content-job')), url };
  }).get(),

  hadassah: ($, url) => $('a[href*="/wanted/position-"]').map((_, el) => ({
    source_id: ($(el).attr('href').match(/position-(\d+)/) || [])[1],
    title: squash($(el).text()),
    location: 'ירושלים',
    description: '',
    url: new URL($(el).attr('href'), url).toString(),
  })).get(),

  weizmann: ($, url) => $('.job-item a[href*="/jobs/"]').map((_, el) => {
    const all = squash($(el).text());
    return {
      source_id: ($(el).attr('href').match(/jobs\/(\d+)/) || [])[1],
      title: all.split(/\s*Category:/)[0],
      location: 'Rehovot',
      description: all,
      level_hint: /Category:\s*Students\b/.test(all) ? 'student' : null,
      url: new URL($(el).attr('href'), url).toString(),
    };
  }).get(),

  technion: ($, url) => $('.wrapper-job').map((_, el) => {
    const id = ($(el).find('a[href*="jobid="]').attr('href') || '').match(/jobid=(\d+)/);
    return {
      source_id: id ? id[1] : slug($(el).find('.wrap-job').text()),
      title: squash($(el).find('.wrap-job .col-3').text()),
      location: 'חיפה',
      description: text($, $(el).find('.wrap-inner-job')),
      url: id ? `${url}?jobid=${id[1]}` : url,
    };
  }).get(),
};

export function parse(html, source) {
  const layout = LAYOUTS[source.layout];
  if (!layout) throw new Error(`unknown html layout: ${source.layout}`);
  const seen = new Set();
  return layout(cheerio.load(html), source.url)
    .filter((j) => j.source_id && j.title && !seen.has(j.source_id) && seen.add(j.source_id))
    .map((j) => ({ country: 'IL', posted_at: null, level_hint: null, ...j, title: cleanTitle(j.title) }));
}

// Some lists carry no date, but each job page does. Read it for the student and junior jobs only,
// so a post from 2024 is not shown as new.
const DATED_BY_PAGE = new Set(['hadassah']);
const ENTRY_TITLE = /סטודנט|מתמח|ג.?וניור|ללא ניסיון|מתחיל|student|intern\b|junior/i;

export function pageDate(html) {
  const m = cheerio.load(html)('meta[property="article:published_time"]').attr('content');
  return m && !Number.isNaN(Date.parse(m)) ? new Date(m).toISOString() : null;
}

export async function fetchJobs(source, http) {
  const jobs = parse(await http.fetchText(source.url, { robots: true }), source);
  if (!jobs.length) throw new Error('no jobs found in page (layout changed?)');
  if (DATED_BY_PAGE.has(source.layout)) {
    for (const job of jobs.filter((j) => ENTRY_TITLE.test(j.title))) {
      try { job.posted_at = pageDate(await http.fetchText(job.url, { robots: true })); } catch { /* keep the job without a date */ }
    }
  }
  return jobs;
}
