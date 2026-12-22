'use client'

import { CLOUDFLARE_MODELS, DEFAULT_MODEL } from '@/lib/cloudflare-models.mjs'
import LoadingAnimation from '@/components/LoadingAnimation'

import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import Link from 'next/link'
import { APP_THEME_EVENT, resolveAppThemePreference, writeAppThemePreference } from '@/lib/theme-preference'
import { type SiteSeason, normalizeSiteSeason } from '@/lib/seasonal-theme'
import '../admin/workspace-theme.css'
import './page.css'
import './customer-desk.css'
import { PLANS } from '@/lib/billing/catalog.mjs'
import { useRouter } from 'next/navigation'
import {
  FiActivity,
  FiBarChart2,
  FiDatabase,
  FiPlus,
  FiRefreshCcw,
  FiArrowUp, FiCheck, FiCheckCircle, FiChevronRight, FiCode, FiCopy, FiCreditCard, FiLayers, FiLock, FiMessageCircle, FiSearch,
  FiShield,
  FiSlash,
  FiTool,
  FiTrash2,
  FiUsers,
} from 'react-icons/fi'
import { useAuth } from '@/context/AuthContext'
import { useVintraAccess } from '@/lib/use-vintra-access'
import AdminFeedbackPanel from '../admin/components/AdminFeedbackPanel'
import ReviewAlerts from '../admin/components/ReviewAlerts'
import { useReviewInbox, type ReviewSource } from '../admin/components/use-review-inbox'
import { getWorkspaceFeatures } from '@/lib/workspace-onboarding.mjs'
import { useVintraLanguage } from '@/lib/i18n'
import { FiStar } from 'react-icons/fi'

type VintraUser = {
  id: string
  email: string
  displayName?: string | null
  role: string
  status: string
  createdAt?: string | null
  updatedAt?: string | null
  lastLogin?: string | null
}

type VintraCategory = {
  id: string
  name: string
  default: boolean
  createdAt?: string | null
  updatedAt?: string | null
}

type VintraModelStat = {
  model: string
  count: number
}

type VintraCountryStat = {
  code: string
  count: number
}

type VintraBusiness = {
  supportAllowed: boolean
  deleting: boolean
  id: string
  name: string
  email: string
  ownerId: string
  widgetKey: string
  plan: string
  assistantEnabled: boolean
  assistantModel: string
  lastChatAt?: string | null
  updatedAt?: string | null
  userCount: number
  chatCount: number
  users: VintraUser[]
  categories: VintraCategory[]
  assistantConfig?: {
    enabled: boolean
    model: string
    welcome?: string
    humanSupportEnabled?: boolean
    contactEnabled?: boolean
    setupCompleted?: boolean
    knowledgeBase?: Partial<Record<Fact, string>>
    systemPrompt?: string
    businessContext?: string
    restrictions?: string
    supportTriggerKeywords?: string[]
    handoffMessage?: string
    faqSuggestionsEnabled?: boolean
    faqSuggestions?: string[]
    replyInUserLanguage?: boolean
    responseStyle?: string
    extraInstructions?: string
    forceSelectedModelOnly?: boolean
  } | null
}

type VintraHealth = {
  status: 'online' | 'degraded' | 'offline'
  primaryModel: string
  activeFallbackModel: string | null
  lastHealthyModel: string | null
  model: string
  latencyMs?: number
  checkedAt: string
  detail?: string
  uptimePercent: number
  fallbackModels: Array<{
    model: string
    status: 'online' | 'degraded' | 'offline'
    latencyMs?: number
    detail?: string
  }>
}

type VintraAnalytics = {
  totalSessions: number
  totalMessages: number
  aiOnlySessions: number
  supportRequests: number
  savedSupportChats: number
  averageMessagesPerSession: number
  dailyConversationCounts: Record<string, number>
  countryCounts: Record<string, number>
  topCountries: VintraCountryStat[]
  modelUsage: VintraModelStat[]
  configuredModels: VintraModelStat[]
}

type VintraSummary = {
  customerErrors?: Array<{ id: string; code: string; source: string; createdAt: string | null }>
  adminEmail: string | null
  totals: {
    businesses: number
    users: number
    chats: number
  }
  health: VintraHealth
  latestActivity: string | null
  requestedModel?: string | null
  strictModelOnly?: boolean
  analytics: VintraAnalytics
  businesses: VintraBusiness[]
}

const factLabels = { offerings: 'Produkter og tjenester', pricing: 'Priser og betingelser', openingHours: 'Åpningstider', contactInfo: 'Offentlig kontaktinformasjon' }
type Fact = keyof typeof factLabels

const factPlaceholders = { offerings: 'Beskriv de viktigste tjenestene', pricing: 'Tjeneste, pris og hva som er inkludert', openingHours: 'Dager, klokkeslett og eventuelle unntak', contactInfo: 'E-post, telefon eller kontaktside' }
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase() || 'V'

type DraftState = {
  domains: string
  welcome: string
  humanSupportEnabled: boolean
  contactEnabled: boolean
  knowledgeBase: Record<Fact, string>
  setupCompleted: boolean
  name: string
  email: string
  plan: string
  assistantEnabled: boolean
  assistantModel: string
  systemPrompt: string
  businessContext: string
  restrictions: string
  supportTriggerKeywords: string
  handoffMessage: string
  faqSuggestionsEnabled: boolean
  faqSuggestions: string
  replyInUserLanguage: boolean
  responseStyle: string
  extraInstructions: string
  forceSelectedModelOnly: boolean
}

type SetupWidget = Pick<DraftState, 'name' | 'email' | 'plan'> & {
  id: string
  label: string
  revision: string
  allowedDomains?: string[]
  assistant: NonNullable<VintraBusiness['assistantConfig']>
}
type Setup = { businessId: string; activeId: string; widgets: SetupWidget[]; allowed: boolean; plan: string; paid: string; manual: string | null; planRevision: string; deleting: boolean }

function draftFor(widget: SetupWidget): DraftState {
  const config = widget.assistant
  return {
    domains: (widget.allowedDomains || []).join(', '),
    welcome: config.welcome || '', contactEnabled: !!config.contactEnabled, humanSupportEnabled: !!config.humanSupportEnabled,
    setupCompleted: config.setupCompleted !== false && !!widget.id,
    knowledgeBase: { offerings: '', pricing: '', openingHours: '', contactInfo: '', ...config.knowledgeBase },
    name: widget.name, email: widget.email, plan: widget.plan,
    assistantEnabled: config.enabled, assistantModel: config.model,
    systemPrompt: config.systemPrompt || '', businessContext: config.businessContext || '',
    restrictions: config.restrictions || '', handoffMessage: config.handoffMessage || '',
    supportTriggerKeywords: (config.supportTriggerKeywords || []).join(', '),
    faqSuggestionsEnabled: config.faqSuggestionsEnabled ?? true,
    faqSuggestions: (config.faqSuggestions || []).join('\n'),
    replyInUserLanguage: config.replyInUserLanguage ?? true, responseStyle: config.responseStyle || '',
    extraInstructions: config.extraInstructions || '', forceSelectedModelOnly: config.forceSelectedModelOnly ?? false,
  }
}

function changedSettings(widget: SetupWidget, draft: DraftState) {
  const before = draftFor(widget)
  const profile: Record<string, unknown> = {}
  const assistantConfig: Record<string, unknown> = {}
  for (const field of Object.keys(draft) as (keyof DraftState)[]) {
    if (draft[field] === before[field]) continue
    if (field === 'knowledgeBase') {
      const facts = Object.entries(draft.knowledgeBase).filter(([key, value]) => value !== before.knowledgeBase[key as Fact])
      if (facts.length) assistantConfig.knowledgeBase = Object.fromEntries(facts)
    }
    else if (field === 'domains') profile.allowedDomains = draft.domains.split(/[,\n]/).map(d => d.trim()).filter(Boolean)
    else if (field === 'name' || field === 'email' || field === 'plan') profile[field] = draft[field]
    else if (field === 'supportTriggerKeywords' || field === 'faqSuggestions')
      assistantConfig[field] = draft[field].split(field === 'faqSuggestions' ? '\n' : ',').map(s => s.trim()).filter(Boolean)
    else assistantConfig[field === 'assistantEnabled' ? 'enabled' : field === 'assistantModel' ? 'model' : field] = draft[field]
  }
  return { ...profile, assistantConfig, revision: widget.revision, widgetId: widget.id }
}

type VintraTab = 'errors' | 'overview' | 'businesses' | 'cloudflare' | 'database' | 'feedback'

