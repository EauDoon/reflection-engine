import { canonical, MAX_BYTES, object, parseJSON, validateCorpus } from '../lib/schema.mjs';
import { hiddenFormatting, removeHiddenFormatting } from '../lib/hidden.mjs';
import { configure, DEFAULT_CONFIG } from '../lib/config.mjs';
import { buildPacket, questions } from '../lib/packet.mjs';
import { combineCorpora, nextNumber } from '../lib/preparation.mjs';
import { redact, termKey } from '../lib/redact.mjs';
import { importReply } from '../lib/reply.mjs';
import { selectedRun, snapshotRun } from '../lib/run.mjs';
import { correctionRequest, locateQuote, quotations, quoteCheck } from '../lib/quotes.mjs';
import { exportAccepted, reviewPlan, validateReview } from '../lib/review.mjs';
import { example } from './example.mjs';

const CATALOG = questions();
const STARTERS = configure({ version: 1, sources: [] }).ids;
const KINDS = { 'self-report': 'My own account', quotation: 'Exact words, mine or another person\u2019s', observation: 'Something observed' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const freshState = () => ({
  sources: [], off: new Set(), chosen: new Set(STARTERS), terms: '', format: 'json',
  draft: blankDraft(), editing: null, reply: '', replyError: null,
  run: null, basis: '', review: null, isExample: false, dirty: new Set()
});
const blankDraft = () => ({ text: '', date: '', domain: '', kind: 'self-report', episode: '' });
let state = freshState();
let view = 'episodes';

/* Elements. Text always enters the page as a text node, never as markup. */
function h(tag, props, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) element.addEventListener(key.slice(2), value);
    else if (['value', 'checked', 'disabled'].includes(key)) element[key] = value;
    else element.setAttribute(key, value === true ? '' : value);
  }
  element.append(...children.flat(Infinity).filter(child => child !== null && child !== undefined && child !== false));
  return element;
}
const byId = id => document.getElementById(id);
const button = (label, onclick, className, props) => h('button', { type: 'button', class: className, onclick, ...props }, label);
const plural = (count, one, many = one + 's') => `${count} ${count === 1 ? one : many}`;
const showDate = date => date ? h('span', { class: 'nowrap' }, `${date.slice(8)} ${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`) : 'Date unknown';

let statusTimer;
function say(message) {
  byId('status').textContent = message;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { byId('status').textContent = ''; }, 6000);
}

