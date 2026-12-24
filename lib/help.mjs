// The one command list, in the order a run normally uses them.
export const GROUPS = [
  ['Prepare episodes', {
    'import-text': 'turn one text file into a corpus',
    'merge': 'combine corpora with matching or distinct IDs',
    'combine': 'join two sittings and renumber conflicting incoming IDs',
    'translate-selection': 'carry incoming picks into a combined corpus',
    'inspect': 'count episodes, dates, domains and repeats',
    'validate-corpus': 'check a corpus',
    'selection-plan': 'list source IDs to edit into a selection',
    'select': 'keep only the sources you list',
    'preview-redaction': 'count what a redaction would replace',
    'redact': 'replace literal terms'
  }],
  ['Build a packet', {
    'questions': 'export the 22 questions',
    'preview': 'show what a configuration selects',
    'packet-stats': 'measure the finished packet',
    'check-budget': 'compare the packet with a byte limit',
    'budget-options': 'measure each whole-episode omission',
    'split-budget': 'save one selection from a series of byte-limited batches',
    'build': 'write the packet',
    'receipt': 'record the exact packet bytes',
    'verify-receipt': 'confirm the packet did not change'
  }],
  ['Check a reply', {
    'import-reply': 'extract the JSON report from an assistant reply',
    'draft-report': 'write an empty report to fill in',
    'validate-report': 'check a report against its sources',
    'pack-run': 'save sources, settings and report together',
    'check-quotes': 'find quotations that are not in your sources',
    'evidence-map': 'link answers to sources and episodes'
  }],
  ['Decide and follow up', {
    'review-plan': 'start your own review of a run',
    'validate-review': 'check a review',
    'review-gaps': 'list what is still unchecked',
    'review-diff': 'compare two reviews of the same run',
    'combine-reviews': 'recover independent edits from a common review',
    'review-summary': 'write your decisions beside the evidence',
    'export-accepted': 'write only the answers you accepted',
    'compare': 'summarize what changed between two runs',
    'compare-details': 'list changed fields between two runs',
    'plan-experiment': 'plan one accepted action',
    'append-observation': 'add an observation to a plan',
    'validate-experiment': 'check an experiment record',
    'append-observations': 'record ordered observation entries in one new file',
    'finish-experiment': 'record an outcome without adding an observation',
    'review-experiment': 'summarize an experiment'
  }]
];
