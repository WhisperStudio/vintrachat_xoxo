'use client'

import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { FiArrowLeft, FiCheckCircle, FiStar, FiX } from 'react-icons/fi'
import { useAuth } from '@/context/AuthContext'
import { useVintraLanguage } from '@/lib/i18n'
import { FEEDBACK_OPTIONS, type FeedbackCategory } from './feedback-options'
import './vintra-feedback.css'

export default function VintraFeedbackDialog({ onClose }: { onClose: () => void }) {
  const { firebaseUser, dbUser } = useAuth()
  const { language } = useVintraLanguage()
  const no = language === 'no'
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const [category, setCategory] = useState<FeedbackCategory | null>(null)
  const [rating, setRating] = useState(0)
  const [severity, setSeverity] = useState(0)
  const [message, setMessage] = useState('')
  const [contactName, setContactName] = useState(dbUser?.displayName || firebaseUser?.displayName || '')
  const [contactEmail, setContactEmail] = useState(dbUser?.email || firebaseUser?.email || '')
  const [contactPhone, setContactPhone] = useState(firebaseUser?.phoneNumber || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const option = FEEDBACK_OPTIONS.find(item => item.id === category)
  const isIssue = category === 'bug' || category === 'feature'

  useEffect(() => { dialog.current?.showModal() }, [])
  useEffect(() => { if (category || sent) heading.current?.focus() }, [category, sent])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!firebaseUser || !category || busy) return
    setBusy(true); setError('')
    try {
      const response = await fetch('/api/vintra-feedback', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await firebaseUser.getIdToken()}` },
        body: JSON.stringify({ category, message, contactName, contactEmail, contactPhone, ...(isIssue ? { severity } : { rating }) }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || (no ? 'Kunne ikke sende. Prøv igjen.' : 'Could not send. Please try again.'))
      setSent(true)
    } catch (e) { setError(e instanceof Error ? e.message : (no ? 'Kunne ikke sende.' : 'Could not send.')) }
    finally { setBusy(false) }
  }

  return <dialog ref={dialog} className="vintraFeedbackDialog" aria-labelledby={id} onClose={onClose} onCancel={event => { if (busy) event.preventDefault() }}>
    <header className="vintraFeedbackDialogHeader">
      {category && !sent && <button type="button" className="feedbackIconButton" disabled={busy} onClick={() => { setCategory(null); setError('') }} aria-label={no ? 'Tilbake til kategorier' : 'Back to categories'}><FiArrowLeft/></button>}
      <div><small>VINTRA NORDIC</small><h2 id={id} ref={heading} tabIndex={-1}>{sent ? (no ? 'Takk for innspillet!' : 'Thanks for your feedback!') : option ? (no ? option.no : option.en) : (no ? 'Hva vil du dele med oss?' : 'What would you like to share?')}</h2></div>
      <button type="button" className="feedbackIconButton" disabled={busy} onClick={() => dialog.current?.close()} aria-label={no ? 'Lukk' : 'Close'}><FiX/></button>
    </header>
    {sent ? <div className="vintraFeedbackThanks" role="status"><FiCheckCircle/><p>{no ? 'Tilbakemeldingen ligger nå hos Vintra-teamet. Vi bruker innspillene til å gjøre tjenesten bedre.' : 'Your feedback is now with the Vintra team. Your input helps us improve the service.'}</p><button type="button" className="feedbackPrimary" onClick={() => dialog.current?.close()}>{no ? 'Ferdig' : 'Done'}</button></div> : !category ? <div className="vintraFeedbackCategories">{FEEDBACK_OPTIONS.map(item => <button type="button" key={item.id} onClick={() => { setCategory(item.id); setRating(0); setSeverity(0) }}><item.icon aria-hidden="true"/><span><strong>{no ? item.no : item.en}</strong><small>{no ? item.descriptionNo : item.descriptionEn}</small></span></button>)}</div> : <form className="vintraFeedbackForm" onSubmit={submit} aria-busy={busy}>
      <fieldset className={isIssue ? 'vintraFeedbackSeverity' : 'vintraFeedbackRating'} disabled={busy}>
        <legend>{isIssue ? category === 'bug' ? (no ? 'Hvor alvorlig er problemet?' : 'How severe is the issue?') : (no ? 'Hvor viktig er funksjonen for deg?' : 'How important is this feature to you?') : (no ? 'Hvordan er opplevelsen din?' : 'How is your experience?')}</legend>
        <div className="vintraFeedbackScoreButtons">{[1, 2, 3, 4, 5].map(value => <button key={value} type="button" aria-pressed={(isIssue ? severity : rating) === value} aria-label={isIssue ? `${value} / 5` : no ? `${value} av 5 stjerner` : `${value} out of 5 stars`} onClick={() => isIssue ? setSeverity(value) : setRating(value)}>{isIssue ? value : <FiStar className={value <= rating ? 'isSelected' : ''}/>}</button>)}</div>
        {isIssue && <div className="vintraFeedbackScaleLabels"><span>{category === 'bug' ? (no ? 'Liten ulempe' : 'Minor inconvenience') : (no ? 'Kjekt å ha' : 'Nice to have')}</span><span>{category === 'bug' ? (no ? 'Stopper arbeidet' : 'Blocks my work') : (no ? 'Helt avgjørende' : 'Essential')}</span></div>}
      </fieldset>
      <label><span>{no ? 'Kommentar' : 'Comment'}</span><textarea required rows={4} maxLength={3000} value={message} disabled={busy} onChange={event => setMessage(event.target.value)} placeholder={no ? 'Fortell litt mer. Hva skjedde, eller hva ønsker du deg?' : 'Tell us more. What happened, or what would you like?'}/></label>
      <fieldset className="vintraFeedbackContact" disabled={busy}><legend>{no ? 'Kontaktinformasjon' : 'Contact details'}</legend>
        <label><span>{no ? 'Navn' : 'Name'}</span><input required autoComplete="name" maxLength={120} value={contactName} onChange={event => setContactName(event.target.value)}/></label>
        <label><span>{no ? 'E-post' : 'Email'}</span><input required type="email" autoComplete="email" maxLength={254} value={contactEmail} onChange={event => setContactEmail(event.target.value)}/></label>
        <label><span>{no ? 'Telefon (valgfritt)' : 'Phone (optional)'}</span><input type="tel" autoComplete="tel" maxLength={40} value={contactPhone} onChange={event => setContactPhone(event.target.value)}/></label>
      </fieldset>
      <p className="vintraFeedbackPrivacy">{no ? 'Sendes privat til Vintra-teamet. Vi bruker kontaktinformasjonen hvis vi trenger å følge opp.' : 'Sent privately to the Vintra team. We use your contact details if we need to follow up.'}</p>
      {error && <p className="vintraFeedbackError" role="alert">{error}</p>}
      <button type="submit" className="feedbackPrimary" disabled={busy || !(isIssue ? severity : rating)}>{busy ? (no ? 'Sender…' : 'Sending…') : (no ? 'Send tilbakemelding' : 'Send feedback')}</button>
    </form>}
  </dialog>
}