function save(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// Neither this page nor the command line opens a file over the limit, so never write one.
function saveJSON(name, value, saved) {
  const text = JSON.stringify(value, null, 2) + '\n';
  if (new TextEncoder().encode(text).length > MAX_BYTES) return say('Nothing was saved. The file would pass 1 MiB and could not be reopened. Use fewer episodes in this run.');
  save(name, text);
  saved.forEach(part => state.dirty.delete(part));
}

async function copy(text, done) {
  try { await navigator.clipboard.writeText(text); say(done); }
  catch { say('This browser blocked copying. Save the file, or select the text and copy it.'); }
}

/* The run that the current inputs describe. */
// Spellings that match the same text, such as a name with either apostrophe, count once.
const termList = () => [...new Map(state.terms.split('\n').map(term => term.trim()).filter(Boolean).map(term => [termKey(term), term.normalize('NFC')])).values()];
const included = () => ({ version: 1, sources: state.sources.filter(source => !state.off.has(source.id)) });
const corpusForPacket = () => termList().length ? redact(included(), { version: 1, terms: termList() }).corpus : included();
function configForPacket() {
  const ids = CATALOG.map(question => question.id).filter(id => state.chosen.has(id));
  const mode = canonical(ids) === canonical(STARTERS) ? 'quick' : ids.length === CATALOG.length ? 'full' : 'custom';
  return { ...DEFAULT_CONFIG, mode, questions: mode === 'custom' ? ids : [], format: state.format };
}
// The reply format does not change what a reply is checked against.
const currentBasis = () => { try { return canonical({ corpus: corpusForPacket(), config: { ...configForPacket(), format: 'json' } }); } catch { return ''; } };

/* What would be lost if the page closed now: episodes, settings, run or review. */
const changed = (part = 'episodes') => { state.dirty.add(part); confirming = null; };
const hasUnsaved = () => [...state.dirty].some(part => part !== 'settings' || state.sources.length > 0);
let confirming = null;
// The first press explains, the second acts. Any other step in between cancels it.
function confirmed(action, message) {
  if (confirming === action) { confirming = null; return true; }
  confirming = action;
  setTimeout(() => { if (confirming === action) confirming = null; }, 6000);
  say(message + ' Select it again to continue.');
  return false;
}

/* Views */
const STEPS = {
  episodes: ['Episodes', () => state.sources.length || ''],
  questions: ['Questions', () => state.chosen.size || ''],
  names: ['Names', () => termList().length || ''],
  packet: ['Packet', () => ''],
  review: ['Review', () => state.run ? 'Checked' : '']
};

function drawSteps() {
  byId('steps').replaceChildren(h('ul', null, Object.entries(STEPS).map(([id, [label, note]]) =>
    h('li', null, h('button', { type: 'button', 'aria-current': id === view ? 'page' : null, onclick: () => go(id) }, label, h('span', null, String(note())))))));
}

function draw() {
  drawSteps();
  byId('main').replaceChildren(...VIEWS[view]().filter(Boolean));
}

function go(id) {
  confirming = null;
  view = id;
  draw();
  scrollTo(0, 0);
  byId('main').focus({ preventScroll: true });
}

const heading = (title, lead, ...rest) => h('div', { class: 'head' }, h('h1', null, title), lead && h('p', { class: 'lead' }, lead), ...rest);
const field = (label, control, hint) => {
  const id = 'f-' + label.toLowerCase().replace(/[^a-z]+/g, '-');
  control.id = id;
  if (hint) control.setAttribute('aria-describedby', id + '-hint');
  return h('div', { class: 'field' }, h('label', { for: id }, label), control, hint && h('p', { class: 'hint', id: id + '-hint' }, hint));
};

function episodesView() {
  const empty = !state.sources.length;
  return [
    empty
      ? heading('Check what an assistant says about you against your own words.', 'Add a few episodes and pick a question. The Studio prepares one packet, then marks quotations in the reply that are not yours.',
        h('div', { class: 'row' }, button('See an example', loadExample, 'primary'), button('Start with yours', () => byId('f-what-happened').focus())))
      : heading('Your episodes', state.isExample ? 'These three are fictional. Continue through the steps, or start over with your own.' : 'Use separate events. Two accounts of one event still count as one episode.'),
    empty && demonstration(),
    !empty && h('ul', { class: 'episodes' }, state.sources.map(episodeCard)),
    !empty && h('div', { class: 'row' }, button('Choose questions', () => go('questions'), 'primary'), button('Save episodes', () => saveJSON('corpus.json', { version: 1, sources: state.sources }, state.draft.text ? [] : ['episodes'])), button('Start over', startOver, 'quiet')),
    episodeForm()
  ];
}

function episodeCard(source) {
  const off = state.off.has(source.id);
  return h('li', { class: off ? 'episode off' : 'episode' },
    h('p', { class: 'words' }, source.text),
    h('p', { class: 'meta' }, h('b', null, source.id), showDate(source.date), h('span', null, source.domain), h('span', null, KINDS[source.kind]),
      state.sources.some(other => other !== source && other.episode === source.episode) && h('span', null, `Same event: ${source.episode}`)),
    h('div', { class: 'row' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !off, onchange: event => { state.off[event.target.checked ? 'delete' : 'add'](source.id); changed('settings'); draw(); } }), 'Use in this run'),
      button('Edit', () => {
        if (state.draft.touched && !confirmed('edit ' + source.id, 'This replaces what you typed in the form.')) return;
        state.editing = source.id;
        state.draft = { text: source.text, date: source.date ?? '', domain: source.domain, kind: source.kind, episode: source.episode };
        draw(); byId('f-what-happened').focus();
      }, 'quiet', { 'aria-label': `Edit ${source.id}` }),
      button('Remove', () => {
        state.sources = state.sources.filter(item => item !== source); state.off.delete(source.id);
        if (state.editing === source.id) { state.editing = null; state.draft = blankDraft(); }
        changed(); draw(); say(`${source.id} removed.`);
      }, 'quiet', { 'aria-label': `Remove ${source.id}` })));
}

