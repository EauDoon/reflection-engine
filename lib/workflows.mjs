import { readJSON, readText, writeJSONNew, writeNew, requireThat } from './core.mjs';
import { importText } from './import-text.mjs';
import { canonical } from './schema.mjs';
import { mergeCorpora, combineCorpora, selectSources } from './preparation.mjs';
import { inspectCorpus, previewSelection, evidenceMap } from './inspection.mjs';
import { configure, DEFAULT_CONFIG } from './config.mjs';
import { draftReport } from './report.mjs';
import { snapshotRun } from './run.mjs';
import { reviewPlan, validateReview, reviewSummary, reviewGaps, exportAccepted } from './review.mjs';
import { reviewDiff, combineReviews } from './review-edits.mjs';
import { planExperiment, experimentSummary, validateExperiment, appendObservation, appendObservations, finishExperiment } from './experiment.mjs';
import { questions } from './packet.mjs';
import { compareDetails } from './compare.mjs';
import { previewRedaction } from './redact.mjs';
import { importReply } from './reply.mjs';
import { quoteCheck, quoteCheckPassed } from './quotes.mjs';

function translateSelection(existing, incoming, selection) {
  const combined = combineCorpora(existing, incoming);
  const picked = selectSources(incoming, selection);
  const known = new Map(existing.sources.map(row => [row.id, canonical(row)]));
  // Studio keeps shared rows in place and appends the other incoming rows in order.
  let next = existing.sources.length;
  const ids = new Map();
  for (const row of incoming.sources) {
    const target = known.get(row.id) === canonical(row) ? row.id : combined.sources[next++].id;
    ids.set(row.id, target);
  }
  return { version: 1, source_ids: picked.sources.map(row => ids.get(row.id)) };
}

