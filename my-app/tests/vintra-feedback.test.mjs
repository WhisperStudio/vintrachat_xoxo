import test from 'node:test'
import assert from 'node:assert/strict'
import { VintraFeedbackValidationError, validateVintraFeedbackSubmission, normalizeFeedbackCategory, VINTRA_FEEDBACK_CATEGORIES } from '../src/lib/vintra-feedback.mjs'

const contact = { contactName: 'Ada', contactEmail: 'ada@example.com', contactPhone: '+47 12345678' }

test('four categories use stars for reviews and other, and severity for bugs and features', () => {
  assert.deepEqual(VINTRA_FEEDBACK_CATEGORIES, ['review', 'bug', 'feature', 'other'])
  for (const category of ['review', 'other']) {
    assert.deepEqual(validateVintraFeedbackSubmission({ category, message: '  Helpful!  ', rating: 5, severity: 3, ...contact }), { category, message: 'Helpful!', rating: 5, ...contact })
  }
  for (const category of ['bug', 'feature']) {
    assert.deepEqual(validateVintraFeedbackSubmission({ category, message: ' Keyboard navigation ', severity: 4, rating: 1, ...contact }), { category, message: 'Keyboard navigation', severity: 4, ...contact })
  }
})

test('required scores are bounded integers with the correct kind for each category', () => {
  for (const category of VINTRA_FEEDBACK_CATEGORIES) for (const score of [undefined, 0, 6, 2.5, '5', null]) {
    assert.throws(() => validateVintraFeedbackSubmission({ category, message: 'Some feedback', rating: score, severity: score }), VintraFeedbackValidationError)
  }
})

test('validates contact details, message and category, and strips supplied identity and read state', () => {
  for (const input of [null, [], { category: 'support', message: 'Test' }, { category: 'review', rating: 4, message: '  ' }, { category: 'bug', severity: 2, message: 'x'.repeat(3001) }, { category: 'review', rating: 5, message: 'Test', contactEmail: 'wrong' }, { category: 'review', rating: 5, message: 'Test', contactPhone: '1'.repeat(41) }]) assert.throws(() => validateVintraFeedbackSubmission(input), VintraFeedbackValidationError)
  const result = validateVintraFeedbackSubmission({ category: 'review', rating: 5, message: 'Great', ...contact, userId: 'forged', seenAt: 'forged', source: 'widget' })
  assert.equal(result.userId, undefined)
  assert.equal(result.seenAt, undefined)
  assert.equal(result.source, undefined)
  assert.equal(normalizeFeedbackCategory('comment'), 'other')
  assert.equal(normalizeFeedbackCategory('irritation'), 'other')
})
