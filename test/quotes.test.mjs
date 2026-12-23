import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { scenario, corpus } from '../support/cli.mjs';
import { exampleRun } from '../support/run.mjs';
import { correctionRequest, locateQuote, quotations, quoteCheck, sourceContains } from '../lib/quotes.mjs';

const check = (conclusion, change = run => run) => {
  const run = exampleRun();
  run.report.answers[0].conclusion = conclusion;
  return quoteCheck(change(run));
};
const statuses = result => result.answers[0].quotes.map(item => item.status);

test('each quotation is traced to a cited source, an uncited source or nothing', () => {
  const result = check('"completed four sessions" and "needed a detailed checklist" and "I always give up early" and "lazy"');
  assert.deepEqual(statuses(result), ['found', 'uncited', 'missing', 'short']);
  assert.deepEqual(result.answers[0].quotes[1].source_ids, ['S3']);
  assert.deepEqual(result.counts, { found: 1, uncited: 1, missing: 1, fragments: 0, short: 1, unknown_ids: 0 });
});

test('harmless differences match and changed words do not', () => {
  const text = 'I don\u2019t rest \u2014 I start   early,\nthen stop.';
  for (const quote of ["I don't rest", 'START EARLY, then stop', 'I don\u2019t rest \u2026 then stop.', "don't rest - I start [...] stop"]) assert.ok(sourceContains(text, quote), quote);
  for (const quote of ['I do rest', 'then stop ... start early', 'art early', '...', 'hen stop']) assert.ok(!sourceContains(text, quote), quote);
  assert.ok(sourceContains('\u6211\u4ECA\u5929\u5F88\u7D2F\u3002', '\u4ECA\u5929\u5F88\u7D2F'));
});

test('a cut that changes the meaning does not match, and an ordinary cut does', () => {
  for (const [text, quote] of [["I think I can't do this job.", 'I think I can'], ['It is non-negotiable for me.', 'negotiable for me'], ['It cost 3.5 million for it.', '5 million for it'], ['We sold 1,200 units today', '200 units today']]) assert.ok(!sourceContains(text, quote), quote);
  for (const [text, quote] of [["my older brother's car", 'my older brother'], ['I rest\u2014I start again', 'I start again'], ['I rest \u2014 I start', 'i rest\u2014i start'], ['In 2024, I left.', 'in 2024'], ['It ended.Then I left', 'then I left']]) assert.ok(sourceContains(text, quote), quote);
  assert.deepEqual(locateQuote('So: I rest\u2014I start', 'I rest \u2014 I start'), [[4, 18]]);
});

test('mismatched marks still make a quotation', () => {
  assert.deepEqual(quotations('He said \u201Cnever trust a plan" and left. "One more\u201D. Then \u201Clast one\u201D.').map(item => item.quote), ['never trust a plan', 'One more', 'last one']);
});

test('quotation marks are paired without treating inches or apostrophes as quotations', () => {
  assert.deepEqual(quotations('A 10" shelf, it\'s \u201Cone two\u201D, "three four" and \u00ABcinq six\u00BB.').map(item => item.quote), ['one two', 'three four', 'cinq six']);
  assert.deepEqual(quotations('An open " mark\n\nnew paragraph "ok then"').map(item => item.quote), ['ok then']);
});

test('quotation styles of other languages are read', () => {
  const text = '\u4F60\u8BF4"\u6211\u4ECE\u6765\u4E0D\u76F8\u4FE1"\u7136\u540E \u201Enigdy nie ufam\u201D, \u201Eich traue nie\u201C, \u00BBich traue niemandem\u00AB, \u201Djag litar aldrig\u201D, \u00AB je doute \u00BB dit-il \u00AB encore \u00BB.';
  assert.deepEqual(quotations(text).map(item => item.quote.trim()), ['\u6211\u4ECE\u6765\u4E0D\u76F8\u4FE1', 'nigdy nie ufam', 'ich traue nie', 'ich traue niemandem', 'jag litar aldrig', 'je doute', 'encore']);
});

test('located quotations cover the original characters', () => {
  const text = 'So I don\u2019t\nrest until late.';
  assert.deepEqual(locateQuote(text, "don't rest ... late").map(([start, end]) => text.slice(start, end)), ['don\u2019t\nrest', 'late']);
  assert.deepEqual(locateQuote(text, 'never'), []);
  assert.deepEqual(locateQuote('She was late. He was late.', 'he was late'), [[14, 25]]);
});

test('a quotation assembled from scattered words is not accepted', () => {
  assert.deepEqual(statuses(check('"I...plan...four" and "I reduced my ... completed four sessions"')), ['fragments', 'found']);
});

test('invented source IDs and uncited mentions are listed', () => {
  const [answer] = check('Seen in S1, S3 and S9. Not an ID: E9, 2026.').answers;
  assert.deepEqual([answer.uncited_ids, answer.unknown_ids], [['S3'], ['S9']]);
  assert.deepEqual(check('See S1-S8.').answers[0].unknown_ids, ['S8']);
});

test('a name that looks like an ID is not reported when it came from a source', () => {
  const result = check('You "bought a Galaxy S24" (S1).', run => { run.corpus.sources[0].text = 'I bought a Galaxy S24.'; return run; });
  assert.deepEqual(result.counts, { found: 1, uncited: 0, missing: 0, fragments: 0, short: 0, unknown_ids: 0 });
});

test('the correction request names each problem and is empty when there is none', () => {
  const request = correctionRequest(check('"I always give up early" (S9) and "needed a detailed checklist"'));
  for (const part of ['"I always give up early" does not appear', 'comes from S3', 'S9 is not a supplied source']) assert.ok(request.includes(part), part);
  assert.equal(correctionRequest(check('"completed four sessions"')), '');
  assert.match(correctionRequest('Question 4: Invalid answer status'), /- Question 4/);
});

test('CLI takes a pasted reply to a quotation result and exits 1 on an invented quotation', () => scenario(({ path, put, run, get }) => {
  put('corpus.json', corpus);
  const reply = fileURLToPath(new URL('../examples/synthetic-reply.txt', import.meta.url));
  run(['import-reply', reply, path('corpus.json'), path('report.json')]);
  run(['pack-run', path('corpus.json'), path('report.json'), path('run.json')]);
  const result = run(['check-quotes', path('run.json'), path('quotes.json')], 1);
  assert.deepEqual(JSON.parse(result.stdout), { found: 5, uncited: 0, missing: 1, fragments: 0, short: 0, unknown_ids: 0 });
  assert.equal(get('quotes.json').answers[1].quotes[0].quote, 'never trust a plan that looks too simple');
  const fixed = get('run.json');
  fixed.report.answers[1].conclusion = 'You simplify to begin and add detail to finish.';
  put('fixed.json', fixed);
  run(['check-quotes', path('fixed.json'), path('clean.json')]);
}));