function episodeForm() {
  const { draft } = state, bind = key => event => { draft[key] = event.target.value; draft.touched = true; changed(); };
  const problem = h('div', { role: 'alert' });
  const fail = (message, action) => problem.replaceChildren(h('div', { class: 'error' }, h('p', null, message), action));
  const number = nextNumber(state.sources);
  const submit = () => {
    const hidden = hiddenFormatting(draft.text);
    if (hidden.length) {
      return fail(`This text contains ${plural(hidden.length, 'hidden character')}, such as ${hidden[0].code}. An assistant would read them although you cannot see them.`,
        button('Remove hidden characters', () => { draft.text = removeHiddenFormatting(draft.text); draw(); byId('f-what-happened').focus(); }));
    }
    const previous = state.sources.find(source => source.id === state.editing);
    const source = {
      id: previous?.id ?? `S${number}`, episode: draft.episode || (previous && !episodes.includes(previous.episode) ? previous.episode : `E${number}`), date: draft.date || null,
      domain: draft.domain.trim().toLowerCase() || 'general', kind: draft.kind, text: draft.text.trim()
    };
    if (!source.text) return fail('Write what happened first.');
    if (source.text.length > 20000) return fail('One episode can hold 20,000 characters. Keep the part that matters, or split it.');
    if (!/^[a-z][a-z0-9 -]{0,39}$/.test(source.domain)) return fail('Use up to 40 plain letters, digits, spaces or hyphens for the area of life, such as work or family.');
    const sources = previous ? state.sources.map(item => item === previous ? source : item) : [...state.sources, source];
    try { validateCorpus({ version: 1, sources }); } catch (error) { return fail(error.message + '.'); }
    state.sources = sources; state.draft = blankDraft(); state.editing = null; state.isExample = false;
    changed(); draw(); say(previous ? `${source.id} updated.` : `${source.id} added.`);
  };
  const others = state.sources.filter(source => source.id !== state.editing);
  const own = state.sources.find(source => source.id === state.editing)?.episode ?? '';
  const episodes = [...new Set(others.map(source => source.episode))];
  const select = (options, value, onchange) => { const control = h('select', { onchange }, options.map(([id, label]) => h('option', { value: id }, label))); control.value = value; return control; };
  return h('section', { class: 'panel' },
    h('h2', null, state.editing ? `Edit ${state.editing}` : 'Add an episode'),
    field('What happened', h('textarea', { class: 'words', rows: 5, value: draft.text, oninput: bind('text') }), 'Include how it turned out, and examples that point the other way. Leave out names you do not want to share.'),
    h('div', { class: 'fields' },
      field('Date', h('input', { type: 'date', value: draft.date, oninput: bind('date') }), 'Leave empty if unknown.'),
      field('Area of life', h('input', { type: 'text', value: draft.domain, maxlength: 40, autocomplete: 'off', oninput: bind('domain') }), 'For example: work, family, health.'),
      field('What kind of record', select(Object.entries(KINDS), draft.kind, bind('kind'))),
      episodes.length > 0 && field('Which event', select([[own && !episodes.includes(own) ? own : '', 'Its own event'], ...episodes.map(id => [id, `Same event as ${others.filter(source => source.episode === id).map(source => source.id).join(', ')}`])], draft.episode, bind('episode')))),
    problem,
    h('div', { class: 'row' }, button(state.editing ? 'Save changes' : 'Add episode', submit, state.sources.length && !state.editing ? undefined : 'primary'),
      state.editing && button('Cancel', () => { state.editing = null; state.draft = blankDraft(); draw(); }, 'quiet')));
}

function questionsView() {
  const set = ids => { state.chosen = new Set(ids); changed('settings'); draw(); };
  return [
    heading('Pick questions', 'Each question is something to test, and \u201Cinsufficient evidence\u201D is a valid answer.'),
    h('div', { class: 'row' }, button('Use the three starters', () => set(STARTERS)), button('Choose all 22', () => set(CATALOG.map(question => question.id)), 'quiet'), button('Clear', () => set([]), 'quiet')),
    h('fieldset', { class: 'questions' }, h('legend', { class: 'hint' }, 'Wording by Kevin Rose'), CATALOG.map(question => h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: state.chosen.has(question.id), onchange: event => { state.chosen[event.target.checked ? 'add' : 'delete'](question.id); changed('settings'); drawSteps(); } }), question.text))),
    h('div', { class: 'row' }, button('Hide names', () => go('names'), 'primary'), button('Skip to the packet', () => go('packet'), 'quiet'))
  ];
}

