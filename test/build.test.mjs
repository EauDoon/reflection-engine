import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../scripts/build.mjs';
import { sha256 } from '../lib/sha256.mjs';
import { corpus } from '../support/cli.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

test('committed Studio and skill files match their sources', () => {
  for (const [path, text] of build()) assert.ok(readFileSync(join(root, path), 'utf8').replace(/\r\n/g, '\n') === text, `${path} is out of date. Run npm run build.`);
});

test('the Studio policy allows only its own code and no network', () => {
  const [, page] = build().find(([path]) => path === 'docs/index.html');
  const policy = /Content-Security-Policy" content="([^"]+)"/.exec(page)[1];
  const digest = text => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;
  assert.ok(policy.includes(`script-src ${digest(/<script>([\s\S]*?)<\/script>/.exec(page)[1])};`));
  assert.ok(policy.includes(`style-src ${digest(/<style>([\s\S]*?)<\/style>/.exec(page)[1])};`));
  assert.match(policy, /^default-src 'none';/);
  assert.ok(!/connect-src|unsafe|https?:/.test(policy));
  assert.ok(!/innerHTML|insertAdjacentHTML|document\.write|\beval\(|localStorage|sessionStorage|indexedDB/.test(page));
});

test('the portable digest equals the platform digest', () => {
  for (const size of [0, 1, 55, 56, 63, 64, 65, 119, 1000]) for (const letter of ['x', '\u00E9', '\u{1F600}']) {
    const text = letter.repeat(size);
    assert.equal(sha256(text), createHash('sha256').update(text).digest('hex'));
  }
});

test('the skill folder works when copied on its own', () => {
  const folder = mkdtempSync(join(tmpdir(), 'reflection skill '));
  try {
    cpSync(join(root, 'skills/reflection-engine'), folder, { recursive: true });
    const run = (...files) => spawnSync(process.execPath, [join(folder, 'scripts/check.mjs'), ...files.map(file => join(folder, file))], { encoding: 'utf8' });
    writeFileSync(join(folder, 'corpus.json'), JSON.stringify(corpus));
    const reply = readFileSync(join(root, 'examples/synthetic-reply.txt'), 'utf8');
    writeFileSync(join(folder, 'reply.txt'), reply);
    writeFileSync(join(folder, 'fixed.txt'), reply.replace(' You say you \\"never trust a plan that looks too simple\\", yet the', ' The'));
    const invented = run('corpus.json', 'reply.txt');
    assert.equal(invented.status, 1);
    assert.match(invented.stdout, /never trust a plan/);
    assert.equal(run('corpus.json', 'fixed.txt').status, 0);
    assert.equal(run('corpus.json').status, 2);
    writeFileSync(join(folder, 'bad-corpus.json'), JSON.stringify(corpus).replace('I reduced', 'I \u200Breduced'));
    const input = run('bad-corpus.json', 'fixed.txt');
    assert.equal(input.status, 2, 'a problem in the episodes is not blamed on the report');
    assert.match(input.stderr, /U\+200B/);
  } finally { rmSync(folder, { recursive: true, force: true }); }
});
