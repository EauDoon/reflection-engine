import { selectedRun, runDigest } from './run.mjs';

// Opening mark, then every mark that may close it. Languages reuse the same marks in different roles.
const CLOSERS = { '\u201C': '\u201D', '\u201E': '\u201C\u201D', '\u201D': '\u201D', '\u00AB': '\u00BB', '\u00BB': '\u00AB', '\u300C': '\u300D', '\u300E': '\u300F', '"': '"' };
const PROSE = answer => [
  ['conclusion', answer.conclusion], ['counterevidence', answer.counterevidence], ['alternative', answer.alternative],
  ['step', answer.action.step], ['check', answer.action.check], ['stop', answer.action.stop]
];
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}]/u;
const WORD = /[\p{L}\p{N}]/u;

// Ignore differences a reader would not call a misquotation: case, spacing and quote style.
export const plain = text => text.normalize('NFKC').replace(/[\u2018\u2019\u201B]/g, "'").replace(/[\u201C\u201D\u201E\u00AB\u00BB]/g, '"').replace(/[\u2010-\u2015]/g, '-').replace(/\s+/g, ' ').trim().toLowerCase();
const trimEdges = text => text.replace(/^[\s.,;:!?\u3001\u3002]+|[\s.,;:!?\u3001\u3002]+$/g, '');

// Some marks both open and close, so look at what comes before. A straight mark after a digit means inches.
function opensAfter(mark, before) {
  if (!Object.hasOwn(CLOSERS, mark)) return false;
  if (UNSPACED.test(before)) return true;
  if (mark === '"') return !WORD.test(before);
  return !'\u201D\u00BB'.includes(mark) || /[\s:\/\p{Ps}\p{Pi}\p{Pd}]/u.test(before);
}

export function quotations(text) {
  const found = [];
  for (let i = 0; i < text.length; i++) {
    if (!opensAfter(text[i], text[i - 1] ?? ' ')) continue;
    let end = i + 1;
    while (end < text.length && !CLOSERS[text[i]].includes(text[end])) end++;
    const quote = text.slice(i + 1, end);
    if (end === text.length || /\n\s*\n/.test(quote)) continue;
    if (quote.trim()) found.push({ quote, index: i + 1 });
    i = end;
  }
  return found;
}

// "art" must not count as quoted from "start".
function isWhole(text, start, end) {
  const joined = (a, b) => a && b && WORD.test(a) && WORD.test(b) && !UNSPACED.test(a) && !UNSPACED.test(b);
  return !joined(text[start - 1], text[start]) && !joined(text[end - 1], text[end]);
}

function indexOfWords(source, words, from) {
  for (let at = source.indexOf(words, from); at >= 0; at = source.indexOf(words, at + 1)) if (isWhole(source, at, at + words.length)) return at;
  return -1;
}

// Omissions marked with an ellipsis are allowed when the parts appear in order in one source.
export const quoteParts = quote => plain(quote).split(/\s*(?:\[\s*(?:\.{3})\s*\]|\.{3})\s*/).map(trimEdges).filter(Boolean);

function contains(source, quote) {
  const parts = quoteParts(quote);
  let from = 0;
  for (const part of parts) {
    const at = indexOfWords(source, part, from);
    if (at < 0) return false;
    from = at + part.length;
  }
  return parts.length > 0;
}

export const sourceContains = (text, quote) => contains(plain(text), quote);

// Where a quotation sits in the original text, for highlighting. Empty when it cannot be placed exactly.
export function locateQuote(text, quote) {
  const spans = [];
  let from = 0;
  for (const part of quoteParts(quote)) {
    const pattern = part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/'/g, "['\u2018\u2019\u201B]").replace(/"/g, '["\u201C\u201D\u201E\u00AB\u00BB]').replace(/-/g, '[-\u2010-\u2015]').replace(/ /g, '\\s+');
    const search = new RegExp(pattern, 'giu');
    search.lastIndex = from;
    let match;
    do match = search.exec(text); while (match && !isWhole(text, match.index, search.lastIndex));
    if (!match) return [];
    from = search.lastIndex;
    spans.push([match.index, from]);
  }
  return spans;
}