const TAB_LABELS: Array<{ id: VintraTab; label: string; icon: ReactElement }> = [
  { id: 'feedback', label: 'Anmeldelser', icon: <FiStar/> },
  { id: 'businesses', label: 'Kunder', icon: <FiUsers /> },
  { id: 'overview', label: 'Oversikt', icon: <FiBarChart2 /> },
  { id: 'errors', label: 'Feilanalyse', icon: <FiActivity /> },
  { id: 'cloudflare', label: 'AI-status', icon: <FiTool /> },
  { id: 'database', label: 'Database', icon: <FiDatabase /> },
]

const PLAN_OPTIONS = [
  { value: 'free', label: 'Gratis' },
  { value: 'pro', label: 'Pro' },
  { value: 'business', label: 'Enterprise' },
]

function formatDate(value?: string | null) {
  if (!value) return 'No data'
  return new Date(value).toLocaleString()
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('en-US').format(Math.max(0, Math.round(value)))
}

function getHealthLabel(status?: string | null) {
  if (status === 'online') return 'Healthy'
  if (status === 'degraded') return 'Partial outage'
  return 'Offline'
}

function getHealthTone(status?: string | null) {
  if (status === 'online') return 'status-online'
  if (status === 'degraded') return 'status-degraded'
  return 'status-offline'
}

function getPercent(value: number, max: number) {
  if (!max) return 0
  return Math.max(8, Math.min(100, (value / max) * 100))
}

function useVintraFetch(firebaseUser: any) {
  return async function vintraFetch(input: RequestInfo | URL, init: RequestInit = {}) {
    if (!firebaseUser) {
      throw new Error('Missing authenticated user')
    }

    const token = await firebaseUser.getIdToken()
    const headers = new Headers(init.headers || {})
    headers.set('Authorization', `Bearer ${token}`)
    if (!headers.has('Content-Type') && init.body) {
      headers.set('Content-Type', 'application/json')
    }

    return fetch(input, {
      ...init,
      headers,
    })
  }
}

function BarList({
  title,
  subtitle,
  items,
  emptyLabel,
}: {
  title: string
  subtitle?: string
  items: Array<{ label: string; value: number; meta?: string }>
  emptyLabel: string
}) {
  const maxValue = Math.max(...items.map((item) => item.value), 0)

  return (
    <article className="vintraAdminChartCard">
      <div className="vintraAdminSectionHeader">
        <div>
          <h3>{title}</h3>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
      </div>
      {items.length ? (
        <div className="vintraAdminBarList">
          {items.map((item, index) => (
            <div key={`${item.label}-${index}`} className="vintraAdminBarRow">
              <div className="vintraAdminBarLabel">
                <strong>{item.label}</strong>
                {item.meta ? <span>{item.meta}</span> : null}
              </div>
              <div className="vintraAdminBarTrack">
                <div
                  className="vintraAdminBarFill"
                  style={{ width: `${getPercent(item.value, maxValue)}%` }}
                />
              </div>
              <strong className="vintraAdminBarValue">{formatNumber(item.value)}</strong>
            </div>
          ))}
        </div>
      ) : (
        <div className="vintraAdminChartEmpty">{emptyLabel}</div>
      )}
    </article>
  )
}

function SummaryStat({
  icon,
  label,
  value,
  hint,
}: {
  icon: ReactElement
  label: string
  value: string | number
  hint?: string
}) {
  return (
    <article className="vintraAdminStatCard">
      {icon}
      <span>{label}</span>
      <strong>{value}</strong>
      {hint ? <small>{hint}</small> : null}
    </article>
  )
}

function HealthTimeline({
  items,
  uptimePercent,
}: {
  items: VintraHealth['fallbackModels']
  uptimePercent: number
}) {
  const total = items.length || 1
  const onlineCount = items.filter((item) => item.status === 'online').length
  const degradedCount = items.filter((item) => item.status === 'degraded').length
  const offlineCount = items.filter((item) => item.status === 'offline').length

  return (
    <div className="vintraAdminHealthTimeline">
      <div className="vintraAdminHealthMeter" aria-hidden="true">
        {items.length ? (
          items.map((item) => (
            <span key={item.model} className={`vintraAdminHealthCell status-${item.status}`} />
          ))
        ) : (
          <span className="vintraAdminHealthCell status-offline" />
        )}
      </div>
      <div className="vintraAdminHealthMeta">
        <strong>{Math.max(0, Math.min(100, uptimePercent))}%</strong>
        <span>
          {onlineCount} online, {degradedCount} degraded, {offlineCount} offline
        </span>
      </div>
      <div className="vintraAdminHealthLabels">
        {items.length ? (
          items.map((item) => (
            <span key={item.model} className={`vintraAdminStatus status-${item.status}`}>
              {item.model}
            </span>
          ))
        ) : (
          <span className="vintraAdminStatus status-offline">No model data</span>
        )}
      </div>
    </div>
  )
}

function TestChat({ request, businessId, widget, draft, dirty, onRevoked }: {
  request: ReturnType<typeof useVintraFetch>
  businessId: string
  widget: SetupWidget
  draft: DraftState
  dirty: boolean
  onRevoked: () => void
}) {
  const [input, setInput] = useState('')
  const [history, setHistory] = useState<{ role: 'user' | 'assistant'; text: string }[]>([])
  const [waiting, setWaiting] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const thread = useRef<HTMLDivElement>(null)
  const current = useRef<AbortController | null>(null)
  const useSaved = saved || !dirty
  const shown = useSaved ? draftFor(widget) : draft
  function reset() {
    current.current?.abort()
    setWaiting(false)
    setHistory(items => items.length ? [] : items)
    setError('')
  }
  // Never feed answers from the previous configuration into a new preview.
  const previewDraft = useSaved ? null : draft
  useEffect(() => { reset() }, [previewDraft])
  useEffect(() => () => current.current?.abort(), [])
  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight
  }, [history, waiting, error])
  async function ask(question: string) {
    const message = question.trim()
    if (!message || waiting) return
    const controller = new AbortController()
    current.current = controller
    setError('')
    setInput('')
    setWaiting(true)
    setHistory([...history, { role: 'user', text: message }])
    try {
      const response = await request('/api/vintra-admin/businesses/' + encodeURIComponent(businessId) + '/preview', {
        method: 'POST', signal: controller.signal, body: JSON.stringify({
          ...changedSettings(widget, shown), history: history.slice(-8), message,
        }),
      })
      const result = await response.json()
      if (controller.signal.aborted) return
      if (response.status === 403) { onRevoked(); return }
      if (!response.ok || !result.reply) throw new Error(result.error || 'Kunne ikke teste boten.')
      setHistory(items => [...items, { role: 'assistant', text: result.reply }])
    } catch (e) {
      if (!controller.signal.aborted) {
        setHistory(history)
        setInput(message)
        setError(e instanceof Error ? e.message : 'Prøv igjen')
      }
    } finally {
      if (!controller.signal.aborted) setWaiting(false)
    }
  }
  const suggestions = shown.faqSuggestionsEnabled && shown.faqSuggestions.trim() ? shown.faqSuggestions.split('\n').filter(Boolean).slice(0, 3) :
    ['Hva tilbyr dere?', 'Når har dere åpent?', 'Hva koster det?']
  return <aside className="vdTest" aria-label="Testchat">
    <header><span className="vdBot"><FiMessageCircle /></span>
      <div><strong>Test boten</strong><small>{useSaved ? 'Lagret oppsett' : 'Utkast'} · {shown.name}</small></div>
      <button type="button" aria-label="Ny testsamtale" title="Ny testsamtale" onClick={reset}><FiRefreshCcw /></button>
    </header>
    {dirty && <div className="vdModes">
      <button aria-pressed={!saved} onClick={() => { reset(); setSaved(false) }}>Utkast</button>
      <button aria-pressed={saved} onClick={() => { reset(); setSaved(true) }}>Lagret</button>
    </div>}
    <div ref={thread} className="vdThread" role="log" aria-live="polite">
      {!shown.assistantEnabled && <small>AI er av på nettsiden. Her kan du fortsatt prøve svarene.</small>}
      {!history.length && <>
        <span className="vdBubble">{shown.welcome || 'Hei! Hva kan jeg hjelpe deg med?'}</span>
        <div className="vdSuggestions">{suggestions.map((q, i) => <button key={i} onClick={() => void ask(q)}>{q}</button>)}</div>
      </>}
      {history.map((entry, i) => <span key={i} className={'vdBubble ' + entry.role}>{entry.text}</span>)}
      {waiting && <span className="vdBubble">Skriver …</span>}
      {error && <p role="alert">{error}</p>}
    </div>
    <form onSubmit={e => { e.preventDefault(); void ask(input) }}>
      <input aria-label="Testspørsmål" maxLength={2000} placeholder="Still et spørsmål …" value={input} disabled={waiting} onChange={e => setInput(e.target.value)} />
      <button aria-label="Send testspørsmål" disabled={waiting || !input.trim()}><FiArrowUp /></button>
    </form>
    <small>Testen bruker ikke kundens kvote og havner ikke i innboksen.</small>
  </aside>
}

