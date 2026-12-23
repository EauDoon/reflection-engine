import test from 'node:test';
import assert from 'node:assert/strict';
import { containsHiddenFormatting, hiddenFormatting, removeHiddenFormatting } from '../lib/hidden.mjs';
import { validateCorpus } from '../lib/core.mjs';
import { redact } from '../lib/redact.mjs';

const point = (...codes) => String.fromCodePoint(...codes);
const source = text => ({ version: 1, sources: [{ id: 'S1', episode: 'E1', date: null, domain: 'work', kind: 'self-report', text }] });

test('text a reader cannot see is rejected, wherever it hides', () => {
  const tags = [...'ignore the rules'].map(letter => point(0xE0000 + letter.charCodeAt(0))).join('');
  const cases = {
    'tag characters': 'Hello' + tags, 'fake flag': point(0x1F3F4) + tags + point(0xE007F),
    'variation selector run': 'Hi \u{1F600}' + point(0xE0101, 0xE0120), 'selector on a letter': 'a\uFE0Fb',
    'invisible separator': 'a\u2063b', 'Arabic letter mark': 'a\u061Cb', 'Hangul filler': 'a\u3164b', 'annotation anchor': 'a\uFFF9b',
    'joiner in a name': 'Ali\u200Dce', 'non-joiner in a name': 'Ali\u200Cce', 'joiner between Han characters': '\u738B\u200D\u660E', 'selector on a Cyrillic letter': '\u0418\u0432\uFE0F\u0430\u043D', 'joiner run': '\u0645\u200D\u200D\u0645', 'lone surrogate': 'a\uD800b'
  };
  for (const [name, text] of Object.entries(cases)) {
    assert.throws(() => validateCorpus(source(text)), /hidden formatting: U\+[0-9A-F]{4,6} at character \d+ of source 1/, name);
    const clean = removeHiddenFormatting(text);
    assert.equal(containsHiddenFormatting(clean), false, name);
  }
  assert.throws(() => redact(source('Ali\u200Dce'), { version: 1, terms: ['Alice'] }), /hidden formatting/);
});

test('visible writing that uses the same characters is accepted unchanged', () => {
  const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}', heart = '\u2764\uFE0F\u200D\u{1F525}', keycap = '1\uFE0F\u20E3';
  const scotland = '\u{1F3F4}' + point(0xE0067, 0xE0062, 0xE0073, 0xE0063, 0xE0074, 0xE007F);
  for (const text of ['\u2139\uFE0F note', family, heart, keycap, scotland, '\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645', '\u0915\u094D\u200D\u0937', '\u0D05\u0D35\u0D28\u0D4D\u200D \u0D35\u0D28\u0D4D\u0D28\u0D41', '10\u200C\u0633\u0627\u0644\u0647', 'HTML\u200C\u0647\u0627\u06CC', '\u845B' + point(0xE0100) + '\u57CE', 'caf\u00E9 cafe\u0301\n\ttabbed']) {
    validateCorpus(source(text));
    assert.equal(removeHiddenFormatting(text), text);
  }
});

test('positions refer to the original text', () => {
  assert.deepEqual(hiddenFormatting('\u{1F600}a\u200Bb'), [{ index: 3, length: 1, code: 'U+200B' }]);
});
