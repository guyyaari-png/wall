// Regression checks for the site's click handling (review R1, 2026-12-02):
// data such as job, alert or person ids must never end up inside JavaScript in an HTML attribute.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import * as cheerio from 'cheerio';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (f) => readFileSync(root + f, 'utf8');

// Loads js/app.js in a sandbox with just enough of a browser to run it.
function loadApp() {
  const listeners = {};
  const sandbox = {
    console,
    localStorage: { getItem: () => null, setItem: () => {} },
    navigator: {},
    window: { addEventListener: () => {}, matchMedia: () => ({ matches: false }) },
    document: { addEventListener: (type, fn) => { listeners[type] = fn; }, getElementById: () => null }
  };
  vm.createContext(sandbox);
  vm.runInContext(read('js/app.js') + '\n;this.__api = { act, ACTIONS, isSafeId, escapeHtml };', sandbox);
  return { ...sandbox.__api, listeners };
}

// A fake element built from parsed HTML, so the click listener sees what a browser would.
function fakeElement($el) {
  const dataset = {};
  for (const [k, v] of Object.entries($el.attr() || {})) {
    if (k.startsWith('data-')) dataset[k.slice(5).replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase())] = v;
  }
  const el = { dataset, disabled: false, value: '' };
  el.closest = (sel) => (sel === '[data-act]' && 'act' in dataset) || (sel === '[data-change]' && 'change' in dataset) ? el : null;
  return el;
}

const NASTY = [
  "x');window.__pwn=1;('",
  'x");window.__pwn=1;("',
  "x'><img src=x onerror=window.__pwn=1>",
  '</button><script>window.__pwn=1</script>',
  '${window.__pwn=1}',
  '\\\');window.__pwn=1;//'
];

test('act() keeps a crafted id as plain data and calls the handler with it unchanged', () => {
  const { act, ACTIONS, listeners } = loadApp();
  for (const id of NASTY) {
    let got = null;
    ACTIONS.deleteAlert = (x) => { got = x; };
    const html = `<div><button ${act('deleteAlert', id)} class="btn">Delete</button></div>`;
    const $ = cheerio.load(html);
    const buttons = $('button');
    assert.equal(buttons.length, 1, `id ${id} broke the markup`);
    assert.equal($('img, script').length, 0, `id ${id} injected an element`);
    const attrs = Object.keys(buttons.first().attr());
    assert.deepEqual(attrs.filter(a => a.startsWith('on')), [], `id ${id} produced an event handler attribute`);
    assert.equal(buttons.first().attr('data-arg'), id);
    listeners.click({ target: fakeElement(buttons.first()) });
    assert.equal(got, id, 'handler must receive the id exactly');
  }
});

test('act() passes several arguments and only calls allowlisted actions', () => {
  const { act, ACTIONS, listeners } = loadApp();
  let got = null;
  ACTIONS.openCv = (...a) => { got = a; };
  const $ = cheerio.load(`<button ${act('openCv', "u'1", 'a/b"c.pdf')}>x</button><button ${act('constructor')}>y</button>`);
  listeners.click({ target: fakeElement($('button').eq(0)) });
  assert.deepEqual(got, ["u'1", 'a/b"c.pdf']);
  assert.doesNotThrow(() => listeners.click({ target: fakeElement($('button').eq(1)) }));
});

test('data-change passes the id and the new value', () => {
  const { ACTIONS, listeners, escapeHtml } = loadApp();
  let got = null;
  ACTIONS.setStatus = (...a) => { got = a; };
  const id = NASTY[0];
  const $ = cheerio.load(`<select data-change="setStatus" data-arg="${escapeHtml(id)}"></select>`);
  const el = fakeElement($('select'));
  el.value = 'interview';
  listeners.change({ target: el });
  assert.deepEqual(got, [id, 'interview']);
});

test('isSafeId rejects ids that could carry markup or code', () => {
  const { isSafeId } = loadApp();
  for (const ok of ['ness:43622', 'greenhouse:wix:123-abc', 'mf1k2x9', 'a.b_c']) assert.ok(isSafeId(ok), ok);
  for (const bad of [...NASTY, '', 'a b', 'x'.repeat(81), 42, null]) assert.ok(!isSafeId(bad), String(bad));
});

test('no script builds an inline event handler from data', () => {
  const files = [...readdirSync(root + 'js').filter(f => f.endsWith('.js')).map(f => 'js/' + f), 'index.html'];
  const offenders = [];
  for (const f of files) {
    read(f).split('\n').forEach((line, i) => {
      // on<event>="...${...}..." inside a template string
      if (/\bon[a-z]+\s*=\s*["'][^"']*\$\{/i.test(line)) offenders.push(`${f}:${i + 1}`);
    });
  }
  assert.deepEqual(offenders, [], 'use act()/data-act instead of inline handlers with data');
});
