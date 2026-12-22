'use client'

import { useEffect, useRef, useState } from 'react'
import { FiStar, FiX } from 'react-icons/fi'
import type { BusinessFeedback, VintraFeedback } from '@/types/database'
import type { ReviewSource } from './use-review-inbox'
import './vintra-feedback.css'

export default function ReviewAlerts({ widgetEntries, platformEntries, no, onOpen }: { widgetEntries: BusinessFeedback[]; platformEntries: VintraFeedback[]; no: boolean; onOpen: (source: ReviewSource) => void }) {
  const notified = useRef(new Set<string>())
  const [visible, setVisible] = useState<ReviewSource[]>([])
  useEffect(() => {
    for (const [source, entries] of [['widget', widgetEntries], ['platform', platformEntries]] as const) {
      const fresh = entries.filter(entry => !entry.seenAt && !notified.current.has(`${source}:${entry.id}`))
      if (fresh.length) {
        fresh.forEach(entry => notified.current.add(`${source}:${entry.id}`))
        setVisible(previous => previous.includes(source) ? previous : [...previous, source])
      }
    }
  }, [widgetEntries, platformEntries])
  return <div className="reviewAlerts" aria-live="polite">{visible.map(source => {
    const count = (source === 'widget' ? widgetEntries : platformEntries).filter(entry => !entry.seenAt).length
    if (!count) return null
    return <aside className="reviewAlert" key={source}>
      <FiStar aria-hidden="true"/><div><strong>{no ? 'Nytt under Anmeldelser' : 'New in Reviews'}</strong><p>{source === 'platform' ? (no ? `${count} uleste tilbakemeldinger fra våre kunder.` : `${count} unread customer submissions.`) : (no ? `${count} uleste anmeldelser fra chatboten.` : `${count} unread chatbot reviews.`)}</p><button type="button" onClick={() => { setVisible(previous => previous.filter(item => item !== source)); onOpen(source) }}>{no ? 'Se innsendelsene' : 'View submissions'}</button></div>
      <button type="button" className="feedbackIconButton" onClick={() => setVisible(previous => previous.filter(item => item !== source))} aria-label={no ? 'Lukk varselet' : 'Dismiss notification'}><FiX/></button>
    </aside>
  })}</div>
}
