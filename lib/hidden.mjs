// Characters a reader cannot see but a model still receives. They can smuggle
// instructions past a review or split a name so that literal redaction misses it.
const ALWAYS_HIDDEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B\u200E\u200F\u2028\u2029\u202A-\u202E\u2060-\u206F\u3164\uFEFF\uFFA0\uFFF9-\uFFFB\u{E0000}-\u{E007F}]/u;
const LONE_SURROGATE = /[\uD800-\uDFFF]/u;
const JOINER = /[\u200C\u200D]/u;
const VARIATION = /[\u180B-\u180D\u180F\uFE00-\uFE0F\u{E0100}-\u{E01EF}]/u;
// Scripts whose letters are written with joiners, and the few whose letters take variation selectors.
const JOINING = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Nko}\p{Script=Mongolian}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Khmer}\p{Script=Myanmar}\p{Script=Tibetan}]/u;
const VARYING = /[\p{Script=Han}\p{Script=Mongolian}\p{Script=Myanmar}\p{Script=Phags_Pa}]/u;
const EMOJI = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F]/u;
const LETTER = /[\p{L}\p{M}\s]/u;
// The three regional flags in the emoji set are the only visible use of tag characters.
const REGIONAL_FLAG = /\u{1F3F4}\u{E0067}\u{E0062}(?:\u{E0065}\u{E006E}\u{E0067}|\u{E0073}\u{E0063}\u{E0074}|\u{E0077}\u{E006C}\u{E0073})\u{E007F}/gu;

// One pass over ordinary text; the slower neighbour checks run only when something matches.
const SUSPECT = new RegExp([ALWAYS_HIDDEN, LONE_SURROGATE, JOINER, VARIATION].map(rule => rule.source).join('|'), 'u');

function isHidden(character, previous, next) {
  if (ALWAYS_HIDDEN.test(character) || LONE_SURROGATE.test(character)) return true;
  // Joiners shape words in some scripts and link emoji. Anywhere else they only hide.
  if (JOINER.test(character)) {
    const near = [previous, next].map(side => side ?? '');
    return near.some(side => JOINER.test(side)) || !(near.some(side => JOINING.test(side)) || near.every(side => EMOJI.test(side)));
  }
  // One selector may style the symbol before it. A run of them, or one on most letters, carries data.
  if (/[\uFE0E\uFE0F]/.test(character) && /\p{Emoji}/u.test(previous ?? '')) return false;
  if (VARIATION.test(character)) return previous === undefined || VARIATION.test(previous) || (LETTER.test(previous) && !VARYING.test(previous));
  return false;
}

export function hiddenFormatting(value) {
  if (typeof value !== 'string' || !SUSPECT.test(value)) return [];
  const visible = value.replace(REGIONAL_FLAG, flag => '\u{1F3F4}'.repeat(flag.length / 2));
  const found = [], characters = [...visible];
  let index = 0;
  characters.forEach((character, position) => {
    if (isHidden(character, characters[position - 1], characters[position + 1])) {
      found.push({ index, length: character.length, code: 'U+' + character.codePointAt(0).toString(16).toUpperCase().padStart(4, '0') });
    }
    index += character.length;
  });
  return found;
}

export function containsHiddenFormatting(value) { return hiddenFormatting(value).length > 0; }

export function removeHiddenFormatting(value) {
  let text = value, found;
  // Removing one character can leave a joiner beside a letter, so repeat until clean.
  while ((found = hiddenFormatting(text)).length) {
    let clean = '', from = 0;
    for (const { index, length } of found) { clean += text.slice(from, index); from = index + length; }
    text = clean + text.slice(from);
  }
  return text;
}
