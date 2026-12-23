import { containsHiddenFormatting, exact, object, requireThat } from './schema.mjs';
import { configure, DEFAULT_CONFIG } from './config.mjs';
export function draftReport(corpus, config = DEFAULT_CONFIG) {
  const selected = configure(corpus, config);
  const report = {
    version: 1, source_ids: selected.corpus.sources.map(source => source.id),
    answers: selected.ids.map(id => ({
      id, status: 'insufficient evidence', confidence: 1, conclusion: '', evidence: [],
      counterevidence: 'No conclusion has been made. Review counterexamples before making one.',
      alternative: 'This is an unreviewed draft, not an interpretation of the supplied sources.',
      action: { step: 'Do not start an experiment from this empty draft.', check: 'Review chosen evidence and the answer contract first.', stop: 'Leave the question unanswered if the evidence is insufficient.' }
    }))
  };
  return validateReport(report, corpus, config);
}
function validateAnswer(answer, ids, sources) {
  exact(answer, ['id','status','confidence','conclusion','evidence','counterevidence','alternative','action'], 'Answer');
  requireThat(ids.includes(answer.id), 'Unselected question ID');
  // Every later message names the question, so a rejected reply can be corrected.
  const need = (ok, message) => requireThat(ok, `Question ${answer.id}: ${message}`);
  need(['observed pattern','inference','tentative hypothesis','insufficient evidence'].includes(answer.status), 'Invalid answer status');
  need(Number.isInteger(answer.confidence) && answer.confidence >= 1 && answer.confidence <= 10, 'Confidence must be a whole number from 1 to 10');
  for (const key of ['conclusion','counterevidence','alternative']) {
    need(typeof answer[key] === 'string' && answer[key].length <= 10000 && (key === 'conclusion' || answer[key].trim()), `Invalid answer ${key}`);
    need(!containsHiddenFormatting(answer[key]), `Answer ${key} contains control codes or hidden formatting`);
  }
  need(Array.isArray(answer.evidence) && new Set(answer.evidence).size === answer.evidence.length && answer.evidence.every(id => sources.has(id)), 'Unknown or duplicate evidence source');
  if (answer.status === 'insufficient evidence') need(answer.confidence <= 3 && answer.conclusion === '', 'Insufficient evidence must leave conclusion empty and confidence at most 3');
  else need(answer.evidence.length > 0 && answer.conclusion.trim(), 'Supported answer requires evidence and a conclusion');
  if (answer.confidence >= 7) need(new Set(answer.evidence.map(id => sources.get(id).episode)).size >= 2, 'High confidence requires independent episodes');
  need(object(answer.action), 'Action must be an object');
  exact(answer.action, ['step','check','stop'], `Question ${answer.id}: Action`);
  for (const value of Object.values(answer.action)) need(typeof value === 'string' && value.trim() && value.length <= 2000 && !containsHiddenFormatting(value), 'Action requires bounded step, check and stop text without control codes or hidden formatting');
}
export function validateReport(report, corpus, config = DEFAULT_CONFIG) {
  const selected = configure(corpus, config);
  exact(report,['version','source_ids','answers'],'Report');
  requireThat(report.version === 1 && Array.isArray(report.source_ids) && Array.isArray(report.answers), 'Invalid report structure');
  const sourceMap = new Map(selected.corpus.sources.map(s=>[s.id,s]));
  requireThat(new Set(report.source_ids).size === report.source_ids.length && report.source_ids.length === sourceMap.size && report.source_ids.every(id=>sourceMap.has(id)), 'Report coverage must match selected sources');
  requireThat(report.answers.length === selected.ids.length && new Set(report.answers.map(a=>a?.id)).size === selected.ids.length, 'Missing or duplicate answers');
  for (const answer of report.answers) validateAnswer(answer, selected.ids, sourceMap);
  return report;
}
