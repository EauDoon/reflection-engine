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
import { checkClaims } from '../lib/claims.mjs';
import { questions } from '../lib/packet.mjs';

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
    const run = (args, input) => spawnSync(process.execPath, [join(folder, 'scripts/check.mjs'), ...args], { encoding: 'utf8', input });
    const notes = join(folder, 'notes.md'), claims = join(folder, 'claims.txt');
    writeFileSync(notes, '# Notes\n\n## 2 May, garden\nI planted only potatoes.\n');
    const good = 'S1 | E1 | 2 May\nQ4 | inference | 4 | S1\n= You kept it simple.\nS1: I planted only potatoes.\n';
    writeFileSync(claims, good);
    assert.equal(run([claims, notes]).status, 0);
    const passed = run(['-', notes], good);
    assert.equal(passed.status, 0, 'claims can come from standard input');
    assert.match(passed.stdout, /^Passed: 1 answer, 1 quotation, 1 source, 1 episode\./);
    const invented = run(['-', notes], good.replace('only potatoes', 'seventeen crops'));
    assert.equal(invented.status, 1);
    assert.match(invented.stdout, /Q4: "I planted seventeen crops\." is not in the supplied text/);
    assert.equal(run([]).status, 2);
    assert.equal(run(['-', join(folder, 'missing.md')], good).status, 2);
  } finally { rmSync(folder, { recursive: true, force: true }); }
});

test('the skill lists every catalog question word for word', () => {
  const skill = readFileSync(join(root, 'skills/reflection-engine/SKILL.md'), 'utf8').replace(/\r\n/g, '\n');
  for (const { id, text } of questions()) assert.ok(skill.includes(`\n${id}. ${text}\n`), `question ${id}`);
});

test('the example in the skill passes its own check', () => {
  const skill = readFileSync(join(root, 'skills/reflection-engine/SKILL.md'), 'utf8').replace(/\r\n/g, '\n');
  const example = /<<'END'\n([\s\S]*?)END\n/.exec(skill)[1];
  const notes = '12 January, work\nexact words from the entry\n14 January, message\nother exact words\n20 January, running\nA run.';
  assert.deepEqual(checkClaims(example, notes).problems, []);
});
