#!/usr/bin/env node
// Drives docs/index.html in a real Chrome over the DevTools protocol, with no packages.
// Set CHROME to a browser path if google-chrome is not on the PATH.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPacket } from '../lib/packet.mjs';
import { extractReport } from '../lib/reply.mjs';
import { reviewPlan } from '../lib/review.mjs';
import { snapshotRun } from '../lib/run.mjs';

const page = new URL('../docs/index.html', import.meta.url).href;
const corpus = JSON.parse(readFileSync(new URL('../examples/synthetic-corpus.json', import.meta.url), 'utf8'));
const reply = readFileSync(new URL('../examples/synthetic-reply.txt', import.meta.url), 'utf8');
const profile = mkdtempSync(join(tmpdir(), 'reflection-studio-'));
const chrome = spawn(process.env.CHROME ?? 'google-chrome', ['--headless=new', '--no-sandbox', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });

const endpoint = await new Promise((resolve, reject) => {
  let log = '';
  chrome.on('error', reject);
  chrome.on('exit', code => reject(new Error(`Chrome exited with ${code}\n${log}`)));
  chrome.stderr.on('data', chunk => { log += chunk; const match = /ws:\/\/\S+/.exec(log); if (match) resolve(match[0]); });
});
const socket = new WebSocket(endpoint);
await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
const waiting = new Map(), problems = [], requests = [];
let nextId = 0;
socket.addEventListener('message', ({ data }) => {
  const message = JSON.parse(data);
  if (message.id) {
    const { resolve, reject } = waiting.get(message.id);
    waiting.delete(message.id);
    return message.error ? reject(new Error(message.error.message)) : resolve(message.result);
  }
  if (message.method === 'Runtime.exceptionThrown') problems.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
  // This script leaves pages with unsaved work on purpose. Chrome notes that no person was there to ask.
  if (message.method === 'Log.entryAdded' && !message.params.entry.text.includes("'beforeunload'")) problems.push(message.params.entry.text);
  if (message.method === 'Network.requestWillBeSent') requests.push(message.params.request.url.slice(0, 80));
});
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++nextId;
  waiting.set(id, { resolve, reject });
  socket.send(JSON.stringify({ id, method, params, sessionId }));
});

