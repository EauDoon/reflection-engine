#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { packetStats, budgetOptions, budgetBatches } from './lib/preflight.mjs';
import { requireThat, readJSON, validateCorpus, writeNew, writeJSONNew } from './lib/core.mjs';
import { configure, DEFAULT_CONFIG } from './lib/config.mjs';
import { buildPacket } from './lib/packet.mjs';
import { validateReport } from './lib/report.mjs';
import { redact, redactionWarnings } from './lib/redact.mjs';
import { receiptFor, verifyReceipt } from './lib/receipt.mjs';
import { compareRuns } from './lib/compare.mjs';
import { runWorkflow } from './lib/workflows.mjs';
import { GROUPS } from './lib/help.mjs';
const args = process.argv.slice(2);
const local = path => readFileSync(new URL(path, import.meta.url), 'utf8');
// Paths can be private, so say what went wrong without repeating them.
const FILE_ERRORS = {
  EEXIST: 'The output file already exists. Choose a new filename',
  ENOENT: 'A named file or folder does not exist',
  EACCES: 'Permission denied', EPERM: 'Permission denied',
  EISDIR: 'A folder was named where a file is needed',
  ENOSPC: 'The disk is full'
};
try {
  if (args.length === 1 && ['--help','-h','help'].includes(args[0])) {
    console.log('Usage: node reflection.mjs <command> [files]\n\n' + GROUPS.map(([title, commands]) => title + '\n' + Object.entries(commands).map(([name, purpose]) => '  ' + name.padEnd(21) + purpose).join('\n')).join('\n\n') + '\n\nRun node reflection.mjs help <command> for positional arguments.');
  } else if (args.length === 1 && args[0] === '--version') {
    console.log(JSON.parse(local('./package.json')).version);
  } else if (args[0] === 'help' && args.length === 2) {
    const usage = local('./docs/offline.md').split(/\r?\n/).find(line => line.split(' ')[2] === args[1] && line.startsWith('node reflection.mjs '));
    requireThat(usage, 'Unknown command. Run node reflection.mjs --help for the command list.');
    console.log(usage);
  } else if (args[0] === 'packet-stats' && [2, 3].includes(args.length)) {
    const config = args[2] ? readJSON(args[2]) : DEFAULT_CONFIG;
    console.log(JSON.stringify(packetStats(readJSON(args[1]), config)));
  } else if ((['check-budget', 'budget-options'].includes(args[0]) && [3, 4].includes(args.length)) ||
             (args[0] === 'split-budget' && [5, 6].includes(args.length))) {
    const limit = Number(args[1]);
    requireThat(/^[1-9]\d*$/.test(args[1]) && Number.isSafeInteger(limit), 'Byte limit must be a positive safe integer.');
    if (args[0] === 'split-budget') {
      const number = Number(args[2]);
      requireThat(/^[1-9]\d*$/.test(args[2]) && Number.isSafeInteger(number), 'Batch number must be a positive safe integer.');
      const batches = budgetBatches(readJSON(args[3]), limit, args[5] ? readJSON(args[5]) : DEFAULT_CONFIG);
      requireThat(batches.length > 0, 'No sources selected.');
      requireThat(batches.every(batch => batch.packet_bytes <= limit), 'A whole episode exceeds the byte limit. No selection created.');
      requireThat(number <= batches.length, 'Batch number exceeds available batches.');
      const batch = batches[number - 1];
      writeJSONNew(args[4], { version:1, source_ids:batch.sources.map(source => source.id) });
      console.log(JSON.stringify({ batch:number, batches:batches.length, selected_sources:batch.sources.length,
        packet_bytes:batch.packet_bytes, limit_bytes:limit }));
    } else {
      const config = args[3] ? readJSON(args[3]) : DEFAULT_CONFIG;
      const input = readJSON(args[2]);
      if (args[0] === 'budget-options') {
        console.log(JSON.stringify(budgetOptions(input, limit, config)));
      } else {
        const { packet_bytes } = packetStats(input, config);
        const within_budget = packet_bytes <= limit;
        console.log(JSON.stringify({ packet_bytes, limit_bytes: limit, within_budget }));
        if (!within_budget) process.exitCode = 1;
      }
    }
  } else if (runWorkflow(args)) {
    // Preparation and review workflows create only explicitly named new files.
  } else if (args[0] === 'validate-corpus' && args.length === 2) {
    const corpus = validateCorpus(readJSON(args[1]));
    console.log(`Valid corpus: ${corpus.sources.length} sources`);
  } else if (args[0] === 'build' && [3,4].includes(args.length)) {
    const config = args[3] ? readJSON(args[3]) : DEFAULT_CONFIG;
    const selected = configure(readJSON(args[1]), config);
    writeNew(args[2], buildPacket(selected.corpus, selected.ids, config.format));
    console.log('Packet created. Review it locally before sharing with any provider.');
  } else if (args[0] === 'validate-report' && [3,4].includes(args.length)) {
    validateReport(readJSON(args[1]), readJSON(args[2]), args[3] ? readJSON(args[3]) : DEFAULT_CONFIG);
    console.log('Report structure and references are valid. Semantic review is still required.');
  } else if (args[0] === 'redact' && args.length === 4) {
    const result = redact(readJSON(args[1]), readJSON(args[2]));
    writeJSONNew(args[3], result.corpus);
    console.log('Redacted corpus created; ' + result.count + ' literal substitutions. Review remaining identifying details.');
    for (const warning of redactionWarnings(result.terms)) console.log('Check: ' + warning);
  } else if (args[0] === 'receipt' && args.length === 3) {
    writeNew(args[2], JSON.stringify(receiptFor(args[1]), null, 2) + '\n');
    console.log('Exact-byte receipt created.');
  } else if (args[0] === 'verify-receipt' && args.length === 3) {
    verifyReceipt(readJSON(args[1]), args[2]);
    console.log('Receipt matches the current packet bytes.');
  } else if (args[0] === 'compare' && args.length === 4) {
    writeNew(args[3], compareRuns(readJSON(args[1]), readJSON(args[2])));
    console.log('Run comparison created. Interpret changes against source evidence.');
  } else { throw new Error('Invalid command or arguments. Run node reflection.mjs --help for all commands or node reflection.mjs help <command> for usage.'); }
} catch (error) {
  console.error(`Error: ${error.code ? (FILE_ERRORS[error.code] ?? 'File operation failed') + ' (' + error.code + ')' : error.message}`);
  process.exitCode = 1;
}
