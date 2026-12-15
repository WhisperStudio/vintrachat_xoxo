'use client'

import { useState } from 'react'
import { FiPlus } from 'react-icons/fi'

export default function WidgetCreateForm({ no, busy, canCreate, onCreate }: { no: boolean; busy: boolean; canCreate: boolean; onCreate: (name: string, preset: string) => void }) {
  const [name, setName] = useState('')
  const [preset, setPreset] = useState('chat')
  return <form className="widgetStudioCreateForm" onSubmit={event => { event.preventDefault(); if (!busy && canCreate) onCreate(name.trim(), preset) }}>
    <label className="widgetFlowField"><span>{no ? 'Hva skal chatboten hete?' : 'What should your chatbot be called?'}</span><input value={name} maxLength={100} onChange={event => setName(event.target.value)} placeholder={no ? 'For eksempel kundeservice' : 'For example customer service'} disabled={busy} /></label>
    <fieldset disabled={busy || !canCreate}><legend>{no ? 'Hva trenger dere hjelp med?' : 'What would you like help with?'}</legend>{[
      ['chat', no ? 'Svar på vanlige spørsmål' : 'Answer common questions', no ? 'Assistenten svarer automatisk med informasjonen du legger inn. Et enkelt sted å starte.' : 'The assistant answers automatically using the information you provide. A simple starting point.'],
      ['support', no ? 'La teamet bli med i samtalen' : 'Let your team join the conversation', no ? 'Automatiske svar, med mulighet for at kunden ber om hjelp fra en medarbeider.' : 'Automatic answers, with the option for customers to ask a team member for help.'],
      ['tickets', no ? 'Følg opp kunder med oppgaver' : 'Follow up with customer tasks', no ? 'Alt over, og oppgaver som hjelper teamet å følge opp saker som trenger mer tid.' : 'Everything above, plus tasks to help your team follow up on requests that need more time.'],
    ].map(([id, title, description]) => <label className="widgetStudioPresetOption" key={id}><input type="radio" name="new-widget-preset" value={id} checked={preset === id} onChange={() => setPreset(id)} /><span><strong>{title}</strong><small>{description}</small></span></label>)}</fieldset>
    <p>{no ? 'Du kan endre valget og legge til flere moduler senere. Vi hjelper deg med innhold, funksjoner og design.' : 'Change your choice and add modules later. We will guide you through content, features and design.'}</p>
    <div className="widgetStudioActions"><button type="submit" disabled={busy || !canCreate}><FiPlus aria-hidden="true" />{busy ? (no ? 'Oppretter…' : 'Creating…') : (no ? 'Opprett og tilpass' : 'Create and customize')}</button></div>
    {!canCreate && <p>{no ? 'Du har nådd antallet chatbotter i abonnementet ditt. Se Abonnementer for å utvide.' : 'You have reached your plan’s chatbot limit. Visit Subscriptions to add more.'}</p>}
  </form>
}
