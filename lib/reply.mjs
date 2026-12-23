import { object, parseJSON, requireThat } from './schema.mjs';
import { validateReport } from './report.mjs';
import { DEFAULT_CONFIG } from './config.mjs';

const REPORT_FIELDS = ['version', 'source_ids', 'answers'];
const looksLikeReport = value => object(value) && REPORT_FIELDS.every(key => Object.hasOwn(value, key));

// The balanced {...} that starts here. Braces inside JSON strings do not count.
function objectAt(text, start) {
  let depth = 0, inString = false;
  for (let i = start; i < text.length; i++) {
    const character = text[i];
    if (inString) {
      if (character === '\\') i++;
      else if (character === '"') inString = false;
    } else if (character === '"') inString = true;
    else if (character === '{') depth++;
    else if (character === '}' && !--depth) return text.slice(start, i + 1);
  }
  return '';
}

function reportsIn(text) {
  const found = [];
  let from = 0;
  for (const { index } of text.matchAll(/\{\s*"(?:version|source_ids|answers)"\s*:/g)) {
    if (index < from) continue;
    const span = objectAt(text, index);
    try { if (!looksLikeReport(JSON.parse(span))) continue; } catch { continue; }
    found.push(span);
    from = index + span.length;
  }
  return found;
}

// Assistants often wrap the requested JSON in a sentence or a code fence.
// Take the one object shaped like a report, and never guess between two.
export function extractReport(text) {
  requireThat(typeof text === 'string' && text.trim(), 'The reply is empty');
  const whole = text.replace(/^\uFEFF/, '').trim();
  try { JSON.parse(whole); return parseJSON(whole); }
  catch (error) { if (!(error instanceof SyntaxError)) throw error; }
  const found = reportsIn(whole);
  requireThat(found.length > 0, 'No complete JSON report found in the reply. It may be cut off, or written as prose instead of JSON');
  requireThat(found.length === 1, 'The reply contains more than one report. Keep only the one you want to check');
  return parseJSON(found[0]);
}

export function importReply(text, corpus, config = DEFAULT_CONFIG) {
  return validateReport(extractReport(text), corpus, config);
}
