'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { FiRefreshCw, FiStar } from 'react-icons/fi'
import { useAuth } from '@/context/AuthContext'
import { useVintraLanguage } from '@/lib/i18n'
import { VINTRA_FEEDBACK_CATEGORIES } from '@/lib/vintra-feedback.mjs'
import type { VintraFeedback, VintraFeedbackCategory } from '@/types/database'
import './vintra-feedback.css'

const categoryLabels = {
  no: {
    review: 'Anmeldelse',
    comment: 'Generell tilbakemelding',
    bug: 'Rapporter en feil',
    feature: 'Forslag til funksjon',
    irritation: 'Noe som irriterer meg',
    other: 'Annet',
  },
  en: {
    review: 'Review',
    comment: 'General feedback',
    bug: 'Report a bug',
    feature: 'Feature suggestion',
    irritation: 'Something that frustrates me',
    other: 'Other',
  },
} satisfies Record<'no' | 'en', Record<VintraFeedbackCategory, string>>

function formatDate(value: string, language: string) {
  if (!value) return language === 'no' ? 'Ukjent dato' : 'Unknown date'
  return new Intl.DateTimeFormat(language === 'no' ? 'nb-NO' : 'en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

export default function VintraFeedbackPanel({ isVintraAdmin }: { isVintraAdmin: boolean }) {
  const { firebaseUser } = useAuth()
  const { language } = useVintraLanguage()
  const no = language === 'no'
  const [category, setCategory] = useState<VintraFeedbackCategory>('review')
  const [rating, setRating] = useState(0)
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [success, setSuccess] = useState('')
  const [feedback, setFeedback] = useState<VintraFeedback[]>([])
  const [loadingInbox, setLoadingInbox] = useState(false)
  const [inboxError, setInboxError] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  const loadInbox = useCallback(async () => {
    if (!isVintraAdmin || !firebaseUser) return
    setLoadingInbox(true)
    setInboxError('')
    try {
      const response = await fetch('/api/vintra-admin/feedback', {
        headers: { Authorization: `Bearer ${await firebaseUser.getIdToken()}` },
        cache: 'no-store',
      })
      const result = await response.json() as { feedback?: VintraFeedback[]; error?: string }
      if (!response.ok) throw new Error(result.error || 'Could not load feedback.')
      setFeedback(result.feedback || [])
    } catch (error) {
      setInboxError(error instanceof Error ? error.message : 'Could not load feedback.')
    } finally {
      setLoadingInbox(false)
    }
  }, [firebaseUser, isVintraAdmin])

  useEffect(() => {
    void loadInbox()
  }, [loadInbox])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!firebaseUser) {
      setSubmitError(no ? 'Logg inn på nytt før du sender.' : 'Please sign in again before submitting.')
      return
    }

    setSubmitting(true)
    setSubmitError('')
    setSuccess('')
    try {
      const response = await fetch('/api/vintra-feedback', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${await firebaseUser.getIdToken()}`,
        },
        body: JSON.stringify({ category, message, ...(category === 'review' ? { rating } : {}) }),
      })
      const result = await response.json() as { error?: string }
      if (!response.ok) throw new Error(result.error || (no ? 'Kunne ikke sende tilbakemeldingen.' : 'Could not submit feedback.'))

      setMessage('')
      setRating(0)
      setSuccess(no ? 'Takk! Tilbakemeldingen er sendt til Vintra.' : 'Thanks! Your feedback has been sent to Vintra.')
      if (isVintraAdmin) await loadInbox()
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : (no ? 'Kunne ikke sende tilbakemeldingen.' : 'Could not submit feedback.'))
    } finally {
      setSubmitting(false)
    }
  }

  async function refreshInbox() {
    setRefreshing(true)
    await loadInbox()
    setRefreshing(false)
  }

  return (
    <div className="vintraFeedbackSections">
      <section className="infoCard adminDataCard vintraFeedbackCard">
        <div className="adminSectionHeader">
          <div>
            <h2>{no ? 'Tilbakemelding til Vintra Nordic' : 'Feedback to Vintra Nordic'}</h2>
            <p>{no ? 'Anmeld opplevelsen din, rapporter en feil, foreslå en funksjon eller send en kommentar.' : 'Review your experience, report a bug, suggest a feature or send a comment.'}</p>
          </div>
        </div>
        <details className="vintraFeedbackDetails">
          <summary>{no ? 'Skriv anmeldelse eller tilbakemelding' : 'Write a review or feedback'}</summary>
          <form onSubmit={submit}>
            <label>
              <span>{no ? 'Hva gjelder det?' : 'What is this about?'}</span>
              <select value={category} onChange={(event) => {
                setCategory(event.target.value as VintraFeedbackCategory)
                setRating(0)
                setSubmitError('')
              }}>
                {VINTRA_FEEDBACK_CATEGORIES.map((item) => {
                  const value = item as VintraFeedbackCategory
                  return <option key={value} value={value}>{categoryLabels[no ? 'no' : 'en'][value]}</option>
                })}
              </select>
            </label>
            {category === 'review' && (
              <fieldset className="vintraFeedbackRating">
                <legend>{no ? 'Vurder opplevelsen din' : 'Rate your experience'}</legend>
                {Array.from({ length: 5 }, (_, index) => {
                  const value = index + 1
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-label={no ? `${value} av 5 stjerner` : `${value} out of 5 stars`}
                      aria-pressed={rating === value}
                      onClick={() => setRating(value)}
                    >
                      <FiStar aria-hidden="true" className={value <= rating ? 'isSelected' : ''} />
                    </button>
                  )
                })}
              </fieldset>
            )}
            <label>
              <span>{no ? 'Melding' : 'Message'}</span>
              <textarea
                required
                maxLength={3000}
                rows={5}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder={no ? 'Hva fungerer bra, hva irriterer deg, eller hva bør vi forbedre?' : 'What works well, what frustrates you, or what should we improve?'}
              />
            </label>
            <div className="vintraFeedbackFormFooter">
              <span>{no ? `${message.length}/3000 tegn` : `${message.length}/3000 characters`}</span>
              <button type="submit" disabled={submitting || (category === 'review' && rating === 0)}>
                {submitting ? (no ? 'Sender…' : 'Sending…') : (no ? 'Send tilbakemelding' : 'Send feedback')}
              </button>
            </div>
            {submitError && <p className="vintraFeedbackError" role="alert">{submitError}</p>}
          </form>
        </details>
        {success && <p className="vintraFeedbackSuccess" role="status">{success}</p>}
      </section>

      {isVintraAdmin && (
        <section className="infoCard adminDataCard vintraFeedbackInbox">
          <div className="adminSectionHeader">
            <div>
              <h2>{no ? 'Tilbakemeldinger fra brukere' : 'User feedback'}</h2>
              <p>{no ? 'Private innsendelser om Vintra, synlige bare for Vintra-admin.' : 'Private submissions about Vintra, visible only to Vintra admins.'}</p>
            </div>
            <button type="button" onClick={() => void refreshInbox()} disabled={refreshing}>
              <FiRefreshCw aria-hidden="true" /> {refreshing ? (no ? 'Oppdaterer…' : 'Refreshing…') : (no ? 'Oppdater' : 'Refresh')}
            </button>
          </div>
          {loadingInbox && feedback.length === 0 ? <p>{no ? 'Henter tilbakemeldinger…' : 'Loading feedback…'}</p> : null}
          {inboxError && <p className="vintraFeedbackError" role="alert">{inboxError}</p>}
          {!loadingInbox && !inboxError && feedback.length === 0 && (
            <p>{no ? 'Ingen tilbakemeldinger fra brukere ennå.' : 'No user feedback yet.'}</p>
          )}
          {feedback.length > 0 && (
            <div className="vintraFeedbackInboxList">
              {feedback.map((entry) => (
                <article key={entry.id} className="vintraFeedbackEntry">
                  <div className="vintraFeedbackEntryHeader">
                    <strong>{categoryLabels[no ? 'no' : 'en'][entry.category] || entry.category}</strong>
                    <time dateTime={entry.createdAt}>{formatDate(entry.createdAt, language)}</time>
                  </div>
                  {entry.rating ? (
                    <div className="vintraFeedbackEntryRating" aria-label={no ? `${entry.rating} av 5 stjerner` : `${entry.rating} out of 5 stars`}>
                      {Array.from({ length: 5 }, (_, index) => <FiStar key={index} className={index < entry.rating! ? 'isSelected' : ''} />)}
                    </div>
                  ) : null}
                  <p>{entry.message}</p>
                  <div className="vintraFeedbackEntryMeta">
                    <span>{entry.userName || entry.userEmail || entry.userId}</span>
                    {entry.userEmail && entry.userName && <span>{entry.userEmail}</span>}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  )
}
