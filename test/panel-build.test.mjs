import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Script } from 'node:vm';
import { buildPanel } from '../scripts/build_panel.mjs';

test('the checked-in panel matches the single-file build byte for byte', () => {
  const output = readFileSync(new URL('../plugins/timeline/panel.html', import.meta.url));
  const html = buildPanel();
  assert.ok(output.equals(Buffer.from(html)), 'Run npm run build:panel and include panel.html in the change');
  assert.doesNotMatch(html, /\/\* @panel |<script\b[^>]*\bsrc=|<link\b[^>]*\brel="stylesheet"/i);
  const scripts = [...html.matchAll(/<script id="(timeline-[^"]+)">([\s\S]*?)<\/script>/g)];
  assert.deepEqual(scripts.map(([,id]) => id), ['timeline-view', 'timeline-shell']);
  for (const [,id,body] of scripts) new Script(body, {filename:id});
});

test('every panel source has exactly one slot in the template', () => {
  const dir = new URL('../src/panel/', import.meta.url);
  const template = readFileSync(new URL('markup.html', dir), 'utf8');
  const slots = [...template.matchAll(/\/\* @panel (\S+) \*\//g)].map(m => m[1]);
  assert.deepEqual(slots.sort(), readdirSync(dir).filter(name => /\.(?:css|js)$/.test(name)).sort());
});
