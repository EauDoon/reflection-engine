import { exact, requireThat, validateCorpus } from './schema.mjs';

const escape = term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const CLUSTER = /[\u1100-\u1112][\u1161-\u1175][\u11A8-\u11C2]?|\P{M}\p{M}*|\p{M}+/gsu;
// Joiners and variation selectors change how a word is drawn, not which word it is.
const INVISIBLE = /[\u180B-\u180D\u180F\u200C\u200D\uFE00-\uFE0F\u{E0100}-\u{E01EF}]/gu;

// One accented letter can be stored in several ways that look the same. Compare a single form,
// and remember where each unit of it came from so the original text can be edited.
function fold(text) {
  let folded = '';
  const starts = [], ends = [];
  for (const { 0: cluster, index } of text.matchAll(CLUSTER)) {
    const form = /^[!-~]$/.test(cluster) ? cluster : cluster.replace(INVISIBLE, '').normalize('NFC').replace(/\s/g, ' ').replace(/[\u2018\u2019\u02BC]/g, "'").replace(/[\u2010\u2011]/g, '-');
    // A line break inside a name is one space, however wide it is.
    if ((!form || (form === ' ' && folded.endsWith(' '))) && ends.length) { ends[ends.length - 1] = index + cluster.length; continue; }
    for (let i = 0; i < form.length; i++) { starts.push(index); ends.push(index + cluster.length); }
    folded += form;
  }
  return { folded, starts, ends };
}

// An accent makes a different letter in these scripts, so "Jose" does not match inside a longer accented one.
// In others a following mark is a vowel or an ending on the same name, and the match takes it along.
const ACCENTED = '[\\p{Script=Latin}\\p{Script=Greek}\\p{Script=Cyrillic}]';
const matcher = (terms, flags) => new RegExp(`(?:${terms.map(escape).join('|')})(?!(?<=${ACCENTED})\\p{M})`, flags);
const withoutAccents = text => fold(text).folded.normalize('NFD').replace(new RegExp(`(?<=${ACCENTED})\\p{M}+`, 'gu'), '').normalize('NFC');
const tally = (text, pattern) => [...text.matchAll(pattern)].length;

// Two terms can share words, as "Dr Ann" and "Ann Lee" do in "Dr Ann Lee". Take both, or the rest of
// the second one stays readable. A match that adds nothing beyond the one before it is skipped.
function* occurrences(folded, pattern) {
  let end = 0;
  pattern.lastIndex = 0;
  for (let match; (match = pattern.exec(folded));) {
    const last = match.index + match[0].length;
    if (last > end) { end = last; yield match; }
    pattern.lastIndex = match.index + String.fromCodePoint(match[0].codePointAt(0)).length;
  }
}

function replaceMatches(text, pattern, replacement) {
  const { folded, starts, ends } = fold(text);
  let result = '', from = 0;
  for (const { 0: match, index } of occurrences(folded, pattern)) {
    // A joiner before the label would join nothing and only hide.
    result += text.slice(from, starts[index]).replace(/[\u200C\u200D]+$/, '') + replacement(match);
    from = ends[index + match.length - 1];
  }
  return result + text.slice(from);
}

// Terms with the same key match the same text, so rules may list only one of them.
export const termKey = term => fold(term).folded;

function checkRules(rules) {
  exact(rules, ['version', 'terms'], 'Redaction rules');
  const { version, terms } = rules;
  requireThat(version === 1 && Array.isArray(terms) && terms.length >= 1 && terms.length <= 100
    && terms.every(term => typeof term === 'string' && term.length <= 200 && termKey(term).trim())
    && new Set(terms.map(termKey)).size === terms.length, 'Rules need 1 to 100 unique literal terms, each at most 200 characters');
  return terms.map(termKey);
}

function applyRedaction(corpus, rules) {
  validateCorpus(corpus);
  const terms = checkRules(rules);
  const labels = new Map(terms.map((term, index) => [term, `[REDACTED_${index + 1}]`]));
  const pattern = matcher([...terms].sort((a, b) => b.length - a.length), 'gu');
  const matches = new Map(terms.map(term => [term, 0]));
  const counts = [];
  const result = { version: 1, sources: corpus.sources.map(source => {
    let substitutions = 0;
    const text = replaceMatches(source.text, pattern, term => {
      substitutions++;
      matches.set(term, matches.get(term) + 1);
      return labels.get(term);
    });
    counts.push({ id: source.id, substitutions });
    return { ...source, text };
  }) };
  validateCorpus(result);
  const remaining = result.sources.map(source => withoutAccents(source.text.replace(/\[REDACTED_\d+\]/g, '\n')));
  const labelWords = text => withoutAccents(text).replace(/[-_]/g, ' ');
  return { corpus: result, counts, terms: terms.map(term => {
    const near = matcher([withoutAccents(term)], 'giu'), nearLabel = matcher([labelWords(term)], 'giu');
    return {
      label: labels.get(term), matches: matches.get(term),
      // Left behind on purpose: matching stays literal and metadata is never rewritten.
      near_matches_remaining: remaining.reduce((sum, text) => sum + tally(text, near), 0),
      metadata_sources: result.sources.filter(source => ['id', 'episode', 'domain'].some(key => tally(labelWords(source[key]), nearLabel))).length
    };
  }) };
}

export function redact(corpus, rules) {
  const { corpus: result, terms } = applyRedaction(corpus, rules);
  return { corpus: result, count: terms.reduce((sum, term) => sum + term.matches, 0), terms };
}

export function previewRedaction(corpus, rules) {
  const { counts, terms } = applyRedaction(corpus, rules);
  return { version: 1, substitutions: terms.reduce((sum, term) => sum + term.matches, 0), terms, sources: counts, unmatched_labels: terms.filter(term => !term.matches).map(term => term.label) };
}

// Names labels only, so the warning can be printed without revealing a term.
export function redactionWarnings(terms) {
  const list = (test, text) => {
    const labels = terms.filter(test).map(term => term.label);
    return labels.length ? [`${labels.join(', ')}: ${text}`] : [];
  };
  return [
    ...list(term => !term.matches, 'no exact match in any source text.'),
    ...list(term => term.near_matches_remaining, 'still present with different capitals or accents.'),
    ...list(term => term.metadata_sources, 'still present in a source ID, episode or domain, which redaction does not change.')
  ];
}
