'use client'

import { useMemo, useState } from 'react'
import { FiMessageSquare, FiStar, FiUser } from 'react-icons/fi'
import { adminFeedbackI18n, useVintraLanguage } from '@/lib/i18n'
import type { useReviewInbox, ReviewSource } from './use-review-inbox'
import VintraFeedbackPanel from './VintraFeedbackPanel'
import './admin-components.css'
import './vintra-feedback.css'

export default function AdminFeedbackPanel({ selectedWidgetKey = '', showReviews = true, vintraAccess = false, inbox, source, onSourceChange }: {
  selectedWidgetKey?: string; showReviews?: boolean; vintraAccess?: boolean;
  inbox: ReturnType<typeof useReviewInbox>; source: ReviewSource; onSourceChange: (source: ReviewSource) => void;
}) {
  const { language } = useVintraLanguage()
  const no = language === 'no'
  const text = adminFeedbackI18n[language]
  const [readError, setReadError] = useState('')
  const entries = inbox.widgetEntries
  const summary = useMemo(() => ({ count: entries.length, average: entries.length ? entries.reduce((sum, entry) => sum + entry.rating, 0) / entries.length : 0 }), [entries])
  const platform = vintraAccess && source === 'platform'
  const seen = async (target: ReviewSource, id: string) => {
    setReadError('')
    try { await inbox.markSeen(target, [id]) } catch (e) { setReadError(e instanceof Error ? e.message : (no ? 'Kunne ikke markere som lest.' : 'Could not mark as read.')) }
  }
  return <div className="reviewInbox">
    <div className="adminSectionHeader"><div><h1>{text.title}</h1><p>{no ? 'Nye innsendelser er merket til noen på teamet åpner dem.' : 'New submissions stay marked until someone on your team opens them.'}</p></div></div>
    {vintraAccess && <div className="reviewSourceTabs" role="group" aria-label={no ? 'Kilde for anmeldelser' : 'Review source'}>
      <button type="button" aria-pressed={!platform} onClick={() => onSourceChange('widget')}><FiMessageSquare/>{no ? 'Fra chatbot' : 'From chatbot'}{inbox.widgetUnread > 0 && <span className="feedbackNewBadge">{inbox.widgetUnread}</span>}</button>
      <button type="button" aria-pressed={platform} onClick={() => onSourceChange('platform')}><FiUser/>{no ? 'Fra våre kunder' : 'From our customers'}{inbox.platformUnread > 0 && <span className="feedbackNewBadge">{inbox.platformUnread}</span>}</button>
    </div>}
    {readError && <p className="vintraFeedbackError" role="alert">{readError}</p>}
    {platform ? <VintraFeedbackPanel feedback={inbox.platformEntries} loading={inbox.platformLoading} error={inbox.platformError} onSeen={id => void seen('platform', id)}/> : !showReviews ? <section className="infoCard adminDataCard"><h2>{no ? 'Anmeldelser fra chatboten er slått av' : 'Chatbot reviews are turned off'}</h2><p>{no ? 'Slå på Anmeldelser under Chatbot og design → Funksjoner for å ta imot vurderinger og varsler.' : 'Enable Reviews under Chatbot and design → Features to receive ratings and notifications.'}</p></section> : <section className="infoCard adminDataCard adminFeedbackPanel">
      {inbox.widgetError && <p className="vintraFeedbackError" role="alert">{inbox.widgetError}</p>}
      {inbox.widgetLoading && <p role="status">{text.loading}</p>}
      <section className="adminFeedbackSummary"><div className="adminFeedbackSummaryScore"><strong>{summary.average.toFixed(1)}</strong><span>{text.averageRating}</span></div><div className="adminFeedbackSummaryMeta"><div><FiStar/><strong>{summary.count}</strong><span>{text.totalEntries}</span></div><div><FiMessageSquare/><strong>{summary.count ? `${Math.round((summary.average / 5) * 100)}%` : "0%"}</strong><span>{text.positiveSentiment}</span></div></div></section>
      {selectedWidgetKey && <p className="adminDataHint">{text.showingWidget} <strong>{selectedWidgetKey}</strong></p>}
      <div className="adminFeedbackList">{!inbox.widgetLoading && !inbox.widgetError && !entries.length && <p>{text.empty}</p>}{entries.map(entry => <details key={entry.id} className="vintraFeedbackEntry" data-unread={!entry.seenAt} onToggle={event => { if (event.currentTarget.open && !entry.seenAt) void seen('widget', entry.id) }}>
        <summary><FiStar aria-hidden="true"/><span><strong>{entry.visitorName || text.anonymousVisitor}</strong><small>{entry.rating} / 5</small></span><time>{entry.createdAt ? new Intl.DateTimeFormat(no ? 'nb-NO' : 'en', { dateStyle: 'medium', timeStyle: 'short' }).format(entry.createdAt) : text.unknown}</time>{!entry.seenAt && <b className="feedbackNewBadge">{no ? 'Ny' : 'New'}</b>}</summary>
        <div className="vintraFeedbackEntryBody"><div className="vintraFeedbackEntryRating" aria-label={`${entry.rating} / 5`}>{[1, 2, 3, 4, 5].map(value => <FiStar key={value} className={value <= entry.rating ? 'isSelected' : ''}/>)}</div><p>{entry.text}</p><div className="vintraFeedbackEntryMeta"><span>{entry.pageTitle || text.website}</span><span>{entry.countryCode || 'XX'}</span></div>{!entry.seenAt && <button type="button" className="feedbackReadButton" onClick={() => void seen('widget', entry.id)}>{no ? 'Marker som lest' : 'Mark as read'}</button>}</div>
      </details>)}</div>
    </section>}
  </div>
}