function namesView() {
  const results = h('div', { class: 'stack' });
  const update = () => {
    drawSteps();
    const terms = termList();
    if (!terms.length || !included().sources.length) {
      return results.replaceChildren(h('p', { class: 'hint' }, terms.length ? 'Add an episode to see what would change.' : 'Results appear here as you type.'));
    }
    try {
      const result = redact(included(), { version: 1, terms });
      const cell = (count, warn) => h('td', { class: warn ? 'warn' : null }, String(count));
      results.replaceChildren(
        h('div', { class: 'scroll' }, h('table', null,
          h('thead', null, h('tr', null, ['Term', 'Replaced', 'Left in other spellings', 'Left in area or ID'].map(label => h('th', { scope: 'col' }, label)))),
          h('tbody', null, result.terms.map((term, index) => h('tr', null, h('td', null, terms[index]), cell(term.matches, !term.matches), cell(term.near_matches_remaining, term.near_matches_remaining), cell(term.metadata_sources, term.metadata_sources)))))),
        h('h2', null, 'What the assistant will read'),
        h('ul', { class: 'episodes' }, result.corpus.sources.map(source => h('li', { class: 'episode' }, h('p', { class: 'words' },
          source.text.split(/(\[REDACTED_\d+\])/).map((part, index) => index % 2 ? h('mark', null, part) : part))))));
    } catch (error) { results.replaceChildren(h('p', { class: 'error' }, error.message + '.')); }
  };
  update();
  let typing;
  return [
    heading('Hide names', 'Each exact match is replaced with a numbered label in the packet. Your episodes on this page stay as you wrote them.'),
    field('Names and details to replace, one per line', h('textarea', { rows: 4, value: state.terms, spellcheck: 'false', autocomplete: 'off', oninput: event => { state.terms = event.target.value; changed('settings'); clearTimeout(typing); typing = setTimeout(update, 200); } }), 'Capitals and accents matter, so add each spelling you used. This finds only what you list. It does not make a text anonymous.'),
    results,
    h('div', { class: 'row' }, button('Read the packet', () => go('packet'), 'primary'))
  ];
}

function packetView() {
  const corpusReady = included().sources.length > 0, ready = corpusReady && state.chosen.size > 0;
  if (!ready) {
    return [heading('Read the packet', corpusReady ? 'Choose at least one question first.' : 'Add at least one episode first.'),
      h('div', { class: 'row' }, corpusReady ? button('Choose questions', () => go('questions'), 'primary') : button('Add an episode', () => go('episodes'), 'primary'))];
  }
  let packet, sources;
  try {
    const corpus = corpusForPacket(), config = configForPacket();
    sources = corpus.sources.length;
    packet = buildPacket(corpus, configure(corpus, config).ids, config.format);
  } catch (error) { return [heading('Read the packet'), h('p', { class: 'error' }, error.message + '.')]; }
  const choice = (value, label) => h('label', { class: 'check' }, h('input', { type: 'radio', name: 'format', value, checked: state.format === value, onchange: () => { state.format = value; changed('settings'); draw(); document.querySelector(`input[value=${value}]`).focus(); } }), label);
  return [
    heading('Read the packet', `This is everything the assistant receives: ${plural(sources, 'episode')}, ${plural(state.chosen.size, 'question')}, ${(new TextEncoder().encode(packet).length / 1024).toFixed(1)} KB.`),
    h('fieldset', { class: 'decide' }, h('legend', { class: 'hint' }, 'Reply format'), h('div', { class: 'choices' }, choice('json', 'Structured, so this page can check it'), choice('markdown', 'Prose, to read in the chat'))),
    h('div', { class: 'row' }, button('Copy packet', () => copy(packet, 'Packet copied. Paste it into a new chat.'), 'primary'), button('Save packet', () => save('packet.md', packet)),
      state.format === 'json' && button('Check a reply', () => go('review'), 'quiet')),
    h('pre', { class: 'packet', tabindex: 0, 'aria-label': 'Packet text' }, packet)
  ];
}

/* Review */
function checkReply() {
  state.replyError = null;
  let corpus, config;
  try {
    corpus = corpusForPacket(); config = { ...configForPacket(), format: 'json' };
    configure(corpus, config);
  } catch (error) { state.replyError = { message: error.message }; return go('review'); }
  try {
    // Paste artifacts are removed from the reply only. Sources are never changed silently.
    setRun(snapshotRun(corpus, importReply(removeHiddenFormatting(state.reply), corpus, config), config));
    changed('run');
  } catch (error) { state.replyError = { message: error.message, request: correctionRequest(error.message) }; }
  go('review');
}

