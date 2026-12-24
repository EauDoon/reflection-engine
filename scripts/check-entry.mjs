import { readFileSync } from 'node:fs';
import { MAX_BYTES, requireThat } from '../lib/schema.mjs';
import { checkClaims } from '../lib/claims.mjs';

// Usage: node check.mjs claims.txt [notes ...]   Use - to read the claims from standard input.
// Exit 0: every claim passed. Exit 1: fix the listed problems. Exit 2: could not run.
const load = path => {
  const bytes = readFileSync(path === '-' ? 0 : path);
  requireThat(bytes.length <= MAX_BYTES, 'Input exceeds 1 MiB');
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
};
const [claims, ...notes] = process.argv.slice(2);
try {
  requireThat(claims, 'Usage: node check.mjs claims.txt [notes ...]');
  const { problems, notices, summary } = checkClaims(load(claims), notes.map(load).join('\n'));
  for (const notice of notices) console.log(`Note: ${notice}`);
  console.log(problems.length ? `Fix these:\n${problems.map(problem => `- ${problem}`).join('\n')}` : `Passed: ${summary}.`);
  if (problems.length) process.exitCode = 1;
} catch (error) {
  console.error('Error: ' + (error.code ? `File operation failed (${error.code})` : error.message));
  process.exitCode = 2;
}
