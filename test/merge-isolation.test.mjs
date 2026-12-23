import test from 'node:test';
import assert from 'node:assert/strict';
import { combineCorpora, mergeCorpora } from '../lib/preparation.mjs';
import { readJSON } from '../lib/core.mjs';

test('merged sources keep their evidence text after an input corpus changes', () => {
  const corpus = readJSON(new URL('../examples/synthetic-corpus.json', import.meta.url));
  const left = { version: 1, sources: [structuredClone(corpus.sources[0])] };
  const right = { version: 1, sources: [structuredClone(corpus.sources[1])] };
  const original = left.sources[0].text;
  const merged = mergeCorpora([left, right]);
  left.sources[0].text = 'mutated secret';
  assert.equal(merged.sources[0].text, original);
  merged.sources[0].text = 'merge edit';
  assert.equal(left.sources[0].text, 'mutated secret');
});

test('files made in separate sittings combine without losing which episodes belong together', () => {
  const make = (id, episode, text) => ({ id, episode, date: null, domain: 'work', kind: 'observation', text });
  const today = { version: 1, sources: [make('S1', 'E1', 'New today')] };
  const saved = { version: 1, sources: [make('S1', 'E1', 'Old event'), make('S2', 'E1', 'Old event again'), make('S3', 'E3', 'Another')] };
  const { sources } = combineCorpora(today, saved);
  assert.deepEqual(sources.map(source => source.text), ['New today', 'Old event', 'Old event again', 'Another']);
  assert.equal(new Set(sources.map(source => source.id)).size, 4);
  assert.equal(sources[1].episode, sources[2].episode);
  assert.notEqual(sources[1].episode, 'E1');
  assert.deepEqual(combineCorpora(saved, saved), saved);
  assert.deepEqual(combineCorpora({ version: 1, sources: [] }, saved), saved);
});