function setRun(run) {
  state.run = run;
  state.review = reviewPlan(run);
  state.basis = currentBasis();
  for (const part of ['run', 'review']) state.dirty.delete(part);
}

function replyForm() {
  const box = h('textarea', { rows: 9, value: state.reply, spellcheck: 'false', oninput: event => { state.reply = event.target.value; } });
  const ready = included().sources.length > 0 && state.chosen.size > 0;
  return [
    heading('Check the reply', 'Paste the full answer. Text around the JSON is ignored.'),
    !ready && h('div', { class: 'error' }, h('p', null, 'Add the episodes and questions you sent, or open a saved run file.'), button('Go to episodes', () => go('episodes'))),
    field('Assistant reply', box),
    state.replyError && h('div', { class: 'error', role: 'alert' }, h('p', null, state.replyError.message + '.'), state.replyError.request && button('Copy correction request', () => copy(state.replyError.request, 'Correction request copied. Paste it into the same chat.'))),
    h('div', { class: 'row' }, button('Check reply', checkReply, 'primary', { disabled: !ready }), state.isExample && button('Use the sample reply', () => { state.reply = example.reply; checkReply(); }))
  ];
}

const splice = (text, spans) => {
  const parts = [];
  let from = 0;
  for (const { start, end, node } of spans.sort((a, b) => a.start - b.start)) {
    if (start < from) continue;
    parts.push(text.slice(from, start), node(text.slice(start, end)));
    from = end;
  }
  return [...parts, text.slice(from)];
};

const FLAGS = { missing: 'not in your episodes', fragments: 'too cut up to check', uncited: 'from an episode it did not cite' };
function prose(answer, name, text) {
  const results = answer.quotes.filter(item => item.field === name);
  return splice(text, quotations(text).map(({ quote, index }, position) => ({
    start: index, end: index + quote.length + 1,
    node: words => {
      const { status, source_ids: ids } = results[position];
      if (status === 'short') return words;
      const bad = FLAGS[status];
      return h('span', null, h('mark', { class: bad ? 'missing' : null, title: bad ? null : `Found in ${ids.join(', ')}` }, words.slice(0, -1)), words.at(-1), bad && h('span', { class: 'flag' }, `[${bad}]`));
    }
  })));
}

function sourcePassage(source, quotes) {
  const spans = quotes.filter(item => item.source_ids.includes(source.id)).flatMap(item => locateQuote(source.text, item.quote)).map(([start, end]) => ({ start, end, node: words => h('mark', null, words) }));
  return h('div', null, h('p', { class: 'words' }, splice(source.text, spans)), h('p', { class: 'meta' }, h('b', null, source.id), showDate(source.date), h('span', null, source.domain)));
}

const evidence = (cited, checked) => h('div', { class: 'evidence' }, h('h3', null, 'Your words'),
  cited.length ? cited.map(source => sourcePassage(source, checked.quotes)) : h('p', { class: 'hint' }, 'No episodes cited.'));

// The opening screen shows the real check on the fictional example, not a picture of it.
function demonstration() {
  const run = snapshotRun(example.corpus, importReply(example.reply, example.corpus, DEFAULT_CONFIG));
  const checked = quoteCheck(run).answers.find(item => item.quotes.some(quote => quote.status === 'missing'));
  const answer = run.report.answers.find(item => item.id === checked.question_id);
  return h('section', { class: 'answer', 'aria-label': 'Fictional example of a checked reply' }, h('div', { class: 'columns' },
    h('div', { class: 'stack' }, h('h2', null, CATALOG[answer.id - 1].text), h('p', { class: 'conclusion' }, prose(checked, 'conclusion', answer.conclusion)),
      h('p', { class: 'hint' }, 'A fictional reply. The assistant invented one quotation, and the check marked it.')),
    evidence(run.corpus.sources.filter(source => answer.evidence.includes(source.id)), { quotes: checked.quotes.filter(item => item.field === 'conclusion') })));
}

