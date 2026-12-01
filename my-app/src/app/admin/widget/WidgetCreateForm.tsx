'use client'

import { useState } from 'react'
import { FiPlus } from 'react-icons/fi'

export default function WidgetCreateForm({ no, busy, canCreate, onCreate }: { no: boolean; busy: boolean; canCreate: boolean; onCreate: (name: string, preset: string) => void }) {
  const [name, setName] = useState('')
  const [preset, setPreset] = useState('chat')
  return <form className="widgetStudioCreateForm" onSubmit={event => { event.preventDefault(); if (!busy && canCreate) onCreate(name.trim(), preset) }}>
    <label className="widgetFlowField"><span>{no ? 'Hva skal chatboten hete?' : 'What should your chatbot be called?'}</span><input value={name} maxLength={100} onChange={event => setName(event.target.value)} placeholder={no ? 'For eksempel kundeservice' : 'For example customer service'} disabled={busy} /></label>
    <fieldset disabled={busy}><legend>{no ? 'Velg et utgangspunkt' : 'Choose a starting point'}</legend>{[
      ['chat', no ? 'Kun chat' : 'Chat only'], ['support', no ? 'Chat med menneskelig support' : 'Chat with human support'], ['tickets', no ? 'Chat, menneskelig support og tickets' : 'Chat, human support and tickets'],
    ].map(([id, title]) => <label className="widgetStudioPresetOption" key={id}><input type="radio" name="new-widget-preset" value={id} checked={preset === id} onChange={() => setPreset(id)} /><span>{title}</span></label>)}</fieldset>
    <p>{no ? 'Du kan endre valget og legge til flere moduler senere. Vi hjelper deg med innhold, funksjoner og design.' : 'Change your choice and add modules later. We will guide you through content, features and design.'}</p>
    <div className="widgetStudioActions"><button type="submit" disabled={busy || !canCreate}><FiPlus aria-hidden="true" />{busy ? (no ? 'Oppretter…' : 'Creating…') : (no ? 'Opprett og tilpass' : 'Create and customize')}</button></div>
    {!canCreate && <p>{no ? 'Du har nådd antallet chatbotter i abonnementet ditt. Se Abonnementer for å utvide.' : 'You have reached your plan’s chatbot limit. Visit Subscriptions to add more.'}</p>}
  </form>
}
