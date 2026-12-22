'use client'

import LoadingAnimation from '@/components/LoadingAnimation'

import dynamic from 'next/dynamic'
import { useSearchParams } from 'next/navigation'
import WidgetCreateForm from './WidgetCreateForm'
import VintraGuide from '@/components/chat/VintraGuide'
import VintraHost from '@/svgs/VintraHost'
import { Suspense, useEffect, useState } from 'react'
import { FiCheck, FiCode, FiGlobe, FiLayers, FiPlus, FiSettings, FiShield, FiTrash2 } from 'react-icons/fi'
import { useAuth } from '@/context/AuthContext'
import { useVintraLanguage } from '@/lib/i18n'
import { createChatWidget, deleteChatWidget, setActiveChatWidget, updateChatWidgetConfig } from '@/lib/auth.service'
import { getEffectiveBusinessPlan, getPlanLimits } from '@/lib/subscription'
import { parseAllowedDomainsInput } from '@/lib/widget-security'
import '@/components/chat/WidgetFlowSettings.css'
import './WidgetStudio.css'
import WidgetInstallGuide from '@/components/chat/WidgetInstallGuide'
import ConfirmStudioAction from '@/components/chat/ConfirmStudioAction'

const ChatWidgetStudio = dynamic(() => import('@/app/landings/auth/chatWidget/ChatWidgetBuilder'), { loading: () => <LoadingAnimation label="Laster studio…" /> })
const sections = [
  { id: 'studio', no: 'Assistenten', en: 'Assistant', hintNo: 'Innhold, funksjoner og design', hintEn: 'Knowledge, features and design', icon: FiSettings },
  { id: 'install', no: 'Installer', en: 'Install', hintNo: 'Legg chatten på nettsiden', hintEn: 'Add chat to your website', icon: FiCode },
  { id: 'security', no: 'Sikkerhet og synlighet', en: 'Security and visibility', hintNo: 'Domener og sider', hintEn: 'Domains and pages', icon: FiShield },
  { id: 'widgets', no: 'Mine chatbotter', en: 'My chatbots', hintNo: 'Opprett og administrer', hintEn: 'Create and manage', icon: FiLayers },
] as const
type Section = (typeof sections)[number]['id']