function answerCard(answer, checked) {
  const { run, review } = state;
  const decision = review.decisions.find(item => item.question_id === answer.id);
  const cited = run.corpus.sources.filter(source => answer.evidence.includes(source.id));
  const text = (name, value) => prose(checked, name, value);
  const unsupported = answer.status === 'insufficient evidence';
  const hint = h('p', { class: 'hint', role: 'status' });
  const showGaps = () => {
    const unread = answer.evidence.filter(id => !decision.checked_sources.includes(id));
    const gaps = decision.decision === 'accept' ? [unread.length && `read ${unread.join(', ')}`, !decision.counterevidence_checked && 'consider the counterevidence', !decision.note.trim() && 'write why'].filter(Boolean)
      : decision.decision !== 'pending' && !decision.note.trim() ? ['write why'] : [];
    hint.textContent = gaps.length ? `To finish this decision: ${gaps.join(', ')}.` : '';
  };
  const update = change => { Object.assign(decision, change); changed('review'); showGaps(); };
  const box = (label, on, onchange) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: on, onchange: event => onchange(event.target.checked) }), label);
  const name = `decision-${answer.id}`;
  const card = h('article', { class: 'answer', id: `answer-${answer.id}` },
    h('h2', null, CATALOG[answer.id - 1].text),
    h('div', { class: 'columns' },
      h('div', { class: 'stack' },
        h('p', { class: 'conclusion' }, unsupported ? 'The assistant found insufficient evidence to answer.' : text('conclusion', answer.conclusion)),
        h('p', { class: 'hint' }, `${answer.status[0].toUpperCase()}${answer.status.slice(1)}, confidence ${answer.confidence} of 10 by the assistant's own judgment.`),
        h('dl', { class: 'pair' },
          h('dt', null, 'Counterevidence'), h('dd', null, text('counterevidence', answer.counterevidence)),
          h('dt', null, 'Another explanation'), h('dd', null, text('alternative', answer.alternative)),
          !unsupported && [h('dt', null, 'Something to try'), h('dd', null, text('step', answer.action.step)), h('dd', { class: 'hint' }, 'Check: ', text('check', answer.action.check)), h('dd', { class: 'hint' }, 'Stop: ', text('stop', answer.action.stop))]),
        checked.unknown_ids.length > 0 && h('p', { class: 'flag' }, `Mentions ${checked.unknown_ids.join(', ')}, which you did not supply.`),
        checked.uncited_ids.length > 0 && h('p', { class: 'hint' }, `Mentions ${checked.uncited_ids.join(', ')} without listing it as evidence.`)),
      evidence(cited, checked)),
    h('fieldset', { class: 'decide divided' }, h('legend', { hidden: true }, 'Your decision'),
      h('h3', { 'aria-hidden': 'true' }, 'Your decision'),
      h('div', { class: 'choices' }, Object.entries({ accept: 'Accept', revise: 'Needs revision', reject: 'Reject', defer: 'Decide later' }).map(([value, label]) =>
        h('label', { class: 'check' }, h('input', { type: 'radio', name, value, checked: decision.decision === value, onchange: () => update({ decision: value }) }), label))),
      h('div', { class: 'choices' },
        cited.map(source => box(`I read ${source.id}`, decision.checked_sources.includes(source.id), on => update({ checked_sources: run.corpus.sources.map(item => item.id).filter(id => id === source.id ? on : decision.checked_sources.includes(id)) }))),
        box('I considered the counterevidence', decision.counterevidence_checked, on => update({ counterevidence_checked: on }))),
      h('div', { class: 'field' }, h('label', { for: `why-${answer.id}` }, 'Why'), h('input', { type: 'text', id: `why-${answer.id}`, maxlength: 2000, value: decision.note, autocomplete: 'off', oninput: event => update({ note: removeHiddenFormatting(event.target.value) }) })),
      hint));
  showGaps();
  return card;
}

function verdict(counts) {
  const total = counts.found + counts.uncited + counts.missing + counts.fragments;
  if (!total) return 'The reply quotes nothing long enough to check. Compare its paraphrases with your episodes yourself.';
  const parts = [`${counts.found} of ${plural(total, 'quotation')} ${counts.found === 1 ? 'matches' : 'match'} the episodes cited for them.`];
  if (counts.missing) parts.push(`${counts.missing} ${counts.missing === 1 ? 'is' : 'are'} not in your episodes.`);
  if (counts.uncited) parts.push(`${counts.uncited} ${counts.uncited === 1 ? 'comes' : 'come'} from an episode the answer did not cite.`);
  if (counts.fragments) parts.push(`${counts.fragments} ${counts.fragments === 1 ? 'is' : 'are'} cut into pieces too short to check.`);
  return parts.join(' ');
}

