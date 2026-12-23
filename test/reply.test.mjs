import test from 'node:test';
import assert from 'node:assert/strict';
import { extractReport, importReply } from '../lib/reply.mjs';
import { draftReport } from '../lib/report.mjs';
import { corpus, scenario } from '../support/cli.mjs';

const report = draftReport(corpus), json = JSON.stringify(report, null, 2);

test('a report is found in the shapes assistants return', () => {
  const braces = structuredClone(report);
  braces.answers[0].alternative = 'Braces } and { and \\" and ``` inside a string.';
  for (const [reply, expected] of [
    [json, report], ['\uFEFF' + json, report], ['Sure.\n```json\n' + json + '\n```\nAnything {else}?', report],
    ['An unmatched { and a "quote before ' + json, report], ['```\n' + JSON.stringify(braces) + '\n```', braces],
    ['You sent {"version":1,"sources":[]}. ' + json, report]
  ]) assert.deepEqual(extractReport(reply), expected);
  assert.deepEqual(importReply('Here: ' + json, corpus), report);
});

test('an unusable reply says why', () => {
  assert.throws(() => extractReport('  '), /empty/);
  assert.throws(() => extractReport('I cannot help with that.'), /No complete JSON report/);
  assert.throws(() => extractReport('```json\n' + json.slice(0, -40)), /No complete JSON report/);
  assert.throws(() => extractReport(json + '\nor\n' + json), /more than one report/);
  assert.throws(() => extractReport('Note: ' + json.replace('"version": 1', '"version": 1, "version": 1')), /duplicate key/);
});

test('a rejected answer is named, so it can be corrected', () => {
  const change = edit => { const copy = structuredClone(report); edit(copy.answers[1]); return () => importReply(JSON.stringify(copy), corpus); };
  assert.throws(change(answer => { answer.status = 'certain'; }), /^Error: Question 11: Invalid answer status/);
  assert.throws(change(answer => { answer.confidence = 8; }), /Question 11: Insufficient evidence/);
  assert.throws(change(answer => { answer.action = 'rest'; }), /Question 11: Action must be an object/);
  assert.throws(change(answer => { delete answer.action.stop; }), /Question 11: Action has missing/);
});

test('CLI file errors explain themselves without repeating the path', () => scenario(({ path, put, run }) => {
  put('corpus.json', corpus); put('taken.json', {});
  const taken = run(['draft-report', path('corpus.json'), path('taken.json')], 1).stderr;
  assert.match(taken, /already exists\. Choose a new filename \(EEXIST\)/);
  const absent = run(['validate-corpus', path('private-name.json')], 1).stderr;
  assert.match(absent, /does not exist \(ENOENT\)/);
  assert.ok(!absent.includes('private-name'));
}));
