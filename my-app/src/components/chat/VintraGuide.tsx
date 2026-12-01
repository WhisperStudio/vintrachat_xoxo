'use client'

import { useId } from 'react'
import VintraHost from '@/svgs/VintraHost'
import './VintraGuide.css'

export default function VintraGuide({ title, description, step, total, no, onBack, onNext, onSkip, nextLabel, busy = false, navigationLocked = false }: {
  title: string; description: string; step: number; total: number; no: boolean;
  onBack?: () => void; onNext: () => void; onSkip: () => void; nextLabel?: string; busy?: boolean; navigationLocked?: boolean;
}) {
  const id = useId()
  return <aside className="vintraGuide" aria-labelledby={id} onKeyDown={event => { if (event.key === 'Escape') onSkip() }}>
    <VintraHost expression={step === total - 1 ? 'celebrating' : step === 0 ? 'curious' : 'explaining'} />
    <div className="vintraGuideCopy">
      <small>VINTRA · {step + 1}/{total}</small>
      <div aria-live="polite"><h2 id={id}>{title}</h2><p>{description}</p></div>
      <div className="vintraGuideProgress" aria-hidden="true">{Array.from({ length: total }, (_, index) => <i key={index} data-complete={index <= step} />)}</div>
      <div className="vintraGuideActions">
        <button type="button" disabled={busy} onClick={onSkip}>{no ? 'Fortsett på egen hånd' : 'Explore on my own'}</button>
        {onBack && <button type="button" disabled={busy || navigationLocked} onClick={onBack}>{no ? 'Forrige' : 'Previous'}</button>}
        <button type="button" className="vintraGuidePrimary" disabled={busy || navigationLocked} onClick={onNext}>{nextLabel || (step === total - 1 ? (no ? 'Ferdig' : 'Finish') : (no ? 'Neste' : 'Next'))}</button>
      </div>
    </div>
  </aside>
}
