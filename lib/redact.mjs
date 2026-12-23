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
    const form = cluster.replace(INVISIBLE, '').normalize('NFC');
    if (!form && ends.length) ends[ends.length - 1] = index + cluster.length;
    for (let i = 0; i < form.length; i++) { starts.push(index); ends.push(index + cluster.length); }
    folded += form;
  }
  return { folded, starts, ends };
}

// A match must end where a letter ends, so "Jose" is not found inside a longer accented letter.
const matcher = (terms, flags) => new RegExp(`(?:${terms.map(escape).join('|')})(?!\\p{M})`, flags);
const tally = (text, pattern) => [...fold(text).folded.matchAll(pattern)].length;

function replaceMatches(text, pattern, replacement) {
  const { folded, starts, ends } = fold(text);
  let result = '', from = 0;
  for (const { 0: match, index } of folded.matchAll(pattern)) {
    result += text.slice(from, starts[index]) + replacement(match);
    from = ends[index + match.length - 1];
  }
  return result + text.slice(from);
}

function checkRules(rules) {
  exact(rules, ['version', 'terms'], 'Redaction rules');
  const { version, terms } = rules;
  requireThat(version === 1 && Array.isArray(terms) && terms.length >= 1 && terms.length <= 100
    && terms.every(term => typeof term === 'string' && term.length <= 200 && fold(term).folded.trim())
    && new Set(terms.map(term => fold(term).folded)).size === terms.length, 'Rules need 1 to 100 unique literal terms, each at most 200 characters');
  return terms.map(term => fold(term).folded);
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
  return { corpus: result, counts, terms: terms.map(term => {
    const anyCase = matcher([term], 'giu');
    return {
      label: labels.get(term), matches: matches.get(term),
      // Left behind on purpose: matching stays literal and metadata is never rewritten.
      other_case_remaining: result.sources.reduce((sum, source) => sum + tally(source.text.replace(/\[REDACTED_\d+\]/g, '\n'), anyCase), 0),
      metadata_sources: result.sources.filter(source => ['id', 'episode', 'domain'].some(key => tally(source[key], anyCase))).length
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
    ...list(term => term.other_case_remaining, 'still present in different capitalization.'),
    ...list(term => term.metadata_sources, 'still present in a source ID, episode or domain, which redaction does not change.')
  ];
}
