// Shared rules with no file access, so the CLI, the Studio page and the skill checker agree.
import { hiddenFormatting } from './hidden.mjs';
export { containsHiddenFormatting } from './hidden.mjs';
export const MAX_BYTES = 1024 * 1024;
export function requireThat(ok, message) { if (!ok) throw new Error(message); }
export function object(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
export function exact(value, keys, label) {
  requireThat(object(value), `${label} must be an object`);
  requireThat(Object.keys(value).every(k => keys.includes(k)) && keys.every(k => Object.hasOwn(value, k)), `${label} has missing or unknown fields`);
}
export function parseJSON(source) {
  let value;
  try { value = JSON.parse(source); }
  catch { throw new Error('Input is not valid JSON'); }
  // JSON.parse checks grammar but silently chooses the last duplicate key.
  // Scan validated tokens without recursion, comparing decoded key names.
  const stack = [];
  for (const match of source.matchAll(/"(?:\\[\s\S]|[^"\\])*"|[{}\[\],:]/g)) {
    const token = match[0];
    if (token === '{' || token === '[') {
      requireThat(stack.length < 128, 'JSON nesting exceeds 128 containers');
      stack.push(token === '{' ? { keys:new Set(), expectingKey:true } : null);
    } else if (token === '}' || token === ']') {
      stack.pop();
    } else {
      const frame = stack.at(-1);
      if (!frame) continue;
      if (token === ':') frame.expectingKey = false;
      else if (token === ',') frame.expectingKey = true;
      else if (frame.expectingKey) {
        const key = JSON.parse(token);
        requireThat(!frame.keys.has(key), 'JSON object contains a duplicate key');
        frame.keys.add(key);
      }
    }
  }
  return value;
}
export function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
}
export function validateCorpus(corpus) {
  exact(corpus, ['version','sources'], 'Corpus');
  requireThat(corpus.version === 1 && Array.isArray(corpus.sources) && corpus.sources.length <= 200, 'Corpus requires version 1 and at most 200 sources');
  const ids = new Set();
  for (const [index, source] of corpus.sources.entries()) {
    exact(source, ['id','episode','date','domain','kind','text'], 'Source');
    for (const key of ['id','episode']) requireThat(typeof source[key] === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(source[key]), `Invalid source ${key}`);
    requireThat(!ids.has(source.id), 'Duplicate source ID'); ids.add(source.id);
    requireThat(source.date === null || validDate(source.date), 'Source date must be a real YYYY-MM-DD date or null');
    requireThat(typeof source.domain === 'string' && /^[a-z][a-z0-9 -]{0,39}$/.test(source.domain), 'Invalid source domain');
    requireThat(['self-report','quotation','observation'].includes(source.kind), 'Invalid source kind');
    requireThat(typeof source.text === 'string' && source.text.trim().length > 0 && source.text.length <= 20000, 'Source text must contain 1 to 20000 characters');
    const hidden = hiddenFormatting(source.text)[0];
    // Name the position and code point, never the text, so the writer can find it.
    requireThat(!hidden, hidden && `Source text contains control codes or hidden formatting: ${hidden.code} at character ${hidden.index + 1} of source ${index + 1}`);
  }
  return corpus;
}

export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value !== null && typeof value === 'object') return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  return JSON.stringify(value);
}
