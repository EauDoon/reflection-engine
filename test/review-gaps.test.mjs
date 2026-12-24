import { existsSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { scenario } from '../support/cli.mjs';
import { exampleRun } from '../support/run.mjs';
import { reviewPlan } from '../lib/review.mjs';

test('review gaps track unfinished checks without converting them into acceptance', () => scenario(({ put, path, get, run }) => {
  const input = exampleRun(), review = reviewPlan(input);
  put('run.json', input); put('review.json', review);
  run(['review-gaps', path('run.json'), path('review.json'), path('gaps.json')]);
  assert.deepEqual(get('gaps.json').answers[0], { question_id: 4, decision: 'pending', unchecked_cited_sources: ['S1', 'S2'], counterevidence_unchecked: true, decision_needed: true, revision_needed: false });
  Object.assign(review.decisions[0], { decision: 'revise', note: 'Conclusion needs narrowing.', checked_sources: ['S1'], counterevidence_checked: true });
  put('review2.json', review);
  run(['review-gaps', path('run.json'), path('review2.json'), path('gaps2.json')]);
  assert.deepEqual(get('gaps2.json').answers[0].unchecked_cited_sources, ['S2']);
  assert.equal(get('gaps2.json').answers[0].revision_needed, true);
  assert.equal(get('review2.json').decisions[0].decision, 'revise');
  review.run_digest = '0'.repeat(64); put('stale.json', review);
  run(['review-gaps', path('run.json'), path('stale.json'), path('bad.json')], 1);
}));

test('review copies compare by question and preserve independent edits without combining checks', () =>
  scenario(({ put, get, run, path }) => {
    const input = exampleRun();
    input.config.questions.push(5);
    input.report.answers.push({ ...input.report.answers[0], id:5 });
    const file = put('run.json', input), base = reviewPlan(input);
    const left = structuredClone(base), right = structuredClone(base);
    Object.assign(left.decisions[0], { decision:'revise', note:'private-left', checked_sources:['S1','S2'] });
    Object.assign(right.decisions[1], { decision:'defer', note:'private-right', counterevidence_checked:true });
    right.decisions.reverse();
    const original = put('base.json', base), first = put('left.json', left), second = put('right.json', right);
    run(['review-diff', file, first, second, path('diff.json')]);
    const diff = get('diff.json');
    assert.doesNotMatch(JSON.stringify(diff), /private-|Synthetic hypothesis/);
    assert.deepEqual(diff.changes.map(x => [x.question_id, x.before, x.after, x.checks_removed]),
      [[4, 'revise', 'pending', ['S1','S2']], [5, 'pending', 'defer', []]]);
    assert.equal(diff.changes[1].counterevidence_after, true);
    assert.equal(diff.changes[0].note_changed, true);
    const combine = (other, name, status = 0) =>
      run(['combine-reviews', file, original, first, other, path(name)], status);
    combine(second, 'combined.json');
    const expected = { ...base, decisions:[left.decisions[0], right.decisions[0]] };
    assert.deepEqual(get('combined.json'), expected);
    combine(second, 'combined.json', 1);
    assert.deepEqual(get('combined.json'), expected);
    const same = structuredClone(left);
    same.decisions[0].checked_sources.reverse();
    combine(put('same.json', same), 'same-result.json');
    assert.deepEqual(get('same-result.json'), left);
    same.decisions[0].note = 'private-conflict';
    const conflict = combine(put('conflict.json', same), 'bad.json', 1);
    assert.match(conflict.stderr, /questions 4/);
    assert.doesNotMatch(conflict.stderr, /private-/);
    assert.equal(existsSync(path('bad.json')), false);
    right.run_digest = '0'.repeat(64);
    const stale = put('stale.json', right);
    combine(stale, 'bad.json', 1);
    run(['review-diff', file, original, stale, path('bad.json')], 1);
    assert.equal(existsSync(path('bad.json')), false);
    assert.deepEqual(get('left.json'), left);
    assert.deepEqual(get('base.json'), base);
  })
);
