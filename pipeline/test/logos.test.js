import { test } from 'node:test';
import assert from 'node:assert/strict';
import { iconCandidates } from '../tools/fetch-logos.js';

test('iconCandidates prefers apple-touch-icon, then SVG, then larger sizes, and ends with /favicon.ico', () => {
  const html = `<head>
    <link rel="icon" href="/fav-16.png" sizes="16x16">
    <link rel="icon" href="/fav-64.png" sizes="64x64">
    <link rel="icon" type="image/svg+xml" href="/logo.svg">
    <link rel="apple-touch-icon" href="https://cdn.example.com/touch.png">
    <link rel="stylesheet" href="/app.css">
  </head>`;
  assert.deepEqual(iconCandidates(html, 'https://example.com/'), [
    'https://cdn.example.com/touch.png',
    'https://example.com/logo.svg',
    'https://example.com/fav-64.png',
    'https://example.com/fav-16.png',
    'https://example.com/favicon.ico'
  ]);
});

test('iconCandidates falls back to /favicon.ico and does not repeat it', () => {
  assert.deepEqual(iconCandidates('<p>no icons</p>', 'https://example.com/a/b'), ['https://example.com/favicon.ico']);
  assert.deepEqual(iconCandidates('<link rel="shortcut icon" href="/favicon.ico">', 'https://example.com/'), ['https://example.com/favicon.ico']);
});
