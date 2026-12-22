'use client'

import { useId, useState } from 'react'
import { FiArrowRight, FiCheckSquare, FiMessageCircle, FiUsers } from 'react-icons/fi'

export default function WidgetCreateForm({ no, busy, canCreate, onCreate }: { no: boolean; busy: boolean; canCreate: boolean; onCreate: (name: string, preset: string) => void }) {
  const [name, setName] = useState('')
  const [preset, setPreset] = useState('chat')
  const id = useId()
  const options = [
    { id: 'chat', icon: FiMessageCircle, title: no ? 'Automatiske svar' : 'Automatic answers', description: no ? 'Chatboten svarer på spørsmål om bedriften din.' : 'The chatbot answers questions about your business.' },
    { id: 'support', icon: FiUsers, title: no ? 'Chatbot + kundeservice' : 'Chatbot + customer support', description: no ? 'Kunden kan også be om å snakke med teamet ditt.' : 'Customers can also ask to talk to your team.' },
    { id: 'tickets', icon: FiCheckSquare, title: no ? 'Chatbot, kundeservice og oppgaver' : 'Chatbot, support and tasks', description: no ? 'Samle i tillegg saker som teamet skal følge opp.' : 'Also collect requests for your team to follow up.' },
  ]
  return <form className="widgetStudioCreateForm" onSubmit={event => { event.preventDefault(); if (!busy && canCreate) onCreate(name.trim(), preset) }}>
    <label className="widgetCreateName" htmlFor={id + '-name'}>
      <span className="widgetCreateStepHeading"><span className="widgetCreateStep" aria-hidden="true">1</span>{no ? 'Gi chatboten et navn' : 'Name your chatbot'}</span>
      <input id={id + '-name'} value={name} maxLength={100} onChange={event => setName(event.target.value)} placeholder={no ? 'For eksempel Kundeservice' : 'For example Customer support'} disabled={busy}/>
    </label>
    <fieldset className="widgetCreateChoices" disabled={busy || !canCreate}>
      <legend><span className="widgetCreateStepHeading"><span className="widgetCreateStep" aria-hidden="true">2</span>{no ? 'Velg hva den skal hjelpe med' : 'Choose what it should help with'}</span></legend>
      {options.map(option => <label className="widgetStudioPresetOption" key={option.id}>
        <span className="widgetCreateChoiceIcon"><option.icon aria-hidden="true"/></span>
        <span className="widgetCreateChoiceCopy"><strong>{option.title}</strong><small>{option.description}</small></span>
        <input type="radio" name={id + '-preset'} value={option.id} checked={preset === option.id} onChange={() => setPreset(option.id)}/>
      </label>)}
    </fieldset>
    <div className="widgetCreateFooter">
      <p>{no ? 'Start enkelt. Du kan endre alt og legge til mer senere.' : 'Start simple. You can change everything and add more later.'}</p>
      <div className="widgetStudioActions"><button type="submit" disabled={busy || !canCreate}>{busy ? (no ? 'Oppretter…' : 'Creating…') : (no ? 'Opprett og tilpass' : 'Create and customize')}<FiArrowRight aria-hidden="true"/></button></div>
      {!canCreate && <p role="status">{no ? 'Du har nådd grensen i abonnementet ditt. Se Abonnementer for å legge til flere.' : 'You have reached your plan limit. Visit Subscriptions to add more.'}</p>}
    </div>
  </form>
}
