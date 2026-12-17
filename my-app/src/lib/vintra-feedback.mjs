export const VINTRA_FEEDBACK_CATEGORIES = Object.freeze([
  'review',
  'comment',
  'bug',
  'feature',
  'irritation',
  'other',
])

export class VintraFeedbackValidationError extends Error {
  constructor(message) {
    super(message)
    this.name = 'VintraFeedbackValidationError'
  }
}

/**
 * @typedef {'review' | 'comment' | 'bug' | 'feature' | 'irritation' | 'other'} VintraFeedbackCategory
 * @typedef {{ category: VintraFeedbackCategory, message: string, rating?: number }} VintraFeedbackSubmission
 */

/**
 * @param {unknown} value
 * @returns {VintraFeedbackSubmission}
 */
export function validateVintraFeedbackSubmission(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new VintraFeedbackValidationError('Ugyldig tilbakemelding.')
  }

  const input = /** @type {Record<string, unknown>} */ (value)
  const category = input.category
  const message = typeof input.message === 'string' ? input.message.trim() : ''
  if (!VINTRA_FEEDBACK_CATEGORIES.includes(category)) {
    throw new VintraFeedbackValidationError('Velg en gyldig kategori.')
  }
  if (!message || message.length > 3000) {
    throw new VintraFeedbackValidationError('Skriv en melding på 1–3000 tegn.')
  }
  if (category === 'review') {
    if (!Number.isInteger(input.rating) || Number(input.rating) < 1 || Number(input.rating) > 5) {
      throw new VintraFeedbackValidationError('Velg en vurdering fra 1 til 5 stjerner.')
    }
    return { category, message, rating: Number(input.rating) }
  }

  return { category, message }
}