function WidgetAdminPanelContent({ selectedWidgetKey, onWidgetSelected, setupMode = false, onSetupComplete, onGuideComplete }: {
  selectedWidgetKey?: string; onWidgetSelected?: (key: string) => void; setupMode?: boolean; onSetupComplete?: () => Promise<void>; onGuideComplete?: () => void
} = {}) {
  const { business, dbUser, loading, refreshBusiness } = useAuth()
  const { language } = useVintraLanguage()
  const no = language === 'no'
  const searchParams = useSearchParams()
  const [creatingFirst, setCreatingFirst] = useState(false)
  const [creatingWidget, setCreatingWidget] = useState(false)
  const [guideSection, setGuideSection] = useState<string | null>(null)
  const [section, setSection] = useState<Section>('studio')
  const [localKey, setLocalKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [domains, setDomains] = useState('')
  const [showPaths, setShowPaths] = useState('')
  const [hidePaths, setHidePaths] = useState('')
  const widgets = business?.chatWidgets || []
  const key = selectedWidgetKey || localKey || business?.activeChatWidgetKey || business?.chatWidgetKey || ''
  const widget = widgets.find(item => item.widgetKey === key)
  const needsSetup = setupMode || widget?.assistantConfig?.setupCompleted === false
  const config = widget?.config || business?.chatWidgetConfig
  const plan = getEffectiveBusinessPlan(business, config)
  const limit = getPlanLimits(plan).maxWidgets
  const canCreate = limit === null || widgets.length < limit

  useEffect(() => {
    setDomains((config?.allowedDomains || []).join('\n'))
    setShowPaths((config?.visibility?.showOnPaths || []).join('\n'))
    setHidePaths((config?.visibility?.hideOnPaths || []).join('\n'))
  }, [key, config])
  useEffect(() => {
    const requested = searchParams.get('studioSection')
    if (sections.some(item => item.id === requested)) setSection(requested as Section)
  }, [searchParams])
  const changeSection = (next: Section) => {
    setSection(next); setNotice(''); setError('')
    const url = new URL(window.location.href)
    url.searchParams.set('studioSection', next)
    url.searchParams.delete('studioPage'); url.searchParams.delete('studioCategory'); url.searchParams.delete('moduleCatalog')
    window.history.replaceState(window.history.state, '', url)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }

  const run = async (action: () => Promise<void>) => {
    if (busy) return false
    setBusy(true); setError(''); setNotice('')
    try { await action(); return true }
    catch (error) { setError(error instanceof Error ? error.message : (no ? 'Kunne ikke utføre handlingen.' : 'Unable to complete action.')); return false }
    finally { setBusy(false) }
  }
  const selectWidget = (next: string) => {
    setLocalKey(next)
    onWidgetSelected?.(next)
  }
  const addWidget = (widgetName = '', preset = 'chat') => run(async () => {
    if (!dbUser?.businessId || !canCreate) return
    const result = await createChatWidget(dbUser.businessId, widgetName || undefined, undefined, undefined, preset)
    if (!result.success || !result.widgetKey) throw new Error(result.message)
    selectWidget(result.widgetKey)
    await refreshBusiness()
    changeSection('studio')
    setCreatingFirst(false)
    setCreatingWidget(false)
  })
  const removeWidget = () => run(async () => {
    if (!dbUser?.businessId || !key) return
    const result = await deleteChatWidget(dbUser.businessId, key)
    if (!result.success) throw new Error(result.message)
    selectWidget('')
    await refreshBusiness()
    setNotice(no ? 'Widgeten er slettet.' : 'Widget deleted.')
  })
  const saveVisibility = () => run(async () => {
    if (!dbUser?.businessId || !config) return
    const result = await updateChatWidgetConfig(dbUser.businessId, {
      ...config, allowedDomains: parseAllowedDomainsInput(domains), visibility: {
        showOnPaths: showPaths.split('\n').map(line => line.trim()).filter(Boolean),
        hideOnPaths: hidePaths.split('\n').map(line => line.trim()).filter(Boolean),
      },
    }, key)
    if (!result.success) throw new Error(result.message)
    await refreshBusiness()
    setNotice(no ? 'Synligheten er lagret.' : 'Visibility saved.')
  })

  if (loading) return <LoadingAnimation label={no ? 'Laster arbeidsområdet…' : 'Loading workspace…'} />
  if (!business || !dbUser) return <p>{no ? 'Logg inn for å administrere assistenten.' : 'Sign in to manage your assistant.'}</p>

  if (!widgets.length) return <div className="widgetAdminSimple"><section className="widgetStudioCard widgetStudioEmpty"><div className="widgetStudioEmptyIntro"><VintraHost expression="curious" /><h2>{no ? 'Din første chatbot starter her.' : 'Your first chatbot starts here.'}</h2><p>{no ? 'Gi chatboten et navn og velg et utgangspunkt. Vi hjelper deg videre med innhold og design.' : 'Name your chatbot and choose a starting point. We will guide you through content and design.'}</p></div>{!creatingFirst ? <div className="widgetStudioActions"><button type="button" onClick={() => setCreatingFirst(true)}><FiPlus />{no ? 'Legg til en ny chatbot' : 'Add a new chatbot'}</button></div> : <WidgetCreateForm no={no} busy={busy} canCreate={canCreate} onCreate={(name, preset) => void addWidget(name, preset)} />}{error && <p role="alert">{error}</p>}</section></div>
  return <div className="widgetAdminSimple">
    <nav className="widgetStudioNav" aria-label={no ? 'Widgetadministrasjon' : 'Widget administration'}>{sections.filter(item => item.id === 'studio').map(item => {
      const Icon = item.icon
      return <button key={item.id} type="button" aria-current={section === item.id ? 'page' : undefined} onClick={() => changeSection(item.id)}><Icon aria-hidden="true" /><span><strong>{no ? item.no : item.en}</strong><small>{no ? item.hintNo : item.hintEn}</small></span></button>
    })}<button type="button" aria-current={section !== 'studio' ? 'page' : undefined} onClick={() => changeSection('install')}><FiLayers /><span><strong>{no ? 'Oversikt og publisering' : 'Overview and publishing'}</strong><small>{no ? 'Installasjon, synlighet og mine chatbotter' : 'Installation, visibility and my chatbots'}</small></span></button></nav>
      <div className="widgetStudioActions"><button type="button" className="secondary" aria-expanded={creatingWidget} onClick={() => setCreatingWidget(value => !value)}><FiPlus />{creatingWidget ? (no ? 'Avbryt' : 'Cancel') : (no ? 'Legg til en ny chatwidget' : 'Add a new chat widget')}</button></div>
      {creatingWidget && <WidgetCreateForm no={no} busy={busy} canCreate={canCreate} onCreate={(name, preset) => void addWidget(name, preset)} />}
    {guideSection && <VintraGuide no={no} step={section === 'install' ? 0 : section === 'security' ? 1 : 2} total={3} title={section === 'install' ? (no ? 'Legg chatboten på nettsiden' : 'Add your chatbot to your website') : section === 'security' ? (no ? 'Bestem hvor chatboten skal vises' : 'Choose where your chatbot appears') : (no ? 'En chatbot til hvert behov' : 'A chatbot for every need')} description={section === 'install' ? (no ? 'Velg nettsideløsningen din, kopier koden og følg installasjonsstegene nedenfor.' : 'Choose your website platform, copy the code and follow the steps below.') : section === 'security' ? (no ? 'Tillat nettsidens domene, og velg sider der chatten skal vises eller skjules. Husk å lagre.' : 'Allow your website domain and choose where chat should appear or stay hidden. Remember to save.') : (no ? 'Her kan du bytte chatbot, legge til flere eller slette en du ikke trenger. Antallet avhenger av abonnementet.' : 'Switch chatbots, create more or delete one you no longer need. The limit depends on your plan.')} onSkip={() => { setGuideSection(null); onGuideComplete?.() }} onNext={() => { if (section === 'install') changeSection('security'); else if (section === 'security') changeSection('widgets'); else { setGuideSection(null); onGuideComplete?.() } }} />}
    {error && <p className="widgetStudioAlert" role="alert">{error}</p>}
    {notice && <p className="widgetStudioNotice" role="status"><FiCheck aria-hidden="true" />{notice}</p>}
    {section === 'studio' && <ChatWidgetStudio key={key} embedded widgetKey={key} onWidgetSelected={selectWidget} setupMode={needsSetup} onSetupComplete={async () => { setGuideSection('install'); changeSection('install'); if (setupMode) await onSetupComplete?.(); await refreshBusiness() }} />}
    {section !== 'studio' && <WidgetInstallGuide widgetKey={key} no={no} busy={busy} run={run} onCopied={() => setNotice(no ? 'Koden er kopiert.' : 'Code copied.')} />}
    {section !== 'studio' && <section className="widgetStudioCard widgetFlowSettings">
      <div className="widgetStudioCardHeading"><span className="widgetStudioIcon"><FiGlobe /></span><div><h2>{no ? 'Hvilke nettsider skal ha chatten?' : 'Which websites should have chat?'}</h2><p>{no ? 'Legg inn nettsideadressen der du vil bruke chatten, for eksempel din-bedrift.no. Installer koden over på nettsiden. Feltene for enkeltsider er valgfrie.' : 'Enter the website address where you want chat, for example your-company.com. Install the code above on your website. Page restrictions are optional.'}</p></div></div>
      <label className="widgetFlowField"><span>{no ? 'Nettsideadresser som kan bruke chatten' : 'Allowed domains'}</span><textarea rows={4} value={domains} placeholder="din-bedrift.no" onChange={e => setDomains(e.target.value)} /><small>{no ? 'Skriv én nettsideadresse per linje. Eksempel: din-bedrift.no. Ta også med testadressen hvis du tester først.' : 'One domain or full website URL per line. Mobile apps can use an app ID.'}</small></label>
      <details><summary>{no ? 'Valgfritt: velg bestemte sider' : 'Optional: choose specific pages'}</summary><div className="widgetStudioColumns"><label className="widgetFlowField"><span>{no ? 'Vis bare på disse sidene' : 'Only show on these pages'}</span><textarea rows={4} value={showPaths} placeholder={'/\n/produkter*'} onChange={e => setShowPaths(e.target.value)} /><small>{no ? 'Tomt felt betyr alle sider.' : 'Leave empty for all pages.'}</small></label><label className="widgetFlowField"><span>{no ? 'Skjul på disse sidene' : 'Hide on these pages'}</span><textarea rows={4} value={hidePaths} placeholder={'/checkout\n/admin*'} onChange={e => setHidePaths(e.target.value)} /><small>{no ? 'Bruk * for å inkludere undersider.' : 'Use * to include subpages.'}</small></label></div></details>
      <div className="widgetStudioActions"><button type="button" disabled={busy} onClick={() => void saveVisibility()}><FiCheck />{busy ? (no ? 'Lagrer…' : 'Saving…') : (no ? 'Lagre synlighet' : 'Save visibility')}</button></div>
    </section>}
    {section !== 'studio' && <section className="widgetStudioCard widgetFlowSettings">
      <div className="widgetStudioCardHeading"><span className="widgetStudioIcon"><FiLayers /></span><div><h2>{no ? 'Dine widgeter' : 'Your widgets'}</h2><p>{no ? 'Hver widget har sitt eget innhold, funksjoner, design og installasjonskode.' : 'Each widget has its own knowledge, features, design and installation code.'}</p></div></div>
      <label className="widgetFlowField"><span>{no ? 'Velg widget' : 'Select widget'}</span><select value={key} onChange={e => selectWidget(e.target.value)}>{widgets.map(item => <option key={item.widgetKey} value={item.widgetKey}>{item.name}</option>)}</select></label>
      <div className="widgetStudioActions"><button type="button" onClick={() => changeSection('studio')}><FiSettings />{no ? 'Rediger assistenten' : 'Edit assistant'}</button><button type="button" className="secondary" disabled={busy || !key || key === business.activeChatWidgetKey} onClick={() => void run(async () => { const result = await setActiveChatWidget(dbUser.businessId, key); if (!result.success) throw new Error(result.message); await refreshBusiness(); setNotice(no ? 'Widgeten er satt som aktiv.' : 'Widget set as active.') })}><FiCheck />{no ? 'Bruk som aktiv widget' : 'Use as active widget'}</button></div>

      <section className="widgetStudioDelete"><h3>{no ? 'Slett valgt widget' : 'Delete selected widget'}</h3><ConfirmStudioAction key={key} contextKey={key} no={no} requireCheck disabled={busy || !key} className="danger" confirmLabel={no ? 'Slett widgeten' : 'Delete widget'} message={no ? 'Er du sikker på at du vil slette denne widgeten og installasjonsnøkkelen? Dette kan ikke angres.' : 'Are you sure you want to delete this widget and its installation key? This cannot be undone.'} checkLabel={no ? 'Jeg forstår at widgeten og installasjonsnøkkelen slettes permanent.' : 'I understand the widget and its installation key are permanently deleted.'} onConfirm={removeWidget}><FiTrash2 aria-hidden="true" />{no ? 'Slett widget' : 'Delete widget'}</ConfirmStudioAction></section>
    </section>}
  </div>
}

export default function WidgetAdminPanel(props: Parameters<typeof WidgetAdminPanelContent>[0] = {}) {
  return <Suspense fallback={<LoadingAnimation label="Laster studio…" />}><WidgetAdminPanelContent {...props} /></Suspense>
}