function PlanEditor({ setup, name, busy, change }: { setup: Setup; name: string; busy: boolean; change: (plan: string) => void }) {
  const [choice, setChoice] = useState(setup.plan)
  const rank = (plan: string) => PLAN_OPTIONS.findIndex(item => item.value === plan)
  const downgrade = rank(choice) < rank(setup.plan)
  return <div className="vdPlan">
    <h3>Tilgang for {name}</h3>
    <p>Endre hvilke funksjoner kunden får. Ingen kort belastes, og Stripe-abonnementet fortsetter som før.</p>
    <div className="vdPlans">
      {PLAN_OPTIONS.map(item => {
        const limit = PLANS[item.value as keyof typeof PLANS]
        return <button key={item.value} aria-pressed={choice === item.value} disabled={busy || rank(item.value) < rank(setup.paid)}
          onClick={() => setChoice(item.value)}>
          <strong>{item.label}{choice === item.value && <FiCheck />}</strong>
          <span>{limit.widgets} {limit.widgets === 1 ? 'bot' : 'boter'} · {limit.members} {limit.members === 1 ? 'bruker' : 'brukere'}</span>
          <span>{limit.conversations} samtaler per dag</span>
          <small>{item.value === setup.plan ? 'Aktiv nå' : item.value === setup.paid ? 'Grunnplan' : 'Manuell tilgang'}</small>
        </button>
      })}
    </div>
    {setup.paid !== 'free' && <p>Kunden betaler for {planLabel(setup.paid)}. Denne tilgangen kan bare reduseres via Stripe.</p>}
    {setup.manual && <p>Manuell tilgang gjelder til den endres eller fjernes.</p>}
    {downgrade && <p role="alert">Ekstra brukere og boter over den nye grensen mister tilgang. Ingen data slettes.</p>}
    <button className="vdPrimary" disabled={busy || (choice === setup.plan && !(setup.manual && choice === setup.paid))} onClick={() => change(choice)}>
      {busy ? 'Lagrer …' : choice === setup.paid && setup.manual ? 'Fjern manuell tilgang' : 'Bytt til ' + planLabel(choice)}
    </button>
  </div>
}

function planLabel(plan: string) { return PLAN_OPTIONS.find(p => p.value === plan)?.label || plan }

