'use client'

import type { ChatWidgetConfig } from '@/types/database'
import { WIDGET_THEME_VARS, type WidgetTheme } from './widgetDesign'
import { resolveWidgetFlow } from '@/lib/widget-flow.mjs'
import './WidgetFlowSettings.css'
import { WIDGET_ICON_OPTIONS } from '@/lib/widget-icons'
import type { WidgetPageDesign } from '@/types/database'

type Settings = ChatWidgetConfig['settings']
export type FlowSection = 'contact' | 'reviews' | 'tickets'

export default function WidgetFlowSettings({ settings, onChange, no = true, section, mode = 'all', colorTheme = 'modern' }: {
  settings: Settings; onChange: (value: Settings) => void; no?: boolean; section?: FlowSection; mode?: 'design' | 'rules' | 'all' | 'colors'; colorTheme?: WidgetTheme
}) {
  const flow = resolveWidgetFlow(settings)
  const rules = mode !== 'design'
  const design = mode !== 'rules'
  const patch = (key: 'contactForm' | 'reviewPage' | 'ticket', value: object) => onChange({ ...settings, [key]: { ...settings[key], ...value } })
  const toggle = (label: string, checked: boolean, change: (value: boolean) => void) => <label className="widgetFlowToggle"><span>{label}</span><input type="checkbox" checked={checked} onChange={e => change(e.target.checked)} /></label>
  const text = (label: string, value: string, change: (value: string) => void, long = false) => <label key={label} className="widgetFlowField"><span>{label}</span>{long ? <textarea rows={3} maxLength={500} value={value} onChange={e => change(e.target.value)} /> : <input maxLength={100} value={value} onChange={e => change(e.target.value)} />}</label>
  const pageDesign = (key: 'contactForm' | 'reviewPage' | 'ticket') => {
    const d = settings[key]?.design || {}
    const update = (value: Partial<WidgetPageDesign>) => patch(key, { design: { ...d, ...value } })
    return <div className="widgetFlowPageDesign">
      <label className="widgetFlowField"><span>{no ? 'Ikon' : 'Icon'}</span><select value={d.icon || ''} onChange={e => update({ icon: e.target.value })}><option value="">{no ? 'Standard' : 'Default'}</option><option value="none">{no ? 'Ingen' : 'None'}</option>{WIDGET_ICON_OPTIONS.map(icon => <option key={icon.key} value={icon.key}>{icon.label}</option>)}</select></label>
      <div className="widgetFlowField"><span>{no ? 'Hjørner på felt, kort og knapper' : 'Corners on fields, cards and buttons'}</span>
        <div className="widgetShapeChoices" role="radiogroup" aria-label={no ? 'Hjørner' : 'Corners'}>
          {([{ radius: 0, no: 'Firkantet', en: 'Square' }, { radius: 6, no: 'Lett avrundet', en: 'Slightly rounded' }, { radius: 12, no: 'Avrundet', en: 'Rounded' }]).map(option => <button type="button" role="radio" key={option.radius} aria-checked={((d.radius ?? 12) < 3 ? 0 : (d.radius ?? 12) < 10 ? 6 : 12) === option.radius} onClick={() => update({ radius: option.radius, buttonRadius: option.radius, spacing: 12, fontSize: 14, borderStyle: 'solid' })}><i aria-hidden="true" style={{ borderRadius: option.radius }} />{no ? option.no : option.en}</button>)}
        </div>
        <small>{no ? 'Avstand, tekststørrelse og kanter er satt opp for deg. Fargene endrer du under Farger.' : 'Spacing, text size and borders are ready to use. Change colors under Colors.'}</small>
      </div>
    </div>
  }
  if (mode === 'colors') {
    const theme = WIDGET_THEME_VARS[colorTheme]
    const colors = [
      { key: 'background', variable: '--chat-bg', no: 'Bakgrunn', en: 'Background' },
      { key: 'textColor', variable: '--chat-text', no: 'Tekst', en: 'Text' },
      { key: 'accentColor', variable: '--chat-primary', no: 'Knapper og ikoner', en: 'Buttons and icons' },
      { key: 'fieldBackground', variable: '--chat-bg', no: 'Feltbakgrunn', en: 'Field background' },
      { key: 'borderColor', variable: '--chat-border', no: 'Kanter', en: 'Borders' },
    ] as const
    return <div className="widgetFlowSettings">{([
      { key: 'contactForm', no: 'Kontaktinfo', en: 'Contact information' },
      { key: 'reviewPage', no: 'Anmeldelser', en: 'Reviews' },
      { key: 'ticket', no: 'Kontakt og oppfølging', en: 'Contact and follow-up' },
    ] as const).map(page => <fieldset key={page.key}><legend>{no ? page.no : page.en}</legend><p>{no ? 'Følger fargetemaet automatisk. Tilpass bare hvis du ønsker et eget uttrykk.' : 'Uses your color theme automatically. Customize only if you want a different look.'}</p>{colors.map(color => <label className="widgetFlowColorField" key={color.key}><span>{no ? color.no : color.en}</span><input aria-label={(no ? page.no : page.en) + ': ' + (no ? color.no : color.en)} type="color" value={settings[page.key]?.design?.[color.key] || theme[color.variable]} onChange={event => patch(page.key, { design: { ...settings[page.key]?.design, [color.key]: event.target.value } })} /></label>)}<button type="button" className="widgetFlowColorReset" onClick={() => {
      const design = { ...settings[page.key]?.design }
      colors.forEach(color => { delete design[color.key] })
      patch(page.key, { design })
    }}>{no ? 'Bruk fargetemaet' : 'Use theme colors'}</button></fieldset>)}</div>
  }
  return <div className="widgetFlowSettings">
    {(!section || section === 'contact') && <fieldset><legend>{no ? 'Kontaktinfo' : 'Contact information'}</legend>
      <p>{no ? 'Skjemaet kunden fyller ut før en forespørsel sendes til teamet. Navn er alltid påkrevd.' : 'The form visitors complete before sending a request to the team. Name is always required.'}</p>
      {rules && <>
        {toggle(no ? 'Vis e-postfelt' : 'Show email', flow.showEmail, value => patch('contactForm', { showEmail: value, ...(!value ? { requireEmail: false } : {}) }))}
        {toggle(no ? 'Krev e-post' : 'Require email', flow.requireEmail, value => patch('contactForm', { requireEmail: value, ...(value ? { showEmail: true } : {}) }))}
        {toggle(no ? 'Vis telefonfelt' : 'Show phone', flow.showPhone, value => patch('contactForm', { showPhone: value, ...(!value ? { requirePhone: false } : {}) }))}
        {toggle(no ? 'Krev telefon' : 'Require phone', flow.requirePhone, value => patch('contactForm', { requirePhone: value, ...(value ? { showPhone: true } : {}) }))}
      </>}
      {design && <>
        {pageDesign('contactForm')}
        {text(no ? 'Knappetekst' : 'Button label', settings.contactForm?.submitLabel || 'Start conversation', submitLabel => patch('contactForm', { submitLabel }))}
        {(['nameLabel', 'emailLabel', 'phoneLabel'] as const).map((key,i) => text((no ? ['Navnefelt', 'E-postfelt', 'Telefonfelt'] : ['Name label', 'Email label', 'Phone label'])[i], settings.contactForm?.[key] || ['Name','Email','Phone'][i], value => patch('contactForm', { [key]: value })))}
        {text(no ? 'Tittel' : 'Title', flow.contactTitle, title => patch('contactForm', { title }))}
        {text(no ? 'Beskrivelse' : 'Description', flow.contactDescription, description => patch('contactForm', { description }), true)}
        <label className="widgetFlowField"><span>{no ? 'Avstand i skjema' : 'Form spacing'}</span><select value={flow.formStyle} onChange={e => patch('contactForm', { style: e.target.value })}><option value="comfortable">{no ? 'Luftig' : 'Comfortable'}</option><option value="compact">{no ? 'Kompakt' : 'Compact'}</option></select></label>
      </>}
    </fieldset>}
    {(!section || section === 'reviews') && <fieldset><legend>{no ? 'Anmeldelser' : 'Reviews'}</legend>
      {rules && <>
        {toggle(no ? 'Aktiver anmeldelser' : 'Enable reviews', flow.reviewsEnabled, reviewsEnabled => onChange({ ...settings, reviewsEnabled }))}
        {toggle(no ? 'La botten spørre ved avslutning' : 'Let the bot ask near the end', settings.reviewPage?.autoAsk !== false, autoAsk => patch('reviewPage', { autoAsk }))}
        <p>{no ? 'Botten spør én gang når kunden virker ferdig, for eksempel etter «takk» eller «ha det». Skjemaet åpnes først når kunden takker ja.' : 'The bot asks once when the visitor seems finished, for example after thanks or goodbye. The form opens only after the visitor agrees.'}</p>
      </>}
      {design && <>
        {pageDesign('reviewPage')}
        {text(no ? 'Knappetekst' : 'Button label', settings.reviewPage?.submitLabel || 'Submit feedback', submitLabel => patch('reviewPage', { submitLabel }))}
        {text(no ? 'Plassholder i tekstfelt' : 'Text placeholder', settings.reviewPage?.placeholder || 'What went well, and what could be better?', placeholder => patch('reviewPage', { placeholder }))}
        {toggle(no ? 'Vis anmeldelsesknapp i headeren' : 'Show review button in header', settings.reviewPage?.showHeaderButton === true, showHeaderButton => patch('reviewPage', { showHeaderButton }))}
        {text(no ? 'Tittel' : 'Title', flow.reviewTitle, title => patch('reviewPage', { title }))}
        {text(no ? 'Beskrivelse' : 'Description', flow.reviewDescription, description => patch('reviewPage', { description }), true)}
      </>}
    </fieldset>}
    {(!section || section === 'tickets') && <fieldset><legend>{no ? 'Kontakt og oppfølging' : 'Contact and follow-up'}</legend>
      {rules && <>
        <label className="widgetFlowField"><span>{no ? 'Hvordan skal support fungere?' : 'How should support work?'}</span><select value={settings.ticket?.mode || (settings.tasksEnabled ? 'on-demand' : '')} onChange={e => onChange({ ...settings, tasksEnabled: e.target.value !== 'off', ticket: { ...settings.ticket, mode: e.target.value as 'off' | 'on-demand' | 'always' } })}>
          <option value="" disabled>{no ? 'Velg supportmodus' : 'Choose support mode'}</option>
          <option value="off">{no ? 'Av – ingen henvendelser eller menneskelig support' : 'Off – no requests or human support'}</option>
          <option value="on-demand">{no ? 'Ved behov – vis kontaktknappen under samtalen' : 'On demand – show the contact shortcut during a conversation'}</option>
          <option value="always">{no ? 'Vis kontaktknappen hele tiden' : 'Always show the contact shortcut'}</option>
        </select></label>
        {toggle(no ? 'Kunden kan sende og svare på forespørsler' : 'Visitors can submit and reply to requests', settings.ticket?.allowVisitorCreation !== false, allowVisitorCreation => patch('ticket', { allowVisitorCreation }))}
        {toggle(no ? 'Vis kontaktknappen fra starten' : 'Show the contact shortcut from the start', settings.ticket?.showTabAlways ?? (settings.ticket?.mode === 'always'), showTabAlways => patch('ticket', { showTabAlways }))}
        {toggle(no ? 'Vis oppfølging fra teamet' : 'Show follow-ups created by the team', settings.ticket?.showTeamTasksToVisitors === true, showTeamTasksToVisitors => patch('ticket', { showTeamTasksToVisitors }))}
        <p>{no ? 'Forespørsler vises som oppgaver i panelet. Kunden kan følge status og lese svar under Forespørsler. Interne notater vises bare i panelet.' : 'Requests appear as tasks in the dashboard. Customers can track status and read replies in Tickets. Internal notes stay in the dashboard.'}</p>
      </>}
      {design && <>
        {pageDesign('ticket')}
        {text(no ? 'Tittel' : 'Title', flow.ticketTitle, title => patch('ticket', { title }))}
        {text(no ? 'Beskrivelse' : 'Description', flow.ticketDescription, description => patch('ticket', { description }), true)}
        {(['ticketsLabel','submitLabel'] as const).map((key,i) => text((no ? ['Kontaktknapp','Send-knapp'] : ['Contact shortcut','Send button'])[i], settings.ticket?.[key] || ['Contact the team','Send request'][i], value => patch('ticket', { [key]: value })))}
        <p>{no ? 'Forespørselsskjemaet bruker kontaktfeltene fra Kontaktinfo.' : 'The request form uses the contact fields from Contact information.'}</p>
        <label className="widgetFlowField"><span>{no ? 'Visning av oppfølging' : 'Follow-up layout'}</span><select value={flow.ticketLayout} onChange={e => patch('ticket', { layout: e.target.value })}><option value="cards">{no ? 'Kort' : 'Cards'}</option><option value="compact">{no ? 'Kompakt liste' : 'Compact list'}</option></select></label>
      </>}
    </fieldset>}
  </div>
}