try {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  for (const domain of ['Runtime', 'Log', 'Network', 'Page']) await send(domain + '.enable', {}, sessionId);
  const run = async expression => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
    assert.ok(!exceptionDetails, exceptionDetails?.exception?.description);
    return result.value;
  };
  const press = label => run(`(() => { const target = [...document.querySelectorAll('button')].find(item => item.textContent.startsWith(${JSON.stringify(label)})); if (!target) throw new Error('No button: ' + ${JSON.stringify(label)}); target.click(); })()`);
  const type = (selector, value) => run(`(() => { const box = document.querySelector(${JSON.stringify(selector)}); box.value = ${JSON.stringify(value)}; box.dispatchEvent(new Event('input')); })()`);
  const text = selector => run(`document.querySelector(${JSON.stringify(selector)})?.innerText ?? ''`);
  const open = (name, value) => run(`(async () => { const transfer = new DataTransfer(); transfer.items.add(new File([${JSON.stringify(JSON.stringify(value))}], ${JSON.stringify(name)})); const input = document.getElementById('file'); input.files = transfer.files; input.dispatchEvent(new Event('change')); await new Promise(resolve => setTimeout(resolve, 200)); })()`);
  const load = async width => {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false }, sessionId);
    await send('Page.navigate', { url: page }, sessionId);
    for (let tries = 0; tries < 100 && !await run(`document.readyState === 'complete' && !!document.querySelector('main h1')`); tries++) await new Promise(resolve => setTimeout(resolve, 50));
  };
  const fits = async name => assert.ok(await run('document.documentElement.scrollWidth <= innerWidth'), `${name} scrolls sideways`);

  for (const width of [1280, 320]) {
    await load(width);
    assert.match(await text('main'), /not in your episodes/, 'opening example shows a flagged quotation');
    await fits('Opening screen');
    await press('See an example');
    for (const step of ['Questions', 'Names', 'Packet']) { await press(step); await fits(step); }
    assert.equal(await run(`document.querySelector('pre.packet').textContent`), buildPacket(corpus, [4, 11, 17], 'json'), 'Studio and CLI packets are identical');
    await press('Review');
    await press('Use the sample reply');
    assert.match(await text('.verdict'), /^5 of 6 quotations match .* 1 is not in your episodes\.$/);
    assert.equal(await run(`document.querySelectorAll('mark.missing').length`), 1);
    await fits('Review');
  }

  // Markup in an episode stays text, and hidden characters are refused until removed.
  await load(1280);
  await type('#f-what-happened', '<img src=x onerror=alert(1)> plain\u{E0049}\u200B text');
  await press('Add episode');
  assert.match(await text('[role=alert]'), /2 hidden characters, such as U\+E0049/);
  await press('Remove hidden characters');
  await press('Add episode');
  assert.equal(await text('.episode .words'), '<img src=x onerror=alert(1)> plain text');
  assert.equal(await run(`document.querySelectorAll('main img').length`), 0);

  // A broken reply explains itself, and names are replaced before the packet is built.
  await press('Names');
  // Someone who adds both apostrophes of a name is not stopped: they match the same text.
  await type('textarea', 'plain\nO\'Neil\nO\u2019Neil');
  await press('Packet');
  assert.match(await run(`document.querySelector('pre.packet').textContent`), /\[REDACTED_1\] text/);
  await press('Review');
  await type('#f-assistant-reply', 'Sorry, I cannot do that.');
  await press('Check reply');
  assert.match(await text('[role=alert]'), /No complete JSON report/);

  // The page cannot reach the network even if it tries. This violation is expected, so it is counted apart.
  const before = problems.length;
  assert.equal(await run(`fetch('https://example.com/').then(() => 'sent', () => 'blocked')`), 'blocked');
  problems.length = before;

  // Destructive buttons ask first, and the question expires when the person does something else.
  await load(1280);
  await type('#f-what-happened', 'A first draft');
  await press('See an example');
  assert.equal(await run(`document.querySelector('#f-what-happened').value`), 'A first draft');
  await press('Add episode');
  await press('Start over');
  await type('#f-what-happened', 'More work');
  await press('Start over');
  assert.equal(await run(`document.querySelectorAll('.episode').length`), 1);
  await press('Start over');
  assert.equal(await run(`document.querySelectorAll('.episode').length`), 0);

  // An episode can be joined to another event and separated again.
  await load(1280);
  await open('corpus.json', { version: 1, sources: corpus.sources.map(source => ({ ...source, episode: 'E1' })) });
  await run(`document.querySelector('[aria-label="Edit S2"]').click()`);
  await run(`(() => { const box = document.querySelector('#f-which-event'); box.value = ''; box.dispatchEvent(new Event('change')); })()`);
  await press('Save changes');
  await type('#f-what-happened', 'Half a thought');
  await run(`document.querySelector('[aria-label="Edit S1"]').click()`);
  assert.equal(await run(`document.querySelector('#f-what-happened').value`), 'Half a thought');
  assert.equal(await run(`document.querySelectorAll('.episode')[1].innerText.includes('Same event')`), false);

  // Files written by the command line open here, and decisions come back with them.
  await load(1280);
  await open('corpus.json', corpus);
  assert.equal(await run(`document.querySelectorAll('.episode').length`), 3);
  await load(1280);
  const saved = snapshotRun(corpus, extractReport(reply)), review = reviewPlan(saved);
  Object.assign(review.decisions[1], { decision: 'reject', note: 'I never wrote that.' });
  await open('run.json', saved);
  await open('review.json', review);
  assert.equal(await run(`document.querySelector('#why-11').value`), 'I never wrote that.');
  assert.equal(await run(`document.querySelector('#answer-11 input[value=reject]').checked`), true);

  assert.deepEqual(problems, [], 'no errors in the console');
  assert.deepEqual(requests.filter(url => !/^(?:file|data|about):/.test(url) && !url.startsWith('https://example.com')), [], 'no network requests');
  console.log('Studio passed in Chrome at 1280 and 320 pixels wide.');
} finally {
  chrome.removeAllListeners('exit');
  const closed = new Promise(resolve => chrome.once('close', resolve));
  chrome.kill();
  await closed;
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