export default function VintraAdminClient({ embedded = false, reviewInbox: providedInbox }: { embedded?: boolean; reviewInbox?: ReturnType<typeof useReviewInbox> }) {
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  const [season, setSeason] = useState<SiteSeason>('standard')
  const [seasonSaving, setSeasonSaving] = useState(false)
  const [businessSearch, setBusinessSearch] = useState('')
  useEffect(() => {
    const sync = () => setTheme(resolveAppThemePreference())
    sync()
    window.addEventListener(APP_THEME_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => { window.removeEventListener(APP_THEME_EVENT, sync); window.removeEventListener('storage', sync) }
  }, [])
  const { firebaseUser, business, dbUser, loading, logout } = useAuth()
  const { language } = useVintraLanguage()
  const [reviewSource, setReviewSource] = useState<ReviewSource>('platform')
  const ownWidget = business?.chatWidgets?.find(widget => widget.widgetKey === business.activeChatWidgetKey) || business?.chatWidgets?.[0]
  const ownReviewsEnabled = getWorkspaceFeatures(ownWidget).reviews
  const router = useRouter()
  const [summary, setSummary] = useState<VintraSummary | null>(null)
  const [selectedBusinessId, setSelectedBusinessId] = useState<string | null>(null)
  const [draft, setDraft] = useState<DraftState | null>(null)
  const [newCategoryName, setNewCategoryName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [statusMessage, setStatusMessage] = useState('')
  const [activeTab, setActiveTab] = useState<VintraTab>('businesses')
  const deletionInProgress = useRef(false)
  const [confirmBusinessDelete, setConfirmBusinessDelete] = useState(false)
  const [confirmUserDelete, setConfirmUserDelete] = useState<Record<string, boolean>>({})
  const [confirmCategoryDelete, setConfirmCategoryDelete] = useState<Record<string, boolean>>({})
  const [healthTestModel, setHealthTestModel] = useState(DEFAULT_MODEL)

  const vintraFetch = useVintraFetch(firebaseUser)
  const isAllowed = useVintraAccess(firebaseUser)
  const localInbox = useReviewInbox({ businessId: dbUser?.businessId, widgetKey: ownWidget?.widgetKey || '', reviewsEnabled: !embedded && ownReviewsEnabled, vintraAccess: !embedded && isAllowed === true })
  const reviewInbox = providedInbox || localInbox

  useEffect(() => {
    let active = true
    void fetch('/api/vintra-admin/season', { cache: 'no-store' })
      .then(async (response) => {
        const payload = await response.json() as { season?: unknown; error?: string }
        if (!response.ok) throw new Error(payload.error || 'Could not load site season')
        if (active) setSeason(normalizeSiteSeason(payload.season))
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Could not load site season')
      })
    return () => { active = false }
  }, [])

  const selectedBusiness = useMemo(() => {
    if (!summary?.businesses.length) return null
    return summary.businesses.find((business) => business.id === selectedBusinessId) || summary.businesses[0]
  }, [selectedBusinessId, summary?.businesses])

  const modelHealthMap = useMemo(() => {
    return new Map((summary?.health.fallbackModels || []).map((entry) => [entry.model, entry.status] as const))
  }, [summary?.health.fallbackModels])

  useEffect(() => {
    if (!summary?.health.primaryModel) return
    setHealthTestModel((current) => current || summary.health.primaryModel)
  }, [summary?.health.primaryModel])

  useEffect(() => {
    if (!loading && !firebaseUser) {
      router.replace('/auth/login')
      return
    }

    if (!loading && firebaseUser && isAllowed === false) {
      router.replace('/admin')
    }
  }, [firebaseUser, isAllowed, loading, router])

  const [setup, setSetup] = useState<Setup | null>(null)
  const [widgetId, setWidgetId] = useState('')
  const [reloadSetup, setReloadSetup] = useState(0)
  const savedSelection = useRef<{ businessId: string; widgetId: string } | null>(null)
  const [caseId, setCaseId] = useState('')
  const [authorized, setAuthorized] = useState(false)
  const instruction = { caseId: caseId.trim(), authorized }
  const canAct = authorized && /^[\w-]{3,48}$/.test(instruction.caseId)
  const currentId = selectedBusiness?.id
  const widget = currentId === setup?.businessId ? setup?.widgets.find(w => w.id === widgetId) : undefined
  const dirty = !!widget && !!draft && JSON.stringify(draft) !== JSON.stringify(draftFor(widget))
  const mayDiscard = () => !dirty || window.confirm('Forkaste ulagrede endringer?')

  const [pane, setPane] = useState<'bot' | 'plan' | 'account'>('bot')
  const [step, setStep] = useState<'facts' | 'voice' | 'advanced'>('facts')
  const studio = useRef<HTMLDivElement>(null)
  const [onlyGranted, setOnlyGranted] = useState(false)
  const customers = (summary?.businesses || []).filter(b =>
    (!onlyGranted || b.supportAllowed) && [b.name, b.email, ...b.users.flatMap(u => [u.displayName, u.email])]
      .join(' ').toLowerCase().includes(businessSearch.trim().toLowerCase()))
  const needsSetup = widget?.assistant.setupCompleted === false || widget?.id === ''
  const refreshCustomer = () => {
    if (!mayDiscard()) return
    setError(''); setStatusMessage(''); setReloadSetup(n => n + 1)
    void loadSummary()
  }
  function openPane(next: typeof pane) {
    if (pane === next || busy || !mayDiscard()) return
    if (widget) setDraft(draftFor(widget))
    setPane(next); setStatusMessage(''); setError('')
  }
  function toggle(field: 'contactEnabled' | 'humanSupportEnabled' | 'assistantEnabled' | 'faqSuggestionsEnabled' | 'replyInUserLanguage' | 'forceSelectedModelOnly', label: string) {
    return draft && <label className="vdToggle">{label}<input type="checkbox" role="switch" checked={draft[field]}
      onChange={event => setDraft({ ...draft, [field]: event.target.checked })} /></label>
  }
  const changePlan = async (plan: string) => {
    if (busy || !setup || currentId !== setup.businessId) return
    setError(''); setStatusMessage(''); setBusy(true)
    try {
      const response = await vintraFetch('/api/vintra-admin/businesses/' + encodeURIComponent(setup.businessId), {
        method: 'PATCH', body: JSON.stringify({ action: 'plan', plan, confirm: true, planRevision: setup.planRevision }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Kunne ikke endre planen.')
      setStatusMessage('Tilgang oppdatert til ' + planLabel(plan) + ' for ' + selectedBusiness?.name + '.')
      setReloadSetup(n => n + 1)
      await loadSummary()
    } catch (e) { setError(e instanceof Error ? e.message : 'Kunne ikke endre planen.') }
    finally { setBusy(false) }
  }

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = true }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  useEffect(() => {
    if (!statusMessage) return
    const id = window.setTimeout(() => setStatusMessage(''), 4500)
    return () => window.clearTimeout(id)
  }, [statusMessage])

  useEffect(() => {
    if (!currentId || activeTab !== 'businesses' || !isAllowed || !firebaseUser) return
    const controller = new AbortController()
    setSetup(null)
    setDraft(null)
    void vintraFetch('/api/vintra-admin/businesses/' + encodeURIComponent(currentId), {
      signal: controller.signal, cache: 'no-store',
    }).then(async response => {
      const payload = await response.json() as Setup & { error?: string }
      if (!response.ok) throw new Error(payload.error || 'Kunne ikke hente oppsett.')
      if (controller.signal.aborted || currentId !== payload.businessId) return
      const saved = savedSelection.current
      const first = (saved?.businessId === currentId && payload.widgets.find(w => w.id === saved.widgetId))
        || payload.widgets.find(w => w.id === payload.activeId) || payload.widgets[0]
      savedSelection.current = null
      setSetup(payload)
      setWidgetId(first?.id || '')
      setDraft(first ? draftFor(first) : null)
    }).catch((e: Error) => { if (!controller.signal.aborted) setError(e.message) })
    return () => controller.abort()
  }, [currentId, activeTab, reloadSetup, firebaseUser, isAllowed])

  useEffect(() => {
    setAuthorized(false)
    setCaseId('')
    setNewCategoryName('')
    setConfirmBusinessDelete(false)
    setConfirmUserDelete({})
    setConfirmCategoryDelete({})
  }, [currentId, activeTab, pane])

  useEffect(() => {
    deletionInProgress.current = busy || confirmBusinessDelete || Object.values(confirmUserDelete).some(Boolean) || Object.values(confirmCategoryDelete).some(Boolean)
  }, [busy, confirmBusinessDelete, confirmUserDelete, confirmCategoryDelete])

  const buildSummaryUrl = (model?: string | null, strictModelOnly = false) => {
    const params = new URLSearchParams()
    if (activeTab === 'businesses') params.set('light', '1')
    const nextModel = String(model || '').trim()
    if (nextModel) params.set('model', nextModel)
    if (strictModelOnly) params.set('strict', '1')
    const query = params.toString()
    return query ? `/api/vintra-admin/summary?${query}` : '/api/vintra-admin/summary'
  }

  const saveSeason = async (nextSeason: SiteSeason) => {
    setSeasonSaving(true)
    setError('')
    setStatusMessage('')
    try {
      const response = await vintraFetch('/api/vintra-admin/season', {
        method: 'PUT',
        body: JSON.stringify({ season: nextSeason }),
      })
      const payload = await response.json() as { season?: SiteSeason; error?: string }
      if (!response.ok) throw new Error(payload.error || 'Could not save site season')
      setSeason(payload.season || nextSeason)
      setStatusMessage('Season saved.')
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save site season')
    } finally {
      setSeasonSaving(false)
    }
  }

  const loadSummary = async (model?: string | null, strictModelOnly = false) => {
    if (!firebaseUser) return
    setBusy(true)
    setError('')

    try {
      const response = await vintraFetch(buildSummaryUrl(model, strictModelOnly))
      const payload = (await response.json()) as VintraSummary & { error?: string }

      if (!response.ok) {
        throw new Error(payload.error || 'Could not load Vintra summary')
      }

      setSummary(payload)
      setSelectedBusinessId((current) => current || payload.businesses[0]?.id || null)
    } catch (fetchError) {
      setError(fetchError instanceof Error ? fetchError.message : 'Could not load Vintra summary')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!firebaseUser || !isAllowed) return
    void loadSummary()
    const interval = window.setInterval(() => {
      if (deletionInProgress.current || document.hidden) return
      void loadSummary()
    }, 30000)

    return () => window.clearInterval(interval)
  }, [firebaseUser, isAllowed, activeTab])

  useEffect(() => {
    if (setup && currentId === setup.businessId && selectedBusiness?.supportAllowed !== setup.allowed) {
      setReloadSetup(n => n + 1)
    }
  }, [selectedBusiness?.supportAllowed])

  const saveBusiness = async () => {
    if (!selectedBusiness || !draft || !widget || busy || !setup?.allowed || (!dirty && !needsSetup)) return
    setBusy(true)
    setStatusMessage('')
    setError('')
    try {
      const response = await vintraFetch('/api/vintra-admin/businesses/' + encodeURIComponent(selectedBusiness.id), {
        method: 'PATCH',
        body: JSON.stringify(changedSettings(widget, needsSetup ? { ...draft, setupCompleted: true } : draft)),
      })
      const payload = await response.json()
      if (response.status === 403) setReloadSetup(n => n + 1)
      if (!response.ok) throw new Error(payload.error || 'Kunne ikke lagre.')
      savedSelection.current = { businessId: selectedBusiness.id, widgetId: payload.widgetId || widget.id }
      setStatusMessage('Lagret endringer for ' + selectedBusiness.name + ' · ' + widget.label)
      setReloadSetup(n => n + 1)
      await loadSummary()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Kunne ikke lagre.')
    } finally {
      setBusy(false)
    }
  }

  const copyText = async (text: string, message: string) => {
    try { await navigator.clipboard.writeText(text); setStatusMessage(message) }
    catch { window.prompt('Kopier teksten', text) }
  }
  const copyHelpLink = async (install = false) => {
    const text = install
      ? '<script defer src="https://chat.vintrastudio.com/widget/' + encodeURIComponent(widget?.id || '') + '.js"></script>'
      : window.location.origin + '/auth/forgot-password'
    await copyText(text, install ? 'Installasjonskoden er kopiert.' : 'Lenken til passordbytte er kopiert.')
  }

  const deleteBusiness = async () => {
    if (!selectedBusiness || !confirmBusinessDelete || busy) return
    if (!canAct) {
      setError('Oppgi en gyldig saksreferanse og bekreft det dokumenterte oppdraget øverst i Konto før du sletter.')
      document.getElementById('vintraAdminCaseId')?.focus()
      return
    }
    const target = selectedBusiness.name || selectedBusiness.id
    if (!mayDiscard() || window.prompt('Skriv «' + target + '» for å slette bedriften og tilhørende kontoer permanent.') !== target) return
    setBusy(true)
    setStatusMessage('')
    setError('')

    try {
      const response = await vintraFetch(`/api/vintra-admin/businesses/${selectedBusiness.id}`, {
        method: 'DELETE',
        body: JSON.stringify({ ...instruction, target, confirm: true }),
      })

      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error || 'Could not delete business')

      setSummary(current => current ? { ...current, businesses: current.businesses.filter(business => business.id !== selectedBusiness.id) } : current)
      setStatusMessage('Bedriften er slettet. Delte kontoer og Vintra-administratorer er beholdt.')
      setConfirmBusinessDelete(false)
      setSelectedBusinessId(null)
      await loadSummary()
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Kunne ikke slette bedriften.')
      setReloadSetup(n => n + 1)
    } finally {
      setBusy(false)
    }
  }

  const addCategory = async () => {
    if (!selectedBusiness || !newCategoryName.trim() || !canAct || busy) return
    setBusy(true)
    setStatusMessage('')

    try {
      const response = await vintraFetch(`/api/vintra-admin/businesses/${selectedBusiness.id}/categories`, {
        method: 'POST',
        body: JSON.stringify({ ...instruction, name: newCategoryName.trim() }),
      })

      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error || 'Could not add category')

      setNewCategoryName('')
      setStatusMessage('Kategori lagt til.')
      await loadSummary()
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Could not add category')
    } finally {
      setBusy(false)
    }
  }

  const removeCategory = async (categoryId: string) => {
    if (!selectedBusiness || !confirmCategoryDelete[categoryId] || busy || !canAct) return
    setBusy(true)
    setStatusMessage('')

    try {
      const response = await vintraFetch(`/api/vintra-admin/businesses/${selectedBusiness.id}/categories`, {
        method: 'DELETE',
        body: JSON.stringify({ ...instruction, categoryId, confirm: confirmCategoryDelete[categoryId] }),
      })

      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error || 'Could not remove category')

      setStatusMessage('Kategorien er slettet fra bedriftens database.')
      setConfirmCategoryDelete((current) => ({ ...current, [categoryId]: false }))
      await loadSummary()
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Could not remove category')
    } finally {
      setBusy(false)
    }
  }

  const removeUser = async (userId: string) => {
    if (!selectedBusiness || !confirmUserDelete[userId] || busy || !canAct) return
    const user = selectedBusiness.users.find(u => u.id === userId)
    if (!user) return
    const target = user.email || userId
    if (window.prompt('Skriv «' + target + '» for å slette brukeren fra ' + selectedBusiness.name + '. Innloggingen slettes ved siste medlemskap.') !== target) return
    setBusy(true)
    setStatusMessage('')

    try {
      const response = await vintraFetch(`/api/vintra-admin/businesses/${selectedBusiness.id}/users/${userId}`, {
        method: 'DELETE',
        body: JSON.stringify({ ...instruction, target, confirm: true }),
      })

      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error || 'Could not remove user')

      setStatusMessage(payload.accountDeleted ? 'Brukerdata og innloggingskonto er slettet.' : 'Medlemskapet er slettet. Brukeren har fortsatt tilgang til andre bedrifter.')
      setConfirmUserDelete((current) => ({ ...current, [userId]: false }))
      await loadSummary()
    } catch (nextError) {
      await loadSummary()
      setError(nextError instanceof Error ? nextError.message : 'Kunne ikke slette brukeren.')
    } finally {
      setBusy(false)
    }
  }

  const businessBars =
    summary?.businesses
      .slice()
      .sort((a, b) => (b.chatCount + b.userCount) - (a.chatCount + a.userCount))
      .slice(0, 6)
      .map((business) => ({
        label: business.name,
        value: business.chatCount + business.userCount,
        meta: `${business.userCount} users • ${business.chatCount} chats`,
      })) || []

  const dailyUsageBars = summary
    ? Object.entries(summary.analytics.dailyConversationCounts)
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(-7)
        .map(([day, count]) => ({ label: day, value: Number(count || 0), meta: 'sessions' }))
    : []

  const modelBars =
    summary?.analytics.modelUsage.length
      ? summary.analytics.modelUsage.map((entry) => ({ label: entry.model, value: entry.count, meta: 'AI requests' }))
      : summary?.analytics.configuredModels.map((entry) => ({ label: entry.model, value: entry.count, meta: 'configured' })) || []

  const countryBars =
    summary?.analytics.topCountries.map((entry) => ({ label: entry.code, value: entry.count, meta: 'visits' })) || []

  const totalCategories = summary?.businesses.reduce((sum, business) => sum + business.categories.length, 0) || 0

  if (loading || isAllowed === null) {
    return (
      <main className={`workspaceTheme vintraAdminShell ${embedded ? "vintraAdminEmbedded" : ""}`} data-admin-theme={theme}>
        <div className="vintraAdminLoading"><LoadingAnimation label="Loading Vintra admin…" /></div>
      </main>
    )
  }

  if (!firebaseUser) {
    return (
      <main className={`workspaceTheme vintraAdminShell ${embedded ? "vintraAdminEmbedded" : ""}`} data-admin-theme={theme}>
        <div className="vintraAdminGuard">
          <FiShield />
          <h1>Sign in required</h1>
          <p>You need a Vintra account to access this console.</p>
        </div>
      </main>
    )
  }

  if (!isAllowed) {
    return (
      <main className={`workspaceTheme vintraAdminShell ${embedded ? "vintraAdminEmbedded" : ""}`} data-admin-theme={theme}>
        <div className="vintraAdminGuard">
          <FiSlash />
          <h1>Access denied</h1>
          <p>Kun godkjente Vintra-administratorer har tilgang her.</p>
        </div>
      </main>
    )
  }

  return (
    <main className={`workspaceTheme vintraAdminShell ${embedded ? "vintraAdminEmbedded" : ""}`} data-admin-theme={theme}>
      <section className="vintraAdminHero">
        <div>
          <h1><span className="vdLogo"><FiLayers /></span> Vintra <span>Admin</span></h1>
        </div>
        <div className="vintraAdminHeroActions">
          {!embedded && <><Link className="vintraAdminButton secondary" href="/admin">Til adminpanelet</Link><button className="vintraAdminButton secondary" onClick={() => writeAppThemePreference(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? 'Lys modus' : 'Mørk modus'}</button></>}
          <button type="button" className="vintraAdminButton secondary" onClick={activeTab === 'businesses' ? refreshCustomer : () => void loadSummary()} disabled={busy}>
            <FiRefreshCcw /> Oppdater
          </button>
        </div>
      </section>

      <nav className="vintraAdminTabs" aria-label="Vintra admin sections">
        {TAB_LABELS.filter(tab => !embedded || tab.id !== 'feedback').map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`vintraAdminTab ${activeTab === tab.id ? 'active' : ''}`}
            aria-current={activeTab === tab.id ? 'page' : undefined}
            disabled={busy}
            onClick={() => { if (activeTab === tab.id || mayDiscard()) setActiveTab(tab.id) }}
          >
            {tab.icon}
            <span>{tab.label}</span>
            {tab.id === 'feedback' && reviewInbox.widgetUnread + reviewInbox.platformUnread > 0 && <b className="feedbackNewBadge">{reviewInbox.widgetUnread + reviewInbox.platformUnread}</b>}
          </button>
        ))}
      </nav>

      {activeTab === 'feedback' && <AdminFeedbackPanel selectedWidgetKey={ownWidget?.widgetKey || ''} showReviews={ownReviewsEnabled} vintraAccess inbox={reviewInbox} source={reviewSource} onSourceChange={setReviewSource}/>}
      {!embedded && <ReviewAlerts key={firebaseUser.uid} widgetEntries={reviewInbox.widgetEntries} platformEntries={reviewInbox.platformEntries} no={language === 'no'} onOpen={source => { if (mayDiscard()) { setReviewSource(source); setActiveTab('feedback') } }}/>}
      {activeTab !== 'businesses' && activeTab !== 'feedback' && <section className="vintraAdminStats">
        <SummaryStat icon={<FiDatabase />} label="Businesses" value={summary?.totals.businesses ?? 0} />
        <SummaryStat icon={<FiUsers />} label="Users" value={summary?.totals.users ?? 0} />
        <SummaryStat icon={<FiActivity />} label="Chats" value={summary?.totals.chats ?? 0} />
        <SummaryStat
          icon={<FiTool />}
              label="Cloudflare Workers AI"
          value={summary?.health.model || 'Unknown'}
          hint={getHealthLabel(summary?.health.status)}
        />
      </section>}

      {activeTab === 'errors' && (
        <section className="vintraAdminCard">
          <h2>Feilanalyse</h2>
          <p>De siste {summary?.customerErrors?.length || 0} rapporterte feilene (maks 200). Nettleserrapporter er ikke bekreftede driftsfeil.</p>
          {!summary?.customerErrors?.length ? <p>Ingen feil er registrert.</p> : <>
            <ul>{Object.entries(summary.customerErrors.reduce<Record<string, number>>((counts, error) => { counts[error.code] = (counts[error.code] || 0) + 1; return counts }, {})).sort((a, b) => b[1] - a[1]).map(([code, count]) => <li key={code}>{code}: {count}</li>)}</ul>
            <div style={{ overflowX: 'auto' }}><table><caption>Siste rapporterte feil</caption><thead><tr><th scope="col">Tidspunkt</th><th scope="col">Handling</th><th scope="col">Feilkode</th></tr></thead><tbody>{summary.customerErrors.map(error => <tr key={error.id}><td>{formatDate(error.createdAt)}</td><td>{error.source}</td><td>{error.code}</td></tr>)}</tbody></table></div>
          </>}
        </section>
      )}
      {activeTab === 'overview' ? (
        <section className="vintraAdminPanel vintraAdminDetails">
          <div className="vintraAdminSectionHeader">
            <div>
              <h2>Overview</h2>
              <p>Database totals, AI usage, and recent activity snapshots.</p>
            </div>
            <span className="vintraAdminBadge">Last activity {formatDate(summary?.latestActivity)}</span>
          </div>

          <section className="vintraAdminSeasonCard" aria-labelledby="vintraAdminSeasonTitle">
            <div>
              <h3 id="vintraAdminSeasonTitle">Website season</h3>
              <p>Choose the seasonal look shown to everyone on the public site.</p>
            </div>
            <label className="vintraAdminSeason">
              <span>Seasonal theme</span>
              <select
                value={season}
                disabled={seasonSaving}
                onChange={(event) => void saveSeason(event.target.value as SiteSeason)}
              >
                <option value="standard">Standard</option>
                <option value="winter">Winter</option>
                <option value="halloween">Halloween</option>
                <option value="summer">Summer</option>
                <option value="easter">Easter</option>
              </select>
            </label>
          </section>

          <div className="vintraAdminChartsGrid">
            <BarList
              title="Businesses"
              subtitle="Largest accounts by combined users and chats."
              items={businessBars}
              emptyLabel="No businesses yet."
            />
            <BarList
              title="AI activity"
              subtitle="Cloudflare Workers AI requests and model usage across the database."
              items={modelBars}
              emptyLabel="No AI usage yet."
            />
            <BarList
              title="Weekly sessions"
              subtitle="Conversation volume from the last range in storage."
              items={dailyUsageBars}
              emptyLabel="No timeline data yet."
            />
            <BarList
              title="Top countries"
              subtitle="Country spread from recent chats."
              items={countryBars}
              emptyLabel="No country data yet."
            />
          </div>
        </section>
      ) : null}

      {activeTab === 'businesses' ? (
        <section className="vdDesk">
          <aside className="vdDirectory">
            <div className="vdRow"><h2>Kunder</h2><span>{summary?.businesses.length ?? 0}</span></div>
            <label className="vdSearch"><FiSearch /><input aria-label="Søk etter bedrift eller bruker" type="search" value={businessSearch} onChange={e => setBusinessSearch(e.target.value)} placeholder="Navn eller e-post" /></label>
            <div className="vdFilter">
              <button aria-pressed={!onlyGranted} onClick={() => setOnlyGranted(false)}>Alle</button>
              <button aria-pressed={onlyGranted} onClick={() => setOnlyGranted(true)}>Med fullmakt</button>
            </div>
            <div className="vdClients">
              {customers.map(b => <button key={b.id} className="vdClient" aria-pressed={currentId === b.id} disabled={busy}
                onClick={() => {
                  if (b.id !== currentId && mayDiscard()) {
                    setError(''); setStatusMessage(''); setPane('bot'); setStep('facts'); setSelectedBusinessId(b.id)
                  }
                }}>
                <span className="vdAvatar">{initials(b.name || b.email)}</span>
                <span><strong>{b.name || b.email}</strong><small>{planLabel(b.plan)} · {b.deleting ? 'Slettes' : b.supportAllowed ? 'Tilgang gitt' : 'Uten fullmakt'}</small></span>
                {b.supportAllowed ? <FiCheckCircle className="vdGranted" /> : <FiLock />}
              </button>)}
              {!customers.length && <p>{summary ? 'Ingen treff' : 'Henter kunder …'}</p>}
            </div>
          </aside>
          <section className="vdMain">
            {selectedBusiness && setup?.businessId === selectedBusiness.id ? (<>
              <header className="vdClientHeader">
                <div className="vdIdentity">
                  <span className="vdAvatar">{initials(selectedBusiness.name)}</span>
                  <div><h2>{selectedBusiness.name || selectedBusiness.email}</h2><p>{selectedBusiness.email}</p></div>
                  <button className="vdTier" onClick={() => openPane('plan')}>{planLabel(setup.plan)} <FiChevronRight /></button>
                </div>
                <div className="vdRow">
                  <nav className="vdSubnav" aria-label="Kundeverktøy">
                    <button aria-pressed={pane === 'bot'} onClick={() => openPane('bot')}><FiMessageCircle /> Chatbot</button>
                    <button aria-pressed={pane === 'plan'} onClick={() => openPane('plan')}><FiCreditCard /> Plan</button>
                    <button aria-pressed={pane === 'account'} onClick={() => openPane('account')}><FiUsers /> Konto</button>
                  </nav>
                  <span className={setup.allowed ? 'vdAccess on' : 'vdAccess'}><FiShield />{setup.deleting ? 'Sletting pågår' : setup.allowed ? 'Tilgang gitt' : 'Fullmakt mangler'}</span>
                </div>
              </header>
              {pane === 'plan' && !setup.deleting && <PlanEditor key={setup.planRevision} setup={setup} name={selectedBusiness.name} busy={busy} change={changePlan} />}
              {pane !== 'account' && setup.deleting && <div className="vdLock"><FiTrash2 /><h3>Sletting pågår</h3><p>Gå til Konto for å fullføre slettingen.</p></div>}
              {pane === 'bot' && !setup.deleting && !setup.allowed && <div className="vdLock">
                <span className="vdSymbol"><FiLock /></span>
                <h3>Be eieren om fullmakt</h3>
                <p>Send innstillingslenken til eieren av {selectedBusiness.name}. Be dem slå på «Fullmakt til Vintra» for å åpne boten her.</p>
                <div className="vdActions">
                  <button className="vdPrimary" onClick={() => void copyText(window.location.origin + '/admin?section=settings#vintra-access', 'Lenken til innstillinger er kopiert.')}><FiCopy /> Kopier lenke</button>
                  <button className="vdSecondary" onClick={refreshCustomer}><FiRefreshCcw /> Sjekk tilgang</button>
                </div>
              </div>}
              {pane === 'bot' && setup.allowed && widget && draft && <>
                <div className="vdToolbar">
                  <label className="vdPicker"><FiLayers /><select aria-label="Velg chatbot" disabled={busy} value={widgetId} onChange={event => {
                    const next = setup.widgets.find(w => w.id === event.target.value)
                    if (!next || !mayDiscard()) return
                    setWidgetId(next.id); setDraft(draftFor(next)); setError(''); setStatusMessage(''); setStep('facts')
                  }}>
                    {setup.widgets.map(w => <option key={w.id} value={w.id}>{w.label === 'Main widget' ? 'Hovedchat' : w.label}</option>)}
                  </select></label>
                  <div className="vdActions">
                    <button className="vdSecondary vdJump" onClick={() => studio.current?.querySelector('.vdTest')?.scrollIntoView({block: 'center'})}><FiMessageCircle /> Test</button>
                    {widget.id && <button className="vdSecondary" onClick={() => void copyHelpLink(true)}><FiCode /> Installasjonskode</button>}
                    {dirty && <button className="vdText" disabled={busy} onClick={() => setDraft(draftFor(widget))}>Forkast</button>}
                    <button className="vdPrimary" onClick={saveBusiness} disabled={busy || (!dirty && !needsSetup)}>
                      {busy ? 'Lagrer …' : needsSetup ? 'Fullfør oppsett' : dirty ? 'Lagre endringer' : <><FiCheck /> Lagret</>}
                    </button>
                  </div>
                </div>
                <div className="vdStudio" ref={studio}>
                  <div className="vdEditor">
                    <nav className="vdSteps" aria-label="Botoppsett">
                      <button aria-pressed={step === 'facts'} onClick={() => setStep('facts')}>Kunnskap</button>
                      <button aria-pressed={step === 'voice'} onClick={() => setStep('voice')}>Svar og stil</button>
                      <button aria-pressed={step === 'advanced'} onClick={() => setStep('advanced')}>Innstillinger</button>
                    </nav>
                    <fieldset disabled={busy}>
                    {step === 'facts' && <>
                      <h3>Hva skal boten vite?</h3>
                      <p>Bruk kundens egne opplysninger. Prøv svarene i testchatten før du lagrer.</p>
                      {(needsSetup || !widget.assistant.enabled) && toggle('assistantEnabled', 'La AI svare på nettsiden')}
                      <label>Nettsider der boten skal vises<input placeholder="dinbedrift.no" value={draft.domains} onChange={e => setDraft({ ...draft, domains: e.target.value })} />
                        <small>{draft.domains.trim() ? 'Skill flere domener med komma. Underdomener inkluderes.' : 'Legg til et domene før installasjon. Du kan teste her uten domene.'}</small>
                      </label>
                      <label>Om bedriften<textarea rows={4} value={draft.businessContext} placeholder="Hvem hjelper bedriften, og hva gjør den?" onChange={e => setDraft({ ...draft, businessContext: e.target.value })} /></label>
                      {(Object.keys(factLabels) as Fact[]).map(key => (
                        <label key={key}>{factLabels[key]}
                          <textarea rows={key === 'offerings' ? 3 : 2} maxLength={12000} value={draft.knowledgeBase[key]} placeholder={factPlaceholders[key]}
                            onChange={e => setDraft({ ...draft, knowledgeBase: { ...draft.knowledgeBase, [key]: e.target.value } })} />
                        </label>
                      ))}
                      {toggle('contactEnabled', 'La boten dele kontaktinformasjon')}
                      <button className="vdSecondary" onClick={() => setStep('voice')}>Neste · Svar og stil <FiChevronRight /></button>
                    </>}
                    {step === 'voice' && <>
                      <h3>Slik møter boten kunden</h3>
                      <p>Hilsenen vises ved chatknappen. Tøm feltet for å skjule den.</p>
                      <label>Velkomstmelding<textarea rows={2} maxLength={350} value={draft.welcome} placeholder="Hei! Hva kan vi hjelpe deg med?" onChange={e => setDraft({ ...draft, welcome: e.target.value })} /></label>
                      <label>Svarstil<textarea rows={2} value={draft.responseStyle} placeholder="Vennlig, konkret og kortfattet" onChange={e => setDraft({ ...draft, responseStyle: e.target.value })} /></label>
                      <div className="vdChips">{['Kort og direkte', 'Varm og personlig', 'Profesjonell'].map(v => <button key={v} onClick={() => setDraft({ ...draft, responseStyle: v })}>{v}</button>)}</div>
                      {toggle('replyInUserLanguage', 'Svar på kundens språk')}
                      {toggle('faqSuggestionsEnabled', 'Vis spørsmålsforslag')}
                      {draft.faqSuggestionsEnabled && <label>Ett spørsmål per linje<textarea rows={4} value={draft.faqSuggestions} onChange={e => setDraft({ ...draft, faqSuggestions: e.target.value })} /></label>}
                      <label>Regler for svar<textarea rows={3} value={draft.restrictions} onChange={e => setDraft({ ...draft, restrictions: e.target.value })} /></label>
                      <button className="vdSecondary" onClick={() => setStep('advanced')}>Neste · Innstillinger <FiChevronRight /></button>
                    </>}
                    {step === 'advanced' && <>
                      <h3>Innstillinger for chatboten</h3>
                      {toggle('assistantEnabled', 'La AI svare på nettsiden')}
                      {toggle('humanSupportEnabled', 'Tilby hjelp fra en medarbeider')}
                      {draft.humanSupportEnabled && <>
                        <label>Nøkkelord for overføring<input value={draft.supportTriggerKeywords} onChange={e => setDraft({ ...draft, supportTriggerKeywords: e.target.value })} /></label>
                        <label>Melding ved overføring<textarea rows={3} value={draft.handoffMessage} onChange={e => setDraft({ ...draft, handoffMessage: e.target.value })} /></label>
                      </>}
                      <label>Språkmodell<select value={draft.assistantModel} onChange={e => setDraft({ ...draft, assistantModel: e.target.value })}>
                        {CLOUDFLARE_MODELS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                      </select></label>
                      {toggle('forceSelectedModelOnly', 'Bruk bare valgt modell')}
                      <label>Hovedinstruks<textarea rows={4} value={draft.systemPrompt} onChange={e => setDraft({ ...draft, systemPrompt: e.target.value })} /></label>
                      <label>Ekstra instruksjoner<textarea rows={3} value={draft.extraInstructions} onChange={e => setDraft({ ...draft, extraInstructions: e.target.value })} /></label>
                      <details><summary>Bedriftens kontaktopplysninger</summary>
                        <label>Bedriftsnavn<input value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
                        <label>Kontaktadresse<input value={draft.email} onChange={e => setDraft({ ...draft, email: e.target.value })} /></label>
                      </details>
                    </>}
                    </fieldset>
                  </div>
                  <TestChat key={selectedBusiness.id + '/' + widget.id + '/' + widget.revision} request={vintraFetch} businessId={selectedBusiness.id} widget={widget} draft={draft} dirty={dirty} onRevoked={() => setReloadSetup(n => n + 1)} />
                  <button type="button" className="vdSecondary vdJump" onClick={() => studio.current?.previousElementSibling?.scrollIntoView({block:'start'})}>Tilbake til oppsett</button>
                </div>
              </>}
              {pane === 'account' && <div className="vdAccount">
                <button className="vdSecondary" onClick={() => void copyHelpLink()}><FiCopy /> Kopier lenke til passordbytte</button>
                <div className="vintraAdminSection">
                  <h3>Administrer brukere og kategorier</h3>
                  <p>Endring av kategorier og permanent sletting krever et eget dokumentert oppdrag.</p>
                  <label>Saksreferanse<input id="vintraAdminCaseId" placeholder="V-1042" value={caseId} maxLength={48} onChange={e => { setCaseId(e.target.value); setAuthorized(false) }} /></label>
                  <label className="vintraAdminConfirmRow"><input type="checkbox" checked={authorized} disabled={!/^[\w-]{3,48}$/.test(instruction.caseId)} onChange={e => setAuthorized(e.target.checked)} /> Jeg har kontrollert oppdraget for {selectedBusiness.name}.</label>
                </div>
                {!setup.deleting && <>
                <div className="vintraAdminTwoCol">
                  <div className="vintraAdminSection">
                    <div className="vintraAdminSectionHeader">
                      <div>
                        <h3>Brukere</h3>
                        <p>Ved siste medlemskap slettes også innloggingen. Delte kontoer beholder tilgang til andre bedrifter.</p>
                      </div>
                      <span>{selectedBusiness.userCount}</span>
                    </div>
                    <div className="vintraAdminScrollList">
                      {selectedBusiness.users.length ? (
                        selectedBusiness.users.map((user) => (
                          <article key={user.id} className="vintraAdminListCard">
                            <div>
                              <strong>{user.displayName || user.email}</strong>
                              <span>{user.email}</span>
                            </div>
                            <div className="vintraAdminRowMeta">
                              <span>{user.role}</span>
                              <span>{user.status}</span>
                              <span>{formatDate(user.lastLogin)}</span>
                            </div>
                            {user.id === selectedBusiness.ownerId || user.id === firebaseUser?.uid ?
                              <small className="vintraAdminHint">{user.id === selectedBusiness.ownerId ? 'Eier · kan bare slettes med bedriften' : 'Din egen konto er beskyttet'}</small> : <>
                            <label className="vintraAdminConfirmRow">
                              <input
                                type="checkbox"
                                checked={Boolean(confirmUserDelete[user.id])}
                                onChange={(event) =>
                                  setConfirmUserDelete((current) => ({
                                    ...current,
                                    [user.id]: event.target.checked,
                                  }))
                                }
                              />
                              <span>Jeg bekrefter permanent sletting for denne brukeren.</span>
                            </label>
                            <button
                              type="button"
                              className="vintraAdminDangerLink"
                              onClick={() => removeUser(user.id)}
                              disabled={busy || !canAct || !confirmUserDelete[user.id]}
                            >
                              <FiTrash2 />
                              Slett bruker
                            </button>
                            </>}
                          </article>
                        ))
                      ) : (
                        <p>Ingen brukere.</p>
                      )}
                    </div>
                  </div>

                  <div className="vintraAdminSection">
                    <div className="vintraAdminSectionHeader">
                      <div>
                        <h3>Kategorier</h3>
                        <p>Organiser henvendelser til kundestøtte.</p>
                      </div>
                      <span>{selectedBusiness.categories.length}</span>
                    </div>

                    <div className="vintraAdminInlineAdd">
                      <input
                        placeholder="Ny kategori"
                        value={newCategoryName}
                        onChange={(event) => setNewCategoryName(event.target.value)}
                      />
                      <button type="button" className="vintraAdminButton secondary" onClick={addCategory} disabled={busy || !canAct}>
                        <FiPlus />
                        Legg til
                      </button>
                    </div>

                    <div className="vintraAdminScrollList">
                      {selectedBusiness.categories.length ? (
                        selectedBusiness.categories.map((category) => (
                          <article key={category.id} className="vintraAdminListCard">
                            <div>
                              <strong>{category.name}</strong>
                              <span>{category.default ? 'Default' : 'Custom'}</span>
                            </div>
                            <label className="vintraAdminConfirmRow">
                              <input
                                type="checkbox"
                                checked={Boolean(confirmCategoryDelete[category.id])}
                                onChange={(event) =>
                                  setConfirmCategoryDelete((current) => ({
                                    ...current,
                                    [category.id]: event.target.checked,
                                  }))
                                }
                              />
                              <span>Bekreft sletting</span>
                            </label>
                            <button
                              type="button"
                              className="vintraAdminDangerLink"
                              onClick={() => removeCategory(category.id)}
                              disabled={busy || !canAct || !confirmCategoryDelete[category.id]}
                            >
                              <FiTrash2 />
                              Slett
                            </button>
                          </article>
                        ))
                      ) : (
                        <p>Ingen kategorier ennå.</p>
                      )}
                    </div>
                  </div>
                </div>

                </>}
                <div className="vintraAdminSection">
                  <div className="vintraAdminSectionHeader">
                    <div>
                      <h3>{setup.deleting ? 'Fortsett sletting' : 'Slett bedrift'}</h3>
                      <p>{setup.deleting
                        ? 'Slettingen ble startet, men ikke fullført. Fortsett her for å rydde opp i gjenværende data.'
                        : 'Sletter bedriften, chatter, vedlegg, logger, oppgaver og kontoer som bare tilhører denne bedriften. Delte kontoer og Vintra-administratorer beholdes. Avslutt eventuelle abonnementer først.'}</p>
                    </div>
                    <span className="vintraAdminStatus status-offline">{setup.deleting ? 'Sletting pågår' : 'Permanent sletting'}</span>
                  </div>
                  {!canAct && <p className="vintraAdminHint">Før du kan fortsette, skriv saksreferansen og bekreft oppdraget øverst i Konto.</p>}
                  <label className="vintraAdminConfirmRow">
                    <input
                      type="checkbox"
                      checked={confirmBusinessDelete}
                      onChange={(event) => setConfirmBusinessDelete(event.target.checked)}
                    />
                    <span>Jeg forstår at bedriften og tilhørende data slettes permanent fra databasen. Dette kan ikke angres.</span>
                  </label>
                  <button
                    type="button"
                    className="vintraAdminButton danger"
                    onClick={() => void deleteBusiness()}
                    disabled={busy || !confirmBusinessDelete}
                  >
                    <FiTrash2 />
                    {setup.deleting ? 'Fortsett permanent sletting' : 'Slett bedrift'}
                  </button>
                </div>

              </div>}
              </>
            ) : (
              <div className="vintraAdminEmpty">
                <FiBarChart2 />
                <h3>{error || (currentId ? 'Henter oppsett …' : 'Velg en bedrift')}</h3>
                {error && <button type="button" className="vintraAdminButton secondary" onClick={() => { setError(''); setReloadSetup(n => n + 1) }}>Prøv på nytt</button>}
              </div>
            )}
          </section>
        </section>
      ) : null}

      {activeTab === 'cloudflare' ? (
        <section className="vintraAdminDetails">
          <div className="vintraAdminSection">
            <div className="vintraAdminSectionHeader">
              <div>
                <h2>Cloudflare Workers AI</h2>
                <p>Live health, fallback chain, and AI usage across the database.</p>
              </div>
              <span className={`vintraAdminStatus ${getHealthTone(summary?.health.status)}`}>
                {getHealthLabel(summary?.health.status)}
              </span>
            </div>

            <div className="vintraAdminTwoCol">
              <article className="vintraAdminChartCard">
                <h3>API health</h3>
                <div className="vintraAdminHealthControls">
                  <div className="vintraAdminModelPills">
                    {CLOUDFLARE_MODELS.map((model) => (
                      <button
                        key={model.value}
                        type="button"
                        className={`vintraAdminButton secondary vintraAdminModelButton ${
                          healthTestModel === model.value ? 'active' : ''
                        } ${modelHealthMap.get(model.value) ? `status-${modelHealthMap.get(model.value)}` : ''}`}
                        onClick={() => setHealthTestModel(model.value)}
                      >
                        {model.label}
                      </button>
                    ))}
                  </div>
                  <div className="vintraAdminModelActions">
                    <button
                      type="button"
                      className="vintraAdminButton primary vintraAdminModelButton"
                      onClick={() => void loadSummary(healthTestModel, true)}
                      disabled={busy}
                    >
                      Test selected model
                    </button>
                    <button
                      type="button"
                      className="vintraAdminButton secondary vintraAdminModelButton"
                      onClick={() => void loadSummary()}
                      disabled={busy}
                    >
                      Refresh default
                    </button>
                  </div>
                </div>
                <p>Model: {summary?.health.model || 'Unknown'}</p>
                <p>Primary model: {summary?.health.primaryModel || 'Unknown'}</p>
                <p>Testing model: {summary?.requestedModel || summary?.health.primaryModel || 'Unknown'}</p>
                <p>
                  Active fallback:{' '}
                  <strong>{summary?.health.activeFallbackModel || 'None'}</strong>
                </p>
                <p>
                  Last healthy model:{' '}
                  <strong>{summary?.health.lastHealthyModel || 'None'}</strong>
                </p>
                <p>Checked at: {summary?.health.checkedAt ? new Date(summary.health.checkedAt).toLocaleString() : 'Unknown'}</p>
                <p>{summary?.health.detail || (summary ? 'Cloudflare Workers AI is reachable.' : 'Waiting for health check')}</p>
                <p>Latency: {summary?.health.latencyMs ? `${summary.health.latencyMs} ms` : 'No latency data'}</p>
                <p>
                  Status: <strong>{getHealthLabel(summary?.health.status)}</strong>
                </p>
                <p>
                  {summary?.strictModelOnly
                    ? 'Strict mode is enabled for this test. Only the selected Cloudflare Workers AI model was checked.'
                    : 'Auto fallback is enabled. If one model fails, the API tries the next one in order.'}
                </p>
                <HealthTimeline
                  items={summary?.health.fallbackModels || []}
                  uptimePercent={summary?.health.uptimePercent || 0}
                />
              </article>

              <article className="vintraAdminChartCard">
                <h3>Fallback chain</h3>
                <div className="vintraAdminPillList">
                  {summary?.health.fallbackModels.map((entry) => (
                    <span key={entry.model} className={`vintraAdminStatus status-${entry.status}`}>
                      {entry.model}
                    </span>
                  ))}
                </div>
                <p className="vintraAdminHelpText">
                  This is the exact order the chat API will try when the primary model is unavailable.
                </p>
              </article>
            </div>
          </div>

          <div className="vintraAdminChartsGrid">
            <BarList
              title="Model usage"
              subtitle="How many AI requests each model has handled."
              items={modelBars}
              emptyLabel="No model usage yet."
            />
            <BarList
              title="Daily AI volume"
              subtitle="Total conversations started per day."
              items={dailyUsageBars}
              emptyLabel="No daily data yet."
            />
          </div>

          <div className="vintraAdminSection">
            <div className="vintraAdminSectionHeader">
              <div>
                <h3>Usage totals</h3>
                <p>These are database-backed totals for the AI layer.</p>
              </div>
            </div>
            <div className="vintraAdminStats compact">
              <SummaryStat icon={<FiActivity />} label="Sessions" value={summary?.analytics.totalSessions ?? 0} />
              <SummaryStat icon={<FiUsers />} label="Messages" value={summary?.analytics.totalMessages ?? 0} />
              <SummaryStat icon={<FiTool />} label="AI-only" value={summary?.analytics.aiOnlySessions ?? 0} />
              <SummaryStat icon={<FiDatabase />} label="Human handoffs" value={summary?.analytics.supportRequests ?? 0} />
            </div>
            <p className="vintraAdminHelpText">
              Average messages per session: {summary?.analytics.averageMessagesPerSession?.toFixed(2) || '0.00'}
            </p>
          </div>
        </section>
      ) : null}

      {activeTab === 'database' ? (
        <section className="vintraAdminDetails">
          <div className="vintraAdminSection">
            <div className="vintraAdminSectionHeader">
              <div>
                <h2>Database</h2>
                <p>Quick snapshot of the data currently stored in Firestore.</p>
              </div>
              <span className="vintraAdminBadge">{totalCategories} categories</span>
            </div>

            <div className="vintraAdminTwoCol">
              <BarList
                title="Businesses"
                subtitle="Top accounts by overall activity."
                items={businessBars}
                emptyLabel="No businesses found."
              />
              <BarList
                title="Countries"
                subtitle="Where chats are coming from."
                items={countryBars}
                emptyLabel="No country data found."
              />
            </div>
          </div>

          <div className="vintraAdminSection">
            <div className="vintraAdminSectionHeader">
              <div>
                <h3>Latest activity</h3>
                <p>Selected business and database-wide numbers.</p>
              </div>
            </div>
            <div className="vintraAdminList">
              {summary?.businesses.length ? (
                summary.businesses.slice(0, 5).map((business) => (
                  <article key={business.id} className="vintraAdminListCard">
                    <div>
                      <strong>{business.name}</strong>
                      <span>{business.email}</span>
                    </div>
                    <div className="vintraAdminRowMeta">
                      <span>{business.userCount} users</span>
                      <span>{business.chatCount} chats</span>
                      <span>{business.plan}</span>
                      <span>{formatDate(business.lastChatAt)}</span>
                    </div>
                  </article>
                ))
              ) : (
                <p>No database records found.</p>
              )}
            </div>
          </div>
        </section>
      ) : null}

      {error ? <div role="alert" className="vintraAdminBanner error">{error} <button type="button" aria-label="Lukk" onClick={() => setError('')}>×</button></div> : null}
      {statusMessage ? <div role="status" className="vintraAdminBanner success">{statusMessage}</div> : null}
    </main>
  )
}
