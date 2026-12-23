import { readFileSync } from 'node:fs';
import { MAX_BYTES, parseJSON, requireThat } from '../lib/schema.mjs';
import { configure, DEFAULT_CONFIG } from '../lib/config.mjs';
import { importReply } from '../lib/reply.mjs';
import { snapshotRun } from '../lib/run.mjs';
import { correctionRequest, quoteCheck, quoteCheckPassed } from '../lib/quotes.mjs';

// Usage: node check.mjs corpus.json report.json [config.json]
// Exit 0: structure valid and every quotation found. Exit 1: fix the listed problems. Exit 2: could not run.
const load = path => {
  const bytes = readFileSync(path);
  requireThat(bytes.length <= MAX_BYTES, 'Input exceeds 1 MiB');
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
};
const [corpusPath, reportPath, configPath, ...extra] = process.argv.slice(2);
try {
  requireThat(corpusPath && reportPath && !extra.length, 'Usage: node check.mjs corpus.json report.json [config.json]');
  const corpus = parseJSON(load(corpusPath)), reply = load(reportPath);
  const config = configPath ? parseJSON(load(configPath)) : DEFAULT_CONFIG;
  // Problems in the episodes or settings are not the report's fault, so they exit 2 below.
  configure(corpus, config);
  let report;
  try { report = importReply(reply, corpus, config); }
  catch (error) { console.log(correctionRequest(error.message)); process.exitCode = 1; }
  if (report) {
    const check = quoteCheck(snapshotRun(corpus, report, config));
    console.log(JSON.stringify(check.counts));
    const request = correctionRequest(check);
    if (request) console.log('\n' + request);
    if (!quoteCheckPassed(check)) process.exitCode = 1;
  }
} catch (error) {
  console.error('Error: ' + (error.code ? `File operation failed (${error.code})` : error.message));
  process.exitCode = 2;
}