// One or two quoted words are as likely to be a label as a quotation.
const isShort = text => UNSPACED.test(text) ? text.length < 4 : text.split(' ').length < 3;
// Single words picked from a source in order can say anything, so an elided quotation needs longer pieces.
const isFragmented = parts => parts.length > 1 && parts.some(isShort);

function mentionedIds(answer, sources) {
  const text = PROSE(answer).map(([, prose]) => prose).join('\n');
  const known = new Set(sources.map(source => source.id));
  const prefixes = new Set([...known].map(id => /^(.*?)\d+$/.exec(id)?.[1]).filter(prefix => prefix !== undefined && /[A-Za-z]$|[A-Za-z][_-]$/.test(prefix)));
  // An ID may contain a hyphen. Otherwise a hyphen joins two IDs, as in a range.
  const tokensIn = prose => (prose.match(/[A-Za-z0-9_-]+/g) ?? []).flatMap(token => known.has(token) ? [token] : [token, ...token.split('-')]);
  // A source may itself mention "S24". Words that came from a source are not invented IDs.
  const supplied = new Set(sources.flatMap(source => tokensIn(source.text)));
  const tokens = new Set(tokensIn(text).filter(token => prefixes.has(/^(.*?)\d+$/.exec(token)?.[1])));
  return {
    uncited_ids: [...tokens].filter(id => known.has(id) && !answer.evidence.includes(id)),
    unknown_ids: [...tokens].filter(id => !known.has(id) && !supplied.has(id))
  };
}

function checkAnswer(answer, sources) {
  const quotes = PROSE(answer).flatMap(([field, prose]) => quotations(prose).map(({ quote }) => {
    const holders = sources.filter(source => contains(source.plain, quote)).map(source => source.id);
    const cited = holders.filter(id => answer.evidence.includes(id));
    const parts = quoteParts(quote);
    const status = !holders.length ? (isShort(parts.join(' ')) ? 'short' : 'missing') : isFragmented(parts) ? 'fragments' : cited.length ? 'found' : 'uncited';
    return { field, quote, status, source_ids: cited.length ? cited : holders };
  }));
  return { question_id: answer.id, quotes, ...mentionedIds(answer, sources) };
}

export function quoteCheck(run) {
  const chosen = selectedRun(run);
  const sources = chosen.corpus.sources.map(source => ({ id: source.id, text: source.text, plain: plain(source.text) }));
  const answers = chosen.report.answers.map(answer => checkAnswer(answer, sources));
  const count = status => answers.reduce((sum, answer) => sum + answer.quotes.filter(item => item.status === status).length, 0);
  return {
    version: 1, run_digest: runDigest(chosen),
    counts: { found: count('found'), uncited: count('uncited'), missing: count('missing'), fragments: count('fragments'), short: count('short'),
      unknown_ids: answers.reduce((sum, answer) => sum + answer.unknown_ids.length, 0) },
    answers
  };
}

export const quoteCheckPassed = check => check.counts.missing === 0 && check.counts.fragments === 0 && check.counts.unknown_ids === 0;

// A message to paste back to the assistant. It repeats only what the assistant already wrote.
export function correctionRequest(problem) {
  const lines = typeof problem === 'string' ? [`- ${problem}`] : problem.answers.flatMap(answer => [
    ...answer.quotes.filter(item => item.status === 'missing').map(item => `- Question ${answer.question_id}, ${item.field}: ${JSON.stringify(item.quote)} does not appear in any supplied source.`),
    ...answer.quotes.filter(item => item.status === 'uncited').map(item => `- Question ${answer.question_id}, ${item.field}: ${JSON.stringify(item.quote)} comes from ${item.source_ids.join(', ')}, which the answer does not list as evidence.`),
    ...answer.quotes.filter(item => item.status === 'fragments').map(item => `- Question ${answer.question_id}, ${item.field}: ${JSON.stringify(item.quote)} is cut into pieces too short to check. Quote at least three words in a row between omissions.`),
    ...answer.unknown_ids.map(id => `- Question ${answer.question_id}: ${id} is not a supplied source.`)
  ]);
  if (!lines.length) return '';
  return `Your report did not pass a local check:\n\n${lines.join('\n')}\n\nCorrect it using only the supplied sources. Copy quotations word for word or paraphrase without quotation marks. If the evidence no longer supports an answer, use "insufficient evidence". Return the complete JSON report again, without commentary.\n`;
}
