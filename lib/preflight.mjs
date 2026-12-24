import { configure, DEFAULT_CONFIG } from './config.mjs';
import { buildPacket } from './packet.mjs';

// Output aggregate counts only. Source labels, question IDs and prose stay private.
export function packetStats(input, config = DEFAULT_CONFIG) {
  const selected = configure(input, config);
  const sources = selected.corpus.sources;
  const packet = buildPacket(selected.corpus, selected.ids, config.format);
  return {
    packet_bytes: Buffer.byteLength(packet, 'utf8'),
    selected_sources: sources.length,
    omitted_sources: input.sources.length - sources.length,
    episodes: new Set(sources.map(source => source.episode)).size,
    undated_sources: sources.filter(source => source.date === null).length,
    questions: selected.ids.length,
  };
}

function budgetInput(input, config) {
  const { corpus, ids } = configure(input, config);
  const episodes = [...new Set(corpus.sources.map(source => source.episode))];
  const bytes = sources => Buffer.byteLength(buildPacket({version:1, sources}, ids, config.format), 'utf8');
  return { sources: corpus.sources, episodes, bytes };
}

// Show only ordinal positions and counts. No source text or identifiers go to stdout.
export function budgetOptions(input, limit, config = DEFAULT_CONFIG) {
  const { sources, episodes, bytes } = budgetInput(input, config);
  const packet_bytes = bytes(sources);
  const options = episodes.length < 2 ? [] : episodes.map((episode, index) => {
    const kept = sources.filter(source => source.episode !== episode);
    const size = bytes(kept);
    return { episode_number:index + 1, omitted_sources:sources.length - kept.length,
      packet_bytes:size, bytes_saved:packet_bytes - size, within_budget:size <= limit };
  });
  return { packet_bytes, limit_bytes:limit, within_budget:packet_bytes <= limit, options };
}

// Keep episodes in first-appearance order and original source order inside each batch.
export function budgetBatches(input, limit, config = DEFAULT_CONFIG) {
  const { sources, episodes, bytes } = budgetInput(input, config);
  const batches = [];
  let group = new Set();
  for (const episode of episodes) {
    const next = new Set([...group, episode]);
    const together = sources.filter(source => next.has(source.episode));
    const size = bytes(together);
    if (group.size && size > limit) {
      group = new Set([episode]);
      const alone = sources.filter(source => source.episode === episode);
      batches.push({ sources:alone, packet_bytes:bytes(alone) });
    } else {
      if (group.size) batches.pop();
      group = next;
      batches.push({ sources:together, packet_bytes:size });
    }
  }
  return batches;
}
