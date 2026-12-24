import { requireThat } from './schema.mjs';
import { validateReview } from './review.mjs';

function decisionMap(run, review) {
  return new Map(validateReview(run, review).decisions.map(row => [row.question_id, row]));
}

function sameReviewItem(a, b) {
  return a.decision === b.decision && a.note === b.note &&
    a.counterevidence_checked === b.counterevidence_checked &&
    a.checked_sources.length === b.checked_sources.length &&
    a.checked_sources.every(id => b.checked_sources.includes(id));
}

export function reviewDiff(run, before, after) {
  const old = decisionMap(run, before), current = decisionMap(run, after);
  const changes = [];
  for (const [question_id, a] of old) {
    const b = current.get(question_id);
    if (sameReviewItem(a, b)) continue;
    changes.push({
      question_id, before: a.decision, after: b.decision, note_changed: a.note !== b.note,
      checks_added: b.checked_sources.filter(id => !a.checked_sources.includes(id)),
      checks_removed: a.checked_sources.filter(id => !b.checked_sources.includes(id)),
      counterevidence_before: a.counterevidence_checked, counterevidence_after: b.counterevidence_checked
    });
  }
  return { version: 1, run_digest: before.run_digest, changes };
}

// Keep an entire human decision together. Never combine the evidence checks from two edits.
export function combineReviews(run, base, left, right) {
  const original = decisionMap(run, base), a = decisionMap(run, left), b = decisionMap(run, right);
  const conflicts = [], decisions = [];
  for (const [id, item] of original) {
    const first = a.get(id), second = b.get(id);
    if (sameReviewItem(first, item)) decisions.push(second);
    else if (sameReviewItem(second, item) || sameReviewItem(first, second)) decisions.push(first);
    else conflicts.push(id);
  }
  requireThat(!conflicts.length, 'Conflicting review edits on questions ' + conflicts.join(', ') + '. No review written.');
  return validateReview(run, { ...base, decisions });
}
