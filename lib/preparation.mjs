import { canonical, exact, validateCorpus, requireThat } from './schema.mjs';

export function mergeCorpora(corpora) {
  requireThat(Array.isArray(corpora) && corpora.length >= 2 && corpora.length <= 20, 'Merge requires 2 to 20 explicitly named corpora');
  const sources = new Map();
  for (const corpus of corpora) {
    validateCorpus(corpus);
    for (const source of corpus.sources) {
      requireThat(!sources.has(source.id) || canonical(sources.get(source.id)) === canonical(source), 'Source ID conflict; resolve the competing versions before merging');
      sources.set(source.id, structuredClone(source));
      requireThat(sources.size <= 200, 'Merged corpus exceeds 200 sources');
    }
  }
  return validateCorpus({ version: 1, sources: [...sources.values()] });
}

// Highest number used in an "S12" or "E12" style ID, so a new one never repeats.
export const nextNumber = sources => 1 + Math.max(0, ...sources.flatMap(source => [source.id, source.episode]).map(id => Number(/^[SE](\d{1,9})$/.exec(id)?.[1] ?? 0)));

// Files made in separate sittings each start at S1. Where the same ID names different episodes,
// the incoming ones get new IDs. Identical sources stay one source.
export function combineCorpora(existing, incoming) {
  validateCorpus(existing); validateCorpus(incoming);
  const known = new Map(existing.sources.map(source => [source.id, source]));
  const same = source => known.has(source.id) && canonical(known.get(source.id)) === canonical(source);
  const added = incoming.sources.filter(source => !same(source));
  if (!added.some(source => known.has(source.id))) return mergeCorpora([existing, incoming]);
  const usedEpisodes = new Set(existing.sources.map(source => source.episode));
  const sharedEpisodes = new Set(incoming.sources.filter(same).map(source => source.episode));
  let next = nextNumber([...existing.sources, ...incoming.sources]);
  const episodes = new Map();
  const renumbered = added.map(source => {
    const { episode } = source;
    if (!episodes.has(episode)) episodes.set(episode, usedEpisodes.has(episode) && !sharedEpisodes.has(episode) ? `E${next++}` : episode);
    return { ...source, id: known.has(source.id) ? `S${next++}` : source.id, episode: episodes.get(episode) };
  });
  return mergeCorpora([existing, { version: 1, sources: renumbered }]);
}

export function selectSources(corpus, selection) {
  validateCorpus(corpus);
  exact(selection, ['version', 'source_ids'], 'Source selection');
  const sources = new Map(corpus.sources.map(source => [source.id, source]));
  requireThat(selection.version === 1 && Array.isArray(selection.source_ids) && selection.source_ids.length <= 200 && new Set(selection.source_ids).size === selection.source_ids.length && selection.source_ids.every(id => sources.has(id)), 'Selection requires unique, existing source IDs');
  return { version: 1, sources: selection.source_ids.map(id => structuredClone(sources.get(id))) };
}
