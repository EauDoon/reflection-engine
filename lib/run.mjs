import { canonical, exact } from './schema.mjs';
import { configure, DEFAULT_CONFIG } from './config.mjs';
import { validateReport } from './report.mjs';
import { sha256 } from './sha256.mjs';

export function snapshotRun(corpus, report, config = DEFAULT_CONFIG) {
  validateReport(report, corpus, config);
  return { corpus: structuredClone(configure(corpus, config).corpus), config: structuredClone(config), report: structuredClone(report) };
}

export function selectedRun(run) {
  exact(run, ['corpus', 'config', 'report'], 'Run');
  return snapshotRun(run.corpus, run.report, run.config);
}

export function runDigest(run) {
  return sha256(canonical(selectedRun(run)));
}
