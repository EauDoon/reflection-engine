import { exact, readText, validateCorpus } from './core.mjs';

export function importText(path, metadata) {
  exact(metadata, ['id', 'episode', 'date', 'domain', 'kind'], 'Source metadata');
  return validateCorpus({ version: 1, sources: [{ ...metadata, text: readText(path) }] });
}
