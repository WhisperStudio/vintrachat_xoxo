'use client'

import { useMemo, useState } from 'react'
import { FiStar } from 'react-icons/fi'
import { useVintraLanguage } from '@/lib/i18n'
import { normalizeFeedbackCategory } from '@/lib/vintra-feedback.mjs'
import type { VintraFeedback } from '@/types/database'
import { FEEDBACK_OPTIONS, type FeedbackCategory } from './feedback-options'
import './vintra-feedback.css'

export default function VintraFeedbackPanel({ feedback, loading, error, onSeen }: { feedback: VintraFeedback[]; loading: boolean; error: string; onSeen: (id: string) => void }) {
  const { language } = useVintraLanguage()
  const no = language === 'no'
  const [category, setCategory] = useState<FeedbackCategory | 'all'>('all')
  const visible = useMemo(() => feedback.filter(entry => category === 'all' || normalizeFeedbackCategory(entry.category) === category), [feedback, category])
  return <section className="infoCard adminDataCard vintraFeedbackInbox">
    <div className="adminSectionHeader"><div><h2>{no ? 'Fra våre kunder' : 'From our customers'}</h2><p>{no ? 'Private tilbakemeldinger sendt fra kundenes adminpanel. Åpne en innsendelse for å markere den som lest for Vintra-teamet.' : 'Private feedback from customer admin panels. Open a submission to mark it as read for the Vintra team.'}</p></div></div>
    <div className="feedbackCategoryFilters" role="group" aria-label={no ? 'Filtrer etter kategori' : 'Filter by category'}>
      <button type="button" aria-pressed={category === 'all'} onClick={() => setCategory('all')}>{no ? 'Alle' : 'All'} <span>{feedback.length}</span></button>
      {FEEDBACK_OPTIONS.map(item => <button key={item.id} type="button" aria-pressed={category === item.id} onClick={() => setCategory(item.id)}><item.icon aria-hidden="true"/>{no ? item.no : item.en}<span>{feedback.filter(entry => normalizeFeedbackCategory(entry.category) === item.id).length}</span>{feedback.some(entry => !entry.seenAt && normalizeFeedbackCategory(entry.category) === item.id) && <i className="feedbackUnreadDot" aria-label={no ? 'Uleste' : 'Unread'}/>}</button>)}
    </div>
    {error && <p className="vintraFeedbackError" role="alert">{error}</p>}
    {loading && !feedback.length && <p role="status">{no ? 'Henter tilbakemeldinger…' : 'Loading feedback…'}</p>}
    {!loading && !error && !visible.length && <p>{no ? 'Ingen tilbakemeldinger i denne kategorien ennå.' : 'No feedback in this category yet.'}</p>}
    <div className="vintraFeedbackInboxList">{visible.map(entry => {
      const option = FEEDBACK_OPTIONS.find(item => item.id === normalizeFeedbackCategory(entry.category))!
      const issue = option.id === 'bug' || option.id === 'feature'
      const date = entry.createdAt ? new Date(entry.createdAt) : null
      return <details key={entry.id} className="vintraFeedbackEntry" data-unread={!entry.seenAt} onToggle={event => { if (event.currentTarget.open && !entry.seenAt) onSeen(entry.id) }}>
        <summary><option.icon aria-hidden="true"/><span><strong>{no ? option.no : option.en}</strong><small>{entry.contactName || entry.userName || entry.userEmail}</small></span><time dateTime={entry.createdAt}>{date && Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat(no ? 'nb-NO' : 'en', { dateStyle: 'medium', timeStyle: 'short' }).format(date) : ''}</time>{!entry.seenAt && <b className="feedbackNewBadge">{no ? 'Ny' : 'New'}</b>}</summary>
        <div className="vintraFeedbackEntryBody">
          {issue ? <div className="feedbackSeverityBadge">{option.id === 'bug' ? (no ? 'Alvorlighet' : 'Severity') : (no ? 'Viktighet' : 'Importance')}: <strong>{entry.severity ? `${entry.severity} / 5` : (no ? 'Ikke oppgitt' : 'Not specified')}</strong></div> : entry.rating ? <div className="vintraFeedbackEntryRating" aria-label={`${entry.rating} / 5`}>{[1, 2, 3, 4, 5].map(value => <FiStar key={value} className={value <= entry.rating! ? 'isSelected' : ''}/>)}</div> : null}
          <p>{entry.message}</p>
          <dl className="feedbackContactDetails"><div><dt>{no ? 'Navn' : 'Name'}</dt><dd>{entry.contactName || entry.userName || '—'}</dd></div><div><dt>{no ? 'E-post' : 'Email'}</dt><dd>{entry.contactEmail || entry.userEmail || '—'}</dd></div>{entry.contactPhone && <div><dt>{no ? 'Telefon' : 'Phone'}</dt><dd>{entry.contactPhone}</dd></div>}</dl>
          {!entry.seenAt && <button type="button" className="feedbackReadButton" onClick={() => onSeen(entry.id)}>{no ? 'Marker som lest' : 'Mark as read'}</button>}
        </div>
      </details>
    })}</div>
  </section>
}
