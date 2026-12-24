import { hiddenFormatting, removeHiddenFormatting } from './hidden.mjs';
import { isFragmented, plain, quoteParts, sourceContains } from './quotes.mjs';

// The skill checks a short list of claims instead of a full JSON report, so an assistant writes its answer once.
// S1 | E1 | opening words     a source that starts at that line of a notes file
// S1 | E1                     a source whose text follows on the next lines
// skip | opening words        an entry of the notes file that is left out
// Q4 | status | 6 | S1 S2     an answer, then "= conclusion" and one quotation per line as "S1: exact words"
const STATUSES = ['observed pattern', 'inference', 'tentative hypothesis', 'insufficient evidence'];
const HEADER = /^(S\d+|Q\d+|skip)\s*\|\s*(.*)$/;
const QUOTE = /^[-*>\s]*(S\d+)\s*:\s*(.+)$/;
const unwrap = text => /^(["\u201C\u201E\u00AB]).*["\u201C\u201D\u00BB]$/u.test(text) ? text.slice(1, -1) : text;

function parseClaims(text, problems) {
  const sources = [], answers = [], skipped = [];
  let current = null;
  for (const line of text.split(/\r?\n/)) {
    const header = HEADER.exec(line.trim());
    if (!header) {
      if (current?.lines) current.lines.push(line);
      else if (line.trim()) {
        const quote = QUOTE.exec(line.trim());
        if (current?.quotes && /^=\s*\S/.test(line.trim())) current.conclusion = line.trim().slice(1).trim();
        else if (current?.quotes && quote) current.quotes.push({ source: quote[1], text: unwrap(quote[2].trim()) });
        else problems.push(`Cannot read this line: ${line.trim()}`);
      }
      continue;
    }
    const [, id, rest] = header, fields = rest.split('|').map(field => field.trim());
    current = null;
    if (id === 'skip') {
      skipped.push({ id, start: rest.trim() });
      current = { lines: [] }; // Pasted text of a skipped entry is not needed.
    }
    else if (id[0] === 'S') {
      if (sources.some(source => source.id === id)) problems.push(`${id} is listed twice.`);
      if (!/^E\d+$/.test(fields[0])) problems.push(`${id} needs an episode such as E1.`);
      const start = rest.split('|').slice(1).join('|').trim();
      current = { id, episode: fields[0], start, lines: start ? null : [] };
      sources.push(current);
    } else {
      if (answers.some(answer => answer.id === id)) problems.push(`${id} is listed twice.`);
      current = { id, status: fields[0].toLowerCase(), confidence: Number(fields[1]), evidence: (fields[2] ?? '').match(/[A-Za-z0-9_-]+/g) ?? [], conclusion: '', quotes: [] };
      answers.push(current);
    }
  }
  return { sources, answers, skipped };
}

// Headings, bullets and brackets around an opening line are layout, not words.
const opening = text => plain(removeHiddenFormatting(text)).replace(/^[\s#>*_[\]-]+/, '');

// Cut the notes at each entry's opening words. Every other line belongs to the entry above it.
function readNotes(entries, notes, problems) {
  const lines = notes.split(/\r?\n/), starts = lines.map(opening);
  const found = [];
  for (const entry of entries) {
    const words = opening(entry.start);
    const at = starts.flatMap((line, index) => words && line.startsWith(words) ? [index] : []);
    if (at.length === 1) found.push({ entry, at: at[0] });
    else problems.push(`${entry.id}: ${at.length ? `${at.length} lines start` : 'no line starts'} with ${JSON.stringify(entry.start)}. Copy more of the entry's first line.`);
  }
  found.sort((a, b) => a.at - b.at);
  found.forEach(({ entry, at }, index) => {
    if (found[index + 1]?.at === at) problems.push(`${entry.id} and ${found[index + 1].entry.id} start at the same line.`);
    entry.text = lines.slice(at, found[index + 1]?.at).join('\n');
  });
}

function checkQuote(answer, { source, text }, sources) {
  const label = `${answer.id}: ${JSON.stringify(text)}`;
  if (!sources.has(source)) return `${label} cites ${source}, which is not a listed source.`;
  if (!answer.evidence.includes(source)) return `${label} cites ${source}, which ${answer.id} does not list.`;
  if (sources.get(source).text === undefined) return null; // Its opening words are already reported.
  if (isFragmented(quoteParts(text))) return `${label} is cut into pieces too short to check. Quote at least three words in a row between omissions.`;
  if (sourceContains(sources.get(source).text, text)) return null;
  const holders = [...sources.values()].filter(other => sourceContains(other.text ?? '', text)).map(other => other.id);
  return holders.length ? `${label} is in ${holders.join(', ')}, not ${source}.` : `${label} is not in the supplied text.`;
}

export function checkClaims(claims, notes = '') {
  const problems = [], notices = [];
  const { sources, answers, skipped } = parseClaims(claims, problems);
  if (!sources.length) problems.push('List at least one source.');
  if (!answers.length) problems.push('List at least one answer.');
  for (const source of sources) if (source.lines) source.text = source.lines.join('\n').trim();
  // Without a notes file there is nothing to cut, so a skipped entry needs no place in it.
  readNotes([...sources, ...(notes ? skipped : [])].filter(entry => entry.start), notes, problems);
  for (const source of sources) {
    if (source.text === undefined) continue;
    const hidden = hiddenFormatting(source.text)[0];
    if (hidden) notices.push(`${source.id} contains hidden characters (${hidden.code}). Tell the person.`);
    source.text = removeHiddenFormatting(source.text);
  }
  const byId = new Map(sources.map(source => [source.id, source]));
  for (const answer of answers) {
    const need = (ok, message) => { if (!ok) problems.push(`${answer.id}: ${message}`); };
    const insufficient = answer.status === 'insufficient evidence';
    need(STATUSES.includes(answer.status), `status must be one of ${STATUSES.join(', ')}.`);
    need(Number.isInteger(answer.confidence) && answer.confidence >= 1 && answer.confidence <= 10, 'confidence must be a whole number from 1 to 10.');
    need(!insufficient || !(answer.confidence > 3), 'insufficient evidence allows confidence of at most 3.');
    need(!insufficient || !answer.conclusion, 'insufficient evidence has no conclusion.');
    need(insufficient || answer.conclusion, 'add the conclusion on a line that starts with =.');
    need(insufficient || answer.evidence.length, 'name at least one source.');
    for (const id of answer.evidence) need(byId.has(id), `${id} is not a listed source.`);
    const episodes = new Set(answer.evidence.map(id => byId.get(id)?.episode));
    need(!(answer.confidence >= 7) || episodes.size >= 2, 'confidence of 7 or more needs two separate episodes.');
    for (const quote of answer.quotes) {
      const problem = checkQuote(answer, quote, byId);
      if (problem) problems.push(problem);
    }
  }
  const count = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;
  const quotes = answers.reduce((sum, answer) => sum + answer.quotes.length, 0);
  const summary = `${count(answers.length, 'answer')}, ${count(quotes, 'quotation')}, ${count(sources.length, 'source')}, ${count(new Set(sources.map(source => source.episode)).size, 'episode')}`;
  return { problems, notices, summary };
}
