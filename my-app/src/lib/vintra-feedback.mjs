export const VINTRA_FEEDBACK_CATEGORIES = Object.freeze(['review', 'bug', 'feature', 'other'])

export class VintraFeedbackValidationError extends Error {
  constructor(message) { super(message); this.name = 'VintraFeedbackValidationError' }
}

/** @param {unknown} value */
export function normalizeFeedbackCategory(value) {
  return VINTRA_FEEDBACK_CATEGORIES.includes(value) ? value : 'other'
}

/** @param {unknown} value */
export function validateVintraFeedbackSubmission(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new VintraFeedbackValidationError('Ugyldig tilbakemelding.')
  const input = /** @type {Record<string, unknown>} */ (value)
  const category = input.category
  const message = typeof input.message === 'string' ? input.message.trim() : ''
  if (!VINTRA_FEEDBACK_CATEGORIES.includes(category)) throw new VintraFeedbackValidationError('Velg en gyldig kategori.')
  if (!message || message.length > 3000) throw new VintraFeedbackValidationError('Skriv en melding på 1–3000 tegn.')
  const scored = category === 'review' || category === 'other'
  const score = scored ? input.rating : input.severity
  if (!Number.isInteger(score) || Number(score) < 1 || Number(score) > 5) {
    throw new VintraFeedbackValidationError(scored ? 'Velg en vurdering fra 1 til 5 stjerner.' : 'Velg et nivå fra 1 til 5.')
  }
  const contactName = typeof input.contactName === 'string' ? input.contactName.trim() : ''
  const contactEmail = typeof input.contactEmail === 'string' ? input.contactEmail.trim() : ''
  const contactPhone = typeof input.contactPhone === 'string' ? input.contactPhone.trim() : ''
  if (contactName.length > 120 || contactEmail.length > 254 || contactPhone.length > 40) throw new VintraFeedbackValidationError('Kontaktinformasjonen er for lang.')
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) throw new VintraFeedbackValidationError('Skriv en gyldig e-postadresse.')
  return { category, message, ...(scored ? { rating: Number(score) } : { severity: Number(score) }), contactName, contactEmail, contactPhone }
}