export function runWorkflow(args) {
  const [command, ...paths] = args;
  if (command === 'import-reply') {
    requireThat([3, 4].includes(paths.length), 'Usage: import-reply <reply.txt> <corpus.json> <new-report.json> [config.json]');
    writeJSONNew(paths[2], importReply(readText(paths[0]), readJSON(paths[1]), paths[3] ? readJSON(paths[3]) : DEFAULT_CONFIG));
    console.log('Report extracted and validated. Pack the run, then check its quotations.');
  } else if (command === 'check-quotes') {
    requireThat(paths.length === 2, 'Usage: check-quotes <run.json> <new-quote-check.json>');
    const check = quoteCheck(readJSON(paths[0]));
    writeJSONNew(paths[1], check);
    console.log(JSON.stringify(check.counts));
    if (!quoteCheckPassed(check)) process.exitCode = 1;
  } else if (command === 'append-observations' || command === 'finish-experiment') {
    const batch = command === 'append-observations';
    const input = batch ? 'entries' : 'outcome';
    requireThat(paths.length === 5, `Usage: ${command} <run.json> <review.json> <experiment.json> <${input}.json> <new-experiment.json>`);
    const apply = batch ? appendObservations : finishExperiment;
    const result = apply(readJSON(paths[0]), readJSON(paths[1]), readJSON(paths[2]), readJSON(paths[3]));
    writeJSONNew(paths[4], result);
    console.log(batch ? 'Observation entries recorded together in a new file.' : 'Self-reported outcome recorded in a new file.');
  } else if (command === 'append-observation') {
    requireThat(paths.length === 5, 'Usage: append-observation <run.json> <review.json> <experiment.json> <entry.json> <new-experiment.json>');
    writeJSONNew(paths[4], appendObservation(readJSON(paths[0]), readJSON(paths[1]), readJSON(paths[2]), readJSON(paths[3])));
    console.log('Observation appended to a new validated record. Dates and outcomes are self-reported; no action was executed.');
  } else if (command === 'validate-experiment') {
    requireThat(paths.length === 3, 'Usage: validate-experiment <run.json> <review.json> <experiment.json>');
    validateExperiment(readJSON(paths[0]), readJSON(paths[1]), readJSON(paths[2]));
    console.log('Experiment structure and run binding are valid. All observations and outcomes remain self-reported.');
  } else if (command === 'preview-redaction') {
    requireThat(paths.length === 3, 'Usage: preview-redaction <corpus.json> <rules.json> <new-preview.json>');
    writeJSONNew(paths[2], previewRedaction(readJSON(paths[0]), readJSON(paths[1])));
    console.log('Literal redaction preview created. Zero matches and metadata require manual review.');
  } else if (command === 'compare-details') {
    requireThat(paths.length === 3, 'Usage: compare-details <before-run.json> <after-run.json> <new-diff.json>');
    writeJSONNew(paths[2], compareDetails(readJSON(paths[0]), readJSON(paths[1])));
    console.log('Field-level comparison created. Changes do not measure truth or personal progress.');
  } else if (command === 'export-accepted') {
    requireThat(paths.length === 3, 'Usage: export-accepted <run.json> <review.json> <new-excerpt.md>');
    writeNew(paths[2], exportAccepted(readJSON(paths[0]), readJSON(paths[1])));
    console.log('Accepted excerpts created. Review all prose and metadata before deciding whether to share.');
  } else if (command === 'review-diff') {
    requireThat(paths.length === 4, 'Usage: review-diff <run.json> <before.json> <after.json> <new-diff.json>');
    writeJSONNew(paths[3], reviewDiff(readJSON(paths[0]), readJSON(paths[1]), readJSON(paths[2])));
    console.log('Review changes recorded. The file includes source IDs but omits note text.');
  } else if (command === 'combine-reviews') {
    requireThat(paths.length === 5, 'Usage: combine-reviews <run.json> <base.json> <left.json> <right.json> <new-review.json>');
    writeJSONNew(paths[4], combineReviews(readJSON(paths[0]), readJSON(paths[1]), readJSON(paths[2]), readJSON(paths[3])));
    console.log('Review copies combined. Review each decision before using it.');
  } else if (command === 'review-gaps') {
    requireThat(paths.length === 3, 'Usage: review-gaps <run.json> <review.json> <new-gaps.json>');
    writeJSONNew(paths[2], reviewGaps(readJSON(paths[0]), readJSON(paths[1])));
    console.log('Review gaps created. Checks remain self-attested and no decision was changed.');
  } else if (command === 'evidence-map') {
    requireThat(paths.length === 2, 'Usage: evidence-map <run.json> <new-map.json>');
    writeJSONNew(paths[1], evidenceMap(readJSON(paths[0])));
    console.log('Evidence map created. Citation counts do not establish independent or truthful evidence.');
  } else if (command === 'questions') {
    requireThat(paths.length === 1, 'Usage: questions <new-questions.json>');
    writeJSONNew(paths[0], { version: 1, quick_ids: configure({ version: 1, sources: [] }).ids, questions: questions() });
    console.log('Question catalog created. Choose custom IDs explicitly; broader coverage does not imply better evidence.');
  } else if (command === 'selection-plan') {
    requireThat([2, 3].includes(paths.length), 'Usage: selection-plan <corpus.json> <new-selection.json> [config.json]');
    const selected = configure(readJSON(paths[0]), paths[2] ? readJSON(paths[2]) : DEFAULT_CONFIG);
    writeJSONNew(paths[1], { version: 1, source_ids: selected.corpus.sources.map(source => source.id) });
    console.log('Editable selection created from supplied corpus and filters. Remove any unwanted IDs before selecting.');
  } else if (command === 'import-text') {
    requireThat(paths.length === 3, 'Usage: import-text <chosen.txt> <metadata.json> <new-corpus.json>');
    writeJSONNew(paths[2], importText(paths[0], readJSON(paths[1])));
    console.log('Chosen text imported. Review the corpus before preparing a packet.');
  } else if (command === 'combine') {
    requireThat(paths.length === 3, 'Usage: combine <existing.json> <incoming.json> <new-corpus.json>');
    writeJSONNew(paths[2], combineCorpora(readJSON(paths[0]), readJSON(paths[1])));
    console.log('Sittings combined. Translate incoming selections before using them with the new corpus.');
  } else if (command === 'translate-selection') {
    requireThat(paths.length === 4, 'Usage: translate-selection <existing.json> <incoming.json> <incoming-selection.json> <new-selection.json>');
    writeJSONNew(paths[3], translateSelection(readJSON(paths[0]), readJSON(paths[1]), readJSON(paths[2])));
    console.log('Selection translated. Use it only with the same two files combined in the same order.');
  } else if (command === 'merge') {
    requireThat(paths.length >= 3 && paths.length <= 21, 'Usage: merge <new-corpus.json> <corpus-a.json> <corpus-b.json> [more corpora, at most 20]');
    writeJSONNew(paths[0], mergeCorpora(paths.slice(1).map(readJSON)));
    console.log('Named corpora merged. Identical source IDs are included once.');
  } else if (command === 'select') {
    requireThat(paths.length === 3, 'Usage: select <corpus.json> <selection.json> <new-corpus.json>');
    writeJSONNew(paths[2], selectSources(readJSON(paths[0]), readJSON(paths[1])));
    console.log('Explicit source selection created. Unselected source text is omitted.');
  } else if (command === 'inspect') {
    requireThat(paths.length === 2, 'Usage: inspect <corpus.json> <new-inspection.json>');
    writeJSONNew(paths[1], inspectCorpus(readJSON(paths[0])));
    console.log('Coverage inspection created. Counts and warnings do not establish evidence quality.');
  } else if (command === 'preview') {
    requireThat([2, 3].includes(paths.length), 'Usage: preview <corpus.json> <new-preview.json> [config.json]');
    writeJSONNew(paths[1], previewSelection(readJSON(paths[0]), paths[2] ? readJSON(paths[2]) : DEFAULT_CONFIG));
    console.log('Selection preview created. Review the full packet separately before sharing.');
  } else if (command === 'draft-report') {
    requireThat([2, 3].includes(paths.length), 'Usage: draft-report <corpus.json> <new-report.json> [config.json]');
    writeJSONNew(paths[1], draftReport(readJSON(paths[0]), paths[2] ? readJSON(paths[2]) : DEFAULT_CONFIG));
    console.log('Insufficient-evidence draft created. No interpretation or action recommendation was generated.');
  } else if (command === 'pack-run') {
    requireThat([3, 4].includes(paths.length), 'Usage: pack-run <corpus.json> <report.json> <new-run.json> [config.json]');
    writeJSONNew(paths[2], snapshotRun(readJSON(paths[0]), readJSON(paths[1]), paths[3] ? readJSON(paths[3]) : DEFAULT_CONFIG));
    console.log('Validated run snapshot created with selected sources only. Keep it private.');
  } else if (command === 'review-plan') {
    requireThat(paths.length === 2, 'Usage: review-plan <run.json> <new-review.json>');
    writeJSONNew(paths[1], reviewPlan(readJSON(paths[0])));
    console.log('Pending human review created. Read the sources, counterevidence and alternatives before editing decisions.');
  } else if (command === 'validate-review') {
    requireThat(paths.length === 2, 'Usage: validate-review <run.json> <review.json>');
    validateReview(readJSON(paths[0]), readJSON(paths[1]));
    console.log('Review structure and run binding are valid. Pending decisions may remain; checks are self-attested.');
  } else if (command === 'review-summary') {
    requireThat(paths.length === 3, 'Usage: review-summary <run.json> <review.json> <new-summary.md>');
    writeNew(paths[2], reviewSummary(readJSON(paths[0]), readJSON(paths[1])));
    console.log('Human review summary created. Accepted proposals remain optional and unverified.');
  } else if (command === 'plan-experiment') {
    requireThat(paths.length === 4 && /^(?:[1-9]|1[0-9]|2[0-2])$/.test(paths[2]), 'Usage: plan-experiment <run.json> <review.json> <question-id> <new-experiment.json>');
    writeJSONNew(paths[3], planExperiment(readJSON(paths[0]), readJSON(paths[1]), Number(paths[2])));
    console.log('One optional experiment plan created. No action was started or scheduled.');
  } else if (command === 'review-experiment') {
    requireThat(paths.length === 4, 'Usage: review-experiment <run.json> <review.json> <experiment.json> <new-summary.md>');
    writeNew(paths[3], experimentSummary(readJSON(paths[0]), readJSON(paths[1]), readJSON(paths[2])));
    console.log('Self-reported experiment review created. It does not establish causation or personal progress.');
  } else return false;
  return true;
}
