import test from 'node:test';
import assert from 'node:assert/strict';
import { checkClaims } from '../lib/claims.mjs';

const NOTES = `# Spring notes

## 2 May 2026 - garden
Joe said, "Grow potatoes the first year." I ordered seeds for seventeen crops.

- 9 May 2026: told Ana about the seeds. I said it was going well.

[undated | work] I have not opened the spreadsheet for a month.
`;
const SOURCES = 'S1 | E1 | 2 May 2026 - garden\nS2 | E1 | 9 May 2026\nS3 | E2 | undated | work\n';
const problems = (answers, sources = SOURCES, notes = NOTES) => checkClaims(sources + answers, notes).problems;

test('entries are found under headings, bullets and brackets, and quotations are traced', () => {
  const result = checkClaims(`${SOURCES}Q4 | observed pattern | 7 | S1 S3\n= You prepare more than you do.\nS1: I ordered seeds for seventeen crops\nS3: "not opened the spreadsheet"\n`, NOTES);
  assert.deepEqual(result, { problems: [], notices: [], summary: '1 answer, 2 quotations, 3 sources, 2 episodes' });
});

test('pasted episodes need no notes file, and a skipped one is ignored', () => {
  const pasted = 'S1 | E1\n1. 5 Feb, work. Sent eleven applications.\n\nStill not called Marta.\nskip | 20 Feb, running\n4. 20 Feb, running. Did 14 km.\n';
  assert.deepEqual(problems('Q6 | inference | 5 | S1\n= Volume stood in for the call.\nS1: Still not called Marta\n', pasted, ''), []);
  assert.match(problems('Q6 | inference | 5 | S1\n= Volume.\nS1: Did 14 km\n', pasted, '')[0], /not in the supplied text/);
});

test('invented, misattributed, unlisted and chopped quotations are reported', () => {
  const quote = line => problems(`Q4 | inference | 5 | S1 S2\n= You plan.\n${line}\n`);
  assert.match(quote('S1: I ordered seeds for seventy crops')[0], /is not in the supplied text/);
  assert.match(quote('S2: I ordered seeds for seventeen crops')[0], /is in S1, not S2/);
  assert.match(quote('S3: not opened the spreadsheet')[0], /which Q4 does not list/);
  assert.match(quote('S9: anything at all')[0], /not a listed source/);
  assert.match(quote('S1: Joe ... crops')[0], /too short to check/);
  assert.deepEqual(quote('S1: Grow potatoes the first year ... seeds for seventeen crops'), []);
});

test('status, confidence and conclusion follow the answer rules', () => {
  const first = answer => problems(answer)[0];
  assert.match(first('Q4 | observed pattern | 7 | S1 S2\n= Same event twice.\n'), /two separate episodes/);
  assert.match(first('Q4 | certain | 5 | S1\n= x\n'), /status must be/);
  assert.match(first('Q4 | inference | 11 | S1\n= x\n'), /1 to 10/);
  assert.match(first('Q4 | inference | 5 | S1\n'), /add the conclusion/);
  assert.match(first('Q4 | inference | 5 |\n= x\n'), /at least one source/);
  assert.match(first('Q4 | inference | 5 | S8\n= x\n'), /S8 is not a listed source/);
  assert.match(first('Q4 | insufficient evidence | 4 |\n'), /at most 3/);
  assert.match(first('Q4 | insufficient evidence | 2 |\n= x\n'), /has no conclusion/);
  assert.deepEqual(problems('Q4 | insufficient evidence | 2 |\n'), []);
});

test('an entry that cannot be placed is reported once, without blaming its quotations', () => {
  const answer = 'Q4 | inference | 5 | S1\n= x\nS1: Grow potatoes the first year\n';
  assert.deepEqual(problems(answer, 'S1 | E1 | 3 May 2026\n'), ['S1: no line starts with "3 May 2026". Copy more of the entry\'s first line.']);
  assert.match(problems(answer, 'S1 | E1 | 2 May\n', `${NOTES}\n2 May 2026 - again\n`)[0], /2 lines start/);
  assert.match(problems(answer, 'S1 | E1 | 2 May\nS2 | E2 | 2 May 2026\n')[0], /start at the same line/);
});

test('duplicates, unreadable lines and empty input are reported', () => {
  assert.match(problems('S1 | E1 | 2 May\nQ4 | insufficient evidence | 1 |\n').join('\n'), /S1 is listed twice/);
  assert.match(problems('Q4 | insufficient evidence | 1 |\nQ4 | insufficient evidence | 1 |\n')[0], /Q4 is listed twice/);
  assert.match(problems('Q4 | inference | 5 | S1\n= x\nno source here\n')[0], /Cannot read this line/);
  assert.deepEqual(checkClaims('').problems, ['List at least one source.', 'List at least one answer.']);
});

test('hidden characters are named for the person and do not break a match', () => {
  const result = checkClaims('S1 | E1 | 2 May\nQ4 | inference | 5 | S1\n= x\nS1: only potatoes this year\n', '2 May\nonly po\u200Btatoes this year');
  assert.deepEqual(result.problems, []);
  assert.deepEqual(result.notices, ['S1 contains hidden characters (U+200B). Tell the person.']);
});
