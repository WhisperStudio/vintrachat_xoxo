'use client'

import { useRef, useState, useEffect } from 'react'
import { FiArrowLeft, FiArrowRight, FiCheck, FiMessageCircle, FiHeadphones, FiCheckSquare } from 'react-icons/fi'
import VintraHost from '@/svgs/VintraHost'
import { useAuth } from '@/context/AuthContext'
import { useVintraLanguage } from '@/lib/i18n'
import './WorkspaceWelcome.css'

export default function WorkspaceWelcome({ onComplete }: { onComplete: (preset: string) => void }) {
  const { business, firebaseUser, refreshBusiness } = useAuth()
  const { language } = useVintraLanguage()
  const no = language === 'no'
  const [step, setStep] = useState(0)
  const [choice, setChoice] = useState('chat')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [step])
  const save = async (preset: string) => {
    if (busy || !business || !firebaseUser) return
    setBusy(true); setError('')
    try {
      const response = await fetch('/api/workspace/onboarding', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await firebaseUser.getIdToken()}` }, body: JSON.stringify({ businessId: business.id, preset }) })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error)
      await refreshBusiness()
      onComplete(preset)
    } catch { setError(no ? 'Kunne ikke lagre valget. Prøv igjen.' : 'Could not save your choice. Please try again.') }
    finally { setBusy(false) }
  }
  const options = [
    { id: 'chat', icon: FiMessageCircle, title: no ? 'Svar på vanlige spørsmål' : 'Answer common questions', text: no ? 'Assistenten svarer automatisk med informasjonen du legger inn. Et enkelt sted å starte.' : 'The assistant answers automatically using the information you provide. A simple starting point.' },
    { id: 'support', icon: FiHeadphones, title: no ? 'La teamet bli med i samtalen' : 'Let your team join the conversation', text: no ? 'Assistenten svarer, og kunden kan be om hjelp fra en medarbeider.' : 'The assistant replies, and customers can ask a team member for help.' },
    { id: 'tickets', icon: FiCheckSquare, title: no ? 'Følg opp kunder med oppgaver' : 'Follow up with customer tasks', text: no ? 'Alt over, og oppgaver som hjelper teamet å følge opp saker som trenger mer tid.' : 'Everything above, plus tasks to help your team follow up on requests that need more time.' },
  ]
  return <section className="workspaceWelcome" aria-busy={busy}>
    <div className="workspaceWelcomeIntro"><VintraHost expression={step ? 'explaining' : 'curious'} /><span className="adminEyebrow">{no ? 'VELKOMMEN TIL VINTRA' : 'WELCOME TO VINTRA'} · {step + 1}/2</span><h1 ref={heading} tabIndex={-1}>{step ? (no ? 'Hvordan vil du hjelpe kundene?' : 'How would you like to help customers?') : (no ? 'La oss gjøre dette til ditt arbeidsrom.' : 'Let’s make this your workspace.')}</h1><p>{no ? 'Start med det du trenger. Alle valg kan endres senere, og flere funksjoner kan legges til som moduler.' : 'Start with what you need. Change any choice later and add more features as modules.'}</p></div>
    {!step ? <div className="workspaceWelcomeChoices"><button disabled={busy} type="button" onClick={() => setStep(1)}><FiMessageCircle /><strong>{no ? 'Fortsett med chatbot' : 'Continue with a chatbot'}</strong><span>{no ? 'Sett opp din første assistent, steg for steg.' : 'Set up your first assistant, step by step.'}</span><FiArrowRight /></button><button disabled={busy} type="button" onClick={() => void save('none')}><FiCheck /><strong>{no ? 'Fortsett uten chatbot' : 'Continue without a chatbot'}</strong><span>{no ? 'Bli kjent med adminpanelet. Legg til en chatbot når du er klar.' : 'Explore the dashboard. Add a chatbot when you are ready.'}</span><FiArrowRight /></button></div> : <>
      <fieldset className="workspaceWelcomePresets" disabled={busy}><legend>{no ? 'Velg et utgangspunkt' : 'Choose a starting point'}</legend>{options.map(item => <label key={item.id} data-selected={choice === item.id}><input type="radio" name="workspace-preset" value={item.id} checked={choice === item.id} onChange={() => setChoice(item.id)} /><item.icon aria-hidden="true" /><strong>{item.title}</strong><span>{item.text}</span></label>)}</fieldset>
      <div className="workspaceWelcomeActions"><button type="button" disabled={busy} onClick={() => setStep(0)}><FiArrowLeft />{no ? 'Tilbake' : 'Back'}</button><button type="button" className="primaryBtn" disabled={busy} onClick={() => void save(choice)}>{busy ? (no ? 'Lagrer…' : 'Saving…') : (no ? 'Sett opp assistenten' : 'Set up the assistant')}<FiArrowRight /></button></div>
    </>}
    {error && <p role="alert">{error}</p>}
  </section>
}