function reviewView() {
  if (!state.run) return replyForm();
  const check = quoteCheck(state.run), request = correctionRequest(check);
  const guarded = action => () => {
    try { validateReview(state.run, state.review); action(); }
    catch (error) { say(error.message + '.'); }
  };
  return [
    heading('Review the reply', null, h('p', { class: 'verdict' }, verdict(check.counts))),
    state.basis !== currentBasis() && h('div', { class: 'error' }, h('p', null, 'Your episodes, questions or hidden names changed after this check. The answers below still show the earlier version.')),
    h('div', { class: 'row no-print' },
      request && button('Copy correction request', () => copy(request, 'Correction request copied. Paste it into the same chat.'), 'primary'),
      button('Check another reply', () => {
        if ((state.dirty.has('run') || state.dirty.has('review')) && !confirmed('replace', 'This clears a reply or decisions you have not saved.')) return;
        state.dirty.delete('run'); state.dirty.delete('review'); state.run = null; state.review = null; state.reply = ''; draw(); byId('f-assistant-reply').focus();
      })),
    ...state.run.report.answers.map((answer, index) => answerCard(answer, check.answers[index])),
    h('section', { class: 'panel no-print' }, h('h2', null, 'Keep your work'),
      h('p', { class: 'hint' }, 'The run file holds your episodes and the reply. The review file holds your decisions. Open both here later, or use them with the command line.'),
      h('div', { class: 'row' },
        button('Save run', () => saveJSON('run.json', state.run, ['run'])),
        button('Save review', guarded(() => saveJSON('review.json', state.review, ['review']))),
        button('Save accepted answers', guarded(() => save('accepted.md', exportAccepted(state.run, state.review)))),
        button('Print', () => print(), 'quiet')))
  ];
}

const VIEWS = { episodes: episodesView, questions: questionsView, names: namesView, packet: packetView, review: reviewView };

/* Files */
function loadExample() {
  if (hasUnsaved() && !confirmed('example', 'The example replaces what you have written.')) return;
  state = { ...freshState(), sources: structuredClone(example.corpus.sources), isExample: true };
  go('episodes');
}

function startOver() {
  if (hasUnsaved() && !confirmed('reset', 'This clears everything on the page.')) return;
  state = freshState();
  go('episodes');
}

async function openFile(file) {
  if (file.size > MAX_BYTES) throw new Error('Files can be at most 1 MiB');
  const value = parseJSON(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()));
  if (object(value) && Object.hasOwn(value, 'sources')) {
    if (state.isExample && hasUnsaved()) throw new Error('Start over before opening your own file, because it replaces the example and what you added to it');
    if (state.isExample) state = freshState();
    const merging = state.sources.length > 0;
    state.sources = (merging ? combineCorpora({ version: 1, sources: state.sources }, value) : validateCorpus(value)).sources;
    if (merging) changed();
    go('episodes');
    return `${plural(value.sources.length, 'episode')} opened.`;
  }
  if (object(value) && Object.hasOwn(value, 'report')) {
    if (hasUnsaved()) throw new Error('Save your work or start over before opening a run, because it replaces this page');
    const run = selectedRun(value), { ids } = configure(run.corpus, run.config);
    state = { ...freshState(), sources: structuredClone(run.corpus.sources), chosen: new Set(ids) };
    setRun(run);
    go('review');
    return 'Run opened.';
  }
  if (object(value) && Object.hasOwn(value, 'decisions')) {
    if (!state.run) throw new Error('Open the run file first, then its review');
    if (state.dirty.has('review')) throw new Error('Save your review first, because opening another one replaces your decisions');
    state.review = structuredClone(validateReview(state.run, value));
    go('review');
    return 'Review opened.';
  }
  throw new Error('This is not a corpus, run or review file');
}

byId('open-file').addEventListener('click', () => byId('file').click());
byId('file').addEventListener('change', async event => {
  const [file] = event.target.files;
  if (!file) return;
  try { say(await openFile(file)); }
  catch (error) { say((error instanceof TypeError ? 'The file is not valid UTF-8 text' : error.message) + '.'); }
  event.target.value = '';
});

const isDark = () => (document.documentElement.dataset.theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
const labelTheme = () => { byId('theme').textContent = isDark() ? 'Light theme' : 'Dark theme'; };
byId('theme').addEventListener('click', () => { document.documentElement.dataset.theme = isDark() ? 'light' : 'dark'; labelTheme(); });
addEventListener('beforeunload', event => { if (hasUnsaved()) event.preventDefault(); });
labelTheme();
draw();
