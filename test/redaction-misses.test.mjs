import test from 'node:test';
import assert from 'node:assert/strict';
import { previewRedaction, redact } from '../lib/redact.mjs';
import { scenario } from '../support/cli.mjs';

const corpus = text => ({ version: 1, sources: [{ id: 'S1', episode: 'dinner-with-alice', date: null, domain: 'family', kind: 'self-report', text }] });

test('an accented name matches in both stored forms', () => {
  for (const stored of ['Jos\u00E9', 'Jose\u0301']) for (const term of ['Jos\u00E9', 'Jose\u0301']) {
    assert.equal(redact(corpus(stored + ' left.'), { version: 1, terms: [term] }).corpus.sources[0].text, '[REDACTED_1] left.');
  }
  assert.throws(() => redact(corpus('x'), { version: 1, terms: ['Jos\u00E9', 'Jose\u0301'] }), /unique/);
});

test('partly composed letters and invisible shaping still match, and longer letters do not', () => {
  const one = (text, term) => redact(corpus(text), { version: 1, terms: [term] }).corpus.sources[0].text;
  for (const stored of ['Nguy\u1EC5n', 'Nguy\u00EA\u0303n', 'Nguye\u0302\u0303n']) assert.equal(one(stored + ' left', 'Nguy\u1EC5n'), '[REDACTED_1] left');
  assert.equal(one('Vi\u00EA\u0323t', 'Vi\u1EC7t'), '[REDACTED_1]');
  assert.equal(one('\u0639\u0644\u06CC\u200C\u0631\u0636\u0627 left', '\u0639\u0644\u06CC\u0631\u0636\u0627'), '[REDACTED_1] left');
  assert.equal(one('Jose\u0301 and Jose', 'Jose'), 'Jose\u0301 and [REDACTED_1]');
  const hindi = one('\u0930\u093E\u092E \u0930\u093E\u092E\u094B\u0902 \u0930\u093E\u092E\u093E', '\u0930\u093E\u092E');
  assert.equal(hindi, '[REDACTED_1] [REDACTED_1] [REDACTED_1]');
  assert.equal(one('\u0645\u062D\u0645\u062F\u064C', '\u0645\u062D\u0645\u062F'), '[REDACTED_1]');
  assert.equal(previewRedaction(corpus('Jose\u0301 and Jos\u00E9'), { version: 1, terms: ['jose'] }).terms[0].near_matches_remaining, 2);
  assert.equal(one('\uD55C \uD558', '\uD558'), '\uD55C [REDACTED_1]');
  assert.equal(one('A \u{1F600} b Bob, Bob', 'Bob'), 'A \u{1F600} b [REDACTED_1], [REDACTED_1]');
});

test('a name matches across a line break, either apostrophe and an emoji join', () => {
  const one = (text, term) => redact(corpus(text), { version: 1, terms: [term] }).corpus.sources[0].text;
  assert.equal(one('Ana Lee came. Ana\n  Lee left.', 'Ana Lee'), '[REDACTED_1] came. [REDACTED_1] left.');
  assert.equal(one('O\u2019Brien left', "O'Brien"), '[REDACTED_1] left');
  assert.equal(one('love \u2764\uFE0F\u200D\u{1F525} ok', '\u{1F525}'), 'love \u2764\uFE0F[REDACTED_1] ok');
  assert.equal(one('Keep\n\nthis   spacing, Bob', 'Bob'), 'Keep\n\nthis   spacing, [REDACTED_1]');
  const input = corpus('x'); input.sources[0].episode = 'dinner-ana-lee';
  assert.equal(previewRedaction(input, { version: 1, terms: ['Ana Lee'] }).terms[0].metadata_sources, 1);
});

test('what redaction leaves behind is counted by label', () => {
  const preview = previewRedaction(corpus('Alice met ALICE and Bob.'), { version: 1, terms: ['Alice', 'Bobby'] });
  assert.deepEqual(preview.terms, [
    { label: '[REDACTED_1]', matches: 1, near_matches_remaining: 1, metadata_sources: 1 },
    { label: '[REDACTED_2]', matches: 0, near_matches_remaining: 0, metadata_sources: 0 }
  ]);
});

test('CLI redaction warns about misses without printing a term', () => scenario(({ path, put, run }) => {
  put('corpus.json', corpus('Alice met ALICE.')); put('rules.json', { version: 1, terms: ['Alice', 'Zed'] });
  const { stdout } = run(['redact', path('corpus.json'), path('rules.json'), path('out.json')]);
  assert.match(stdout, /\[REDACTED_2\]: no exact match/);
  assert.match(stdout, /\[REDACTED_1\]: still present with different capitals or accents/);
  assert.match(stdout, /\[REDACTED_1\]: still present in a source ID, episode or domain/);
  assert.ok(!/alice|zed/i.test(stdout));
}));

test('two listed terms that share words are both replaced', () => {
  const check = (text, terms) => {
    const { corpus: result, terms: counts } = redact(corpus(text), { version: 1, terms });
    return [result.sources[0].text, counts.map(term => term.matches)];
  };
  assert.deepEqual(check('Dr Ann Lee came. Ann Lee left.', ['Dr Ann', 'Ann Lee']), ['[REDACTED_1][REDACTED_2] came. [REDACTED_2] left.', [1, 2]]);
  assert.deepEqual(check('Ann Lee\nSmith-Jones left', ['Ann Lee', 'Lee Smith', 'Smith-Jones']), ['[REDACTED_1][REDACTED_2][REDACTED_3] left', [1, 1, 1]]);
  // A term inside a longer one is already gone, and a match may start with a two-unit character.
  assert.deepEqual(check('Ann Lee and Ann', ['Ann', 'Ann Lee', 'Lee']), ['[REDACTED_2] and [REDACTED_1]', [1, 1, 0]]);
  assert.deepEqual(check('\u{1F600} Bob Lee', ['\u{1F600} Bob', 'Bob Lee']), ['[REDACTED_1][REDACTED_2]', [1, 1]]);
});
