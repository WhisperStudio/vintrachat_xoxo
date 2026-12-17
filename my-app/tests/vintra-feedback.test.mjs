import test from 'node:test'
import assert from 'node:assert/strict'
import {
  VintraFeedbackValidationError,
  validateVintraFeedbackSubmission,
} from '../src/lib/vintra-feedback.mjs'

test('feedback submission trims text and requires a valid score only for reviews', () => {
  assert.deepEqual(
    validateVintraFeedbackSubmission({ category: 'review', message: '  Great support!  ', rating: 5 }),
    { category: 'review', message: 'Great support!', rating: 5 },
  )
  assert.deepEqual(
    validateVintraFeedbackSubmission({ category: 'feature', message: ' Add keyboard navigation ' }),
    { category: 'feature', message: 'Add keyboard navigation' },
  )
})

test('feedback validation rejects missing review scores, blank text, and unknown categories', () => {
  for (const submission of [
    { category: 'review', message: 'Helpful' },
    { category: 'comment', message: '   ' },
    { category: 'support', message: 'Unexpected category' },
  ]) {
    assert.throws(() => validateVintraFeedbackSubmission(submission), VintraFeedbackValidationError)
  }
})

test('feedback validation caps message length', () => {
  assert.throws(
    () => validateVintraFeedbackSubmission({ category: 'bug', message: 'x'.repeat(3001) }),
    /1–3000 tegn/,
  )
})
