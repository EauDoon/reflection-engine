import { exact, requireThat, validateCorpus } from './schema.mjs';

const escape = term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// One accented name can be stored composed or decomposed. Both look the same, so both match.
const spellings = term => [...new Set([term, term.normalize('NFC'), term.normalize('NFD')])];
const tally = (text, pattern) => [...text.matchAll(pattern)].length;

function checkRules(rules) {
  exact(rules, ['version', 'terms'], 'Redaction rules');
  const { version, terms } = rules;
  requireThat(version === 1 && Array.isArray(terms) && terms.length >= 1 && terms.length <= 100
    && terms.every(term => typeof term === 'string' && term.trim() && term.length <= 200)
    && new Set(terms.map(term => term.normalize('NFC'))).size === terms.length, 'Rules need 1 to 100 unique literal terms, each at most 200 characters');
}

function applyRedaction(corpus, rules) {
  validateCorpus(corpus);
  checkRules(rules);
  const labels = new Map(rules.terms.flatMap((term, index) => spellings(term).map(form => [form, `[REDACTED_${index + 1}]`])));
  const pattern = new RegExp([...labels.keys()].sort((a, b) => b.length - a.length).map(escape).join('|'), 'g');
  const matches = new Map([...labels.values()].map(label => [label, 0]));
  const counts = [];
  const result = { version: 1, sources: corpus.sources.map(source => {
    let substitutions = 0;
    const text = source.text.replace(pattern, term => {
      const label = labels.get(term);
      substitutions++;
      matches.set(label, matches.get(label) + 1);
      return label;
    });
    counts.push({ id: source.id, substitutions });
    return { ...source, text };
  }) };
  validateCorpus(result);
  return { corpus: result, counts, terms: rules.terms.map((term, index) => {
    const label = `[REDACTED_${index + 1}]`;
    const anyCase = new RegExp(spellings(term).map(escape).join('|'), 'giu');
    return {
      label, matches: matches.get(label),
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
