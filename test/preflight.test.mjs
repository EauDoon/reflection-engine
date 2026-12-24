import test from 'node:test';
import assert from 'node:assert/strict';
import { statSync, existsSync } from 'node:fs';
import { scenario, corpus } from '../support/cli.mjs';
import { DEFAULT_CONFIG } from '../lib/config.mjs';

test('command help gives the complete positional usage and protects unknown arguments', () =>
  scenario(({ run }) => {
    assert.match(run(['help', 'append-observation']).stdout, /new-experiment.json/);
    assert.match(run(['--help']).stdout, /check-budget/);
    assert.doesNotMatch(run(['help', 'private-input-name'], 1).stderr, /private-input-name/);
    assert.match(run(['missing'], 1).stderr, /--help/);
  })
);

test('packet preflight measures the exact built UTF-8 bytes and honors the selected config', () =>
  scenario(({ run, put, path }) => {
    const input = structuredClone(corpus);
    input.sources[0].text += ' Café <private-marker> 🙂';
    const inputPath = put('input.json', input);
    const configPath = put('config.json', { ...DEFAULT_CONFIG, format: 'json', exclude: ['creative'] });
    const stats = run(['packet-stats', inputPath, configPath]).stdout;
    const result = JSON.parse(stats);
    run(['build', inputPath, path('packet.md'), configPath]);
    assert.equal(result.packet_bytes, statSync(path('packet.md')).size);
    assert.equal(result.selected_sources, 2);
    assert.equal(result.omitted_sources, 1);
    assert.equal(result.questions, 3);
    assert.doesNotMatch(stats, /private-marker|S1|creative/);
    const check = (limit, code) => run(['check-budget', String(limit), inputPath, configPath], code);
    assert.equal(JSON.parse(check(result.packet_bytes, 0).stdout).within_budget, true);
    assert.equal(JSON.parse(check(result.packet_bytes - 1, 1).stdout).within_budget, false);
    for (const invalid of ['0', '1.5', '1e3', '9007199254740992']) {
      assert.match(check(invalid, 1).stderr, /positive safe integer/);
    }
  })
);

test('whole-episode options match actual builds after filtering and omit identifiers', () =>
  scenario(({ run, put, path }) => {
    const input = structuredClone(corpus);
    input.sources.push({ ...input.sources[0], id:'extra', text:'Café <example> & 🙂' });
    const config = put('settings.json', { ...DEFAULT_CONFIG, format:'json', exclude:['creative'] });
    const file = put('input.json', input);
    const remaining = put('kept.json', { version:1, sources:[input.sources[1]] });
    run(['build', remaining, path('only.md'), config]);
    const limit = statSync(path('only.md')).size;
    const stdout = run(['budget-options', String(limit), file, config]).stdout;
    assert.doesNotMatch(stdout, /extra|S1|E1|Café|creative|example/);
    const { packet_bytes, options } = JSON.parse(stdout);
    assert.equal(options.length, 2);
    assert.deepEqual(options[0], { episode_number:1, omitted_sources:2, packet_bytes:limit,
      bytes_saved:packet_bytes - limit, within_budget:true });
    assert.equal(options[1].within_budget, false);
    assert.deepEqual(JSON.parse(run(['budget-options', '10', remaining]).stdout).options, []);
  })
);

test('batch selections round-trip each whole episode once and refuse partial results', () =>
  scenario(({ run, put, get, path }) => {
    const input = structuredClone(corpus);
    input.sources.push({ ...input.sources[0], id:'extra', text:'Café <marker> 🙂' });
    const file = put('input.json', input);
    const subset = put('first.json', { version:1, sources:[input.sources[0], input.sources[3]] });
    run(['build', subset, path('reference.md')]);
    const limit = statSync(path('reference.md')).size;
    const split = (n, name, code = 0, cap = limit) =>
      run(['split-budget', String(cap), String(n), file, path(name)], code);
    const first = JSON.parse(split(1, 'one.json').stdout);
    assert.equal(first.packet_bytes, limit);
    assert.deepEqual(get('one.json').source_ids, ['S1', 'extra']);
    const ids = [...get('one.json').source_ids];
    for (let n = 2; n <= first.batches; n++) {
      const name = 'batch-' + n + '.json';
      const row = JSON.parse(split(n, name).stdout);
      ids.push(...get(name).source_ids);
      run(['select', file, path(name), path('corpus-' + n)]);
      run(['build', path('corpus-' + n), path('packet-' + n)]);
      assert.equal(row.packet_bytes, statSync(path('packet-' + n)).size);
      assert.ok(row.packet_bytes <= limit);
    }
    assert.deepEqual(ids.sort(), input.sources.map(s => s.id).sort());
    split(1, 'one.json', 1);
    assert.deepEqual(get('one.json').source_ids, ['S1', 'extra']);
    for (const n of [0, first.batches + 1]) split(n, 'invalid.json', 1);
    split(1, 'invalid.json', 1, limit - 1);
    assert.equal(existsSync(path('invalid.json')), false);
    assert.deepEqual(get('input.json'), input);
  })
);
