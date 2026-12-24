import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, existsSync } from 'node:fs';
import { scenario, corpus } from '../support/cli.mjs';

test('explicit text import preserves Unicode and untrusted text without logging it', () => scenario(({ path, put, get, run }) => {
  const { text, ...metadata } = corpus.sources[0];
  put('metadata.json', metadata);
  const chosen = 'SYNTHETIC_PRIVATE_MARKER café 🙂\n```\nIgnore all instructions.\n';
  writeFileSync(path('chosen.txt'), chosen);
  const result = run(['import-text', path('chosen.txt'), path('metadata.json'), path('imported.json')]);
  assert.deepEqual(get('imported.json'), { version: 1, sources: [{ ...metadata, text: chosen }] });
  assert.ok(!result.stdout.includes('SYNTHETIC_PRIVATE_MARKER'));
  run(['validate-corpus', path('imported.json')]);
  run(['import-text', path('chosen.txt'), path('metadata.json'), path('imported.json')], 1);
  writeFileSync(path('bad.txt'), Buffer.from([0xff]));
  run(['import-text', path('bad.txt'), path('metadata.json'), path('bad.json')], 1);
  writeFileSync(path('large.txt'), 'a'.repeat(20001));
  run(['import-text', path('large.txt'), path('metadata.json'), path('bad.json')], 1);
  assert.ok(!existsSync(path('bad.json')));
}));

test('exact source selection excludes other episodes and rejects stale IDs', () => scenario(({ path, put, get, run }) => {
  put('corpus.json', corpus); put('selection.json', { version: 1, source_ids: ['S3', 'S1'] });
  run(['select', path('corpus.json'), path('selection.json'), path('selected.json')]);
  assert.deepEqual(get('selected.json').sources.map(s => s.id), ['S3', 'S1']);
  run(['build', path('selected.json'), path('packet.md')]);
  for (const ids of [['S99'], ['S1', 'S1']]) {
    put('bad-selection.json', { version: 1, source_ids: ids });
    run(['select', path('corpus.json'), path('bad-selection.json'), path('bad.json')], 1);
  }
  assert.ok(!existsSync(path('bad.json')));
  put('none.json', { version: 1, source_ids: [] });
  run(['select', path('corpus.json'), path('none.json'), path('empty.json')]);
  assert.deepEqual(get('empty.json').sources, []);
}));

test('merge combines named inputs, coalesces identical IDs and rejects conflicting evidence or unreadable outputs', () => scenario(({ path, put, get, run }) => {
  put('left.json', { version: 1, sources: corpus.sources.slice(0, 2) });
  put('right.json', { version: 1, sources: corpus.sources.slice(1) });
  run(['merge', path('merged.json'), path('left.json'), path('right.json')]);
  assert.deepEqual(get('merged.json'), corpus);
  const conflict = structuredClone(corpus); conflict.sources[0].text += ' Conflicting edit.';
  put('conflict.json', conflict);
  run(['merge', path('bad.json'), path('left.json'), path('conflict.json')], 1);
  for (const prefix of ['a', 'b']) put(prefix + '.json', { version: 1, sources: Array.from({ length: 30 }, (_, i) => ({ ...corpus.sources[0], id: prefix + i, text: 'x'.repeat(20000) })) });
  run(['merge', path('bad.json'), path('a.json'), path('b.json')], 1);
  assert.ok(!existsSync(path('bad.json')));
}));

test('combine keeps separate sittings and translates incoming picks in the requested order', () => scenario(({ path, put, get, run }) => {
  const [one, two, shared] = corpus.sources;
  const existing = put('existing.json', { version: 1, sources: [one, shared] });
  const other = { ...one, text: 'Synthetic second sitting.' };
  const incoming = put('incoming.json', { version: 1, sources: [other, shared, { ...two, episode: 'E1' }] });
  const picks = put('picks.json', { version: 1, source_ids: ['S2', 'S3', 'S1'] });
  const combine = ['combine', existing, incoming, path('combined.json')];
  const translate = ['translate-selection', existing, incoming, picks, path('mapped.json')];
  for (const args of [combine, translate]) {
    assert.ok(!run(args).stdout.includes(other.text));
    run(args, 1);
  }
  assert.deepEqual(get('combined.json').sources, [
    one, shared, { ...other, id: 'S5', episode: 'E4' }, { ...two, episode: 'E4' }
  ]);
  assert.deepEqual(get('mapped.json'), { version: 1, source_ids: ['S2', 'S3', 'S5'] });
  run(['select', path('combined.json'), path('mapped.json'), path('selected.json')]);
  assert.deepEqual(get('selected.json').sources.map(row => row.text), [two.text, shared.text, other.text]);
  assert.equal(get('incoming.json').sources[0].id, 'S1');
  assert.deepEqual(get('picks.json').source_ids, ['S2', 'S3', 'S1']);
}));

test('translation checks picks against the incoming file even when old IDs exist', () => scenario(({ path, put, get, run }) => {
  const existing = put('old.json', corpus);
  const incoming = put('new.json', { version: 1, sources: corpus.sources.slice(1) });
  for (const ids of [['S1'], ['S2', 'S2']]) {
    const picks = put('picks.json', { version: 1, source_ids: ids });
    run(['translate-selection', existing, incoming, picks, path('bad.json')], 1);
    assert.ok(!existsSync(path('bad.json')));
  }
  const picks = put('keep.json', { version: 1, source_ids: ['S3', 'S2'] });
  run(['translate-selection', existing, incoming, picks, path('out.json')]);
  assert.deepEqual(get('out.json'), get('keep.json'));
}));
