import { exact } from './schema.mjs';
import { configure } from './config.mjs';
import { validateReport } from './report.mjs';
import { isDeepStrictEqual } from 'node:util';
import { selectedRun, runDigest } from './run.mjs';

function sharedOrderChanged(leftItems, rightItems) {
  const rightIds = new Set(rightItems.map(item => item.id));
  const leftIds = new Set(leftItems.map(item => item.id));
  const leftShared = leftItems.map(item => item.id).filter(id => rightIds.has(id));
  const rightShared = rightItems.map(item => item.id).filter(id => leftIds.has(id));
  return !isDeepStrictEqual(leftShared, rightShared);
}

function coverageOrderChanged(leftIds, rightIds) {
  return leftIds.length === rightIds.length && leftIds.every(id => rightIds.includes(id)) && !isDeepStrictEqual(leftIds, rightIds);
}

export function compareDetails(before, after) {
  const left = selectedRun(before), right = selectedRun(after);
  const changes = (previous, current) => {
    const a = new Map(previous.map(item => [item.id, item])), b = new Map(current.map(item => [item.id, item]));
    return {
      added: [...b.keys()].filter(id => !a.has(id)), removed: [...a.keys()].filter(id => !b.has(id)),
      changed: current.filter(item => a.has(item.id)).map(item => ({ id: item.id,
        fields: Object.keys(item).filter(key => !isDeepStrictEqual(a.get(item.id)[key], item[key])) })).filter(item => item.fields.length),
      order_changed: !isDeepStrictEqual([...a.keys()].filter(id => b.has(id)), [...b.keys()].filter(id => a.has(id)))
    };
  };
  return { version: 1, before_digest: runDigest(left), after_digest: runDigest(right),
    sources: changes(left.corpus.sources, right.corpus.sources), answers: changes(left.report.answers, right.report.answers),
    config_fields: Object.keys(left.config).filter(key => !isDeepStrictEqual(left.config[key], right.config[key])),
    coverage_order_changed: coverageOrderChanged(left.report.source_ids, right.report.source_ids) };
}

export function compareRuns(before, after) {
  for(const run of [before,after]) { exact(run,['corpus','config','report'],'Run'); validateReport(run.report,run.corpus,run.config); }
  const left=configure(before.corpus,before.config),right=configure(after.corpus,after.config);
  const leftSources=new Map(left.corpus.sources.map(s=>[s.id,s]));
  const rightSources=new Map(right.corpus.sources.map(s=>[s.id,s]));
  const added=[...rightSources.keys()].filter(id=>!leftSources.has(id));
  const removed=[...leftSources.keys()].filter(id=>!rightSources.has(id));
  const edited=[...rightSources.keys()].filter(id=>leftSources.has(id)&&!isDeepStrictEqual(leftSources.get(id),rightSources.get(id)));
  const l=new Map(before.report.answers.map(a=>[a.id,a])),r=new Map(after.report.answers.map(a=>[a.id,a]));
  const orderNotes = [];
  if (sharedOrderChanged(left.corpus.sources, right.corpus.sources)) orderNotes.push('Shared source order changed.');
  if (sharedOrderChanged(before.report.answers, after.report.answers)) orderNotes.push('Shared answer order changed.');
  if (coverageOrderChanged(before.report.source_ids, after.report.source_ids)) orderNotes.push('Report coverage order changed.');
  const orderText = orderNotes.length ? orderNotes.join(' ') + '\n\n' : '';
  const rows=[...new Set([...left.ids,...right.ids])].sort((a,b)=>a-b).map(id=> {
    const a=l.get(id),b=r.get(id);
    if(!b) return `| ${id} | removed | ${a.confidence} to n/a | ${a.status} |`;
    if(!a) return `| ${id} | added | n/a to ${b.confidence} | ${b.status} |`;
    return `| ${id} | ${a.status} to ${b.status} | ${a.confidence} to ${b.confidence} | ${isDeepStrictEqual(a,b)?'unchanged':'changed'} |`;
  });
  return `# Reflection run comparison\n\nThis is a textual and coverage comparison, not a measurement of personal growth or model accuracy. Confidence scores are uncalibrated editorial judgments. Changes in source selection, prompt, or model can explain different conclusions. Model and prompt versions are not verified by this comparison.\n\nSources added: ${added.length}. Removed: ${removed.length}. Edited under the same ID: ${edited.length}.\n\n${orderText}| Question | Status | Confidence | Answer text or fields |\n| --- | --- | --- | --- |\n${rows.join('\n')}\n\nReview changes against the original episodes. Record what happened during the optional experiment, competing explanations, and whether to continue, adjust, or stop. Do not treat a more confident answer as evidence that its claim is true.\n`;
}
