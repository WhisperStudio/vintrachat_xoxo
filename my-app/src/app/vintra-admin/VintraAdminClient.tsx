'use client'

import { CLOUDFLARE_MODELS, DEFAULT_MODEL } from '@/lib/cloudflare-models.mjs'
import LoadingAnimation from '@/components/LoadingAnimation'

import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import Link from 'next/link'
import { APP_THEME_EVENT, resolveAppThemePreference, writeAppThemePreference } from '@/lib/theme-preference'
import { type SiteSeason, normalizeSiteSeason } from '@/lib/seasonal-theme'
import '../admin/workspace-theme.css'
import './page.css'
import { useRouter } from 'next/navigation'
import {
  FiActivity,
  FiBarChart2,
  FiDatabase,
  FiPlus,
  FiRefreshCcw,
  FiSave,
  FiShield,
  FiSlash,
  FiTool,
  FiTrash2,
  FiUsers,
} from 'react-icons/fi'
import { useAuth } from '@/context/AuthContext'
import { isVintraAdminEmail } from '@/lib/vintra-admin'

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

type DraftState = {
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
  assistant: NonNullable<VintraBusiness['assistantConfig']>
}
type Setup = { businessId: string; activeId: string; widgets: SetupWidget[]; billed: boolean; deleting: boolean }

function draftFor(widget: SetupWidget): DraftState {
  const config = widget.assistant
  return {
    setupCompleted: config.setupCompleted !== false,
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
    else if (field === 'name' || field === 'email' || field === 'plan') profile[field] = draft[field]
    else if (field === 'supportTriggerKeywords' || field === 'faqSuggestions')
      assistantConfig[field] = draft[field].split(field === 'faqSuggestions' ? '\n' : ',').map(s => s.trim()).filter(Boolean)
    else assistantConfig[field === 'assistantEnabled' ? 'enabled' : field === 'assistantModel' ? 'model' : field] = draft[field]
  }
  return { ...profile, assistantConfig, revision: widget.revision, widgetId: widget.id }
}

type VintraTab = 'errors' | 'overview' | 'businesses' | 'cloudflare' | 'database'

const TAB_LABELS: Array<{ id: VintraTab; label: string; icon: ReactElement }> = [
  { id: 'errors', label: 'Feilanalyse', icon: <FiActivity /> },
  { id: 'overview', label: 'Overview', icon: <FiBarChart2 /> },
  { id: 'businesses', label: 'Kundehjelp', icon: <FiDatabase /> },
  { id: 'cloudflare', label: 'Cloudflare Workers AI', icon: <FiTool /> },
  { id: 'database', label: 'Database', icon: <FiUsers /> },
]

const PLAN_OPTIONS = [
  { value: 'free', label: 'Free' },
  { value: 'pro', label: 'Pro' },
  { value: 'business', label: 'Business' },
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

export default function VintraAdminClient({ embedded = false }: { embedded?: boolean }) {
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
  const { firebaseUser, loading, logout } = useAuth()
  const router = useRouter()
  const [summary, setSummary] = useState<VintraSummary | null>(null)
  const [selectedBusinessId, setSelectedBusinessId] = useState<string | null>(null)
  const [draft, setDraft] = useState<DraftState | null>(null)
  const [newCategoryName, setNewCategoryName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [statusMessage, setStatusMessage] = useState('')
  const [activeTab, setActiveTab] = useState<VintraTab>('overview')
  const deletionInProgress = useRef(false)
  const [confirmBusinessDelete, setConfirmBusinessDelete] = useState(false)
  const [confirmUserDelete, setConfirmUserDelete] = useState<Record<string, boolean>>({})
  const [confirmCategoryDelete, setConfirmCategoryDelete] = useState<Record<string, boolean>>({})
  const [healthTestModel, setHealthTestModel] = useState(DEFAULT_MODEL)

  const vintraFetch = useVintraFetch(firebaseUser)
  const isAllowed = isVintraAdminEmail(firebaseUser?.email)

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

    if (!loading && firebaseUser && !isAllowed) {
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
      setWidgetId(first.id)
      setDraft(draftFor(first))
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
  }, [currentId, activeTab])

  useEffect(() => {
    deletionInProgress.current = busy || confirmBusinessDelete || Object.values(confirmUserDelete).some(Boolean) || Object.values(confirmCategoryDelete).some(Boolean)
  }, [busy, confirmBusinessDelete, confirmUserDelete, confirmCategoryDelete])

  const buildSummaryUrl = (model?: string | null, strictModelOnly = false) => {
    const params = new URLSearchParams()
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
      if (deletionInProgress.current) return
      void loadSummary()
    }, 30000)

    return () => window.clearInterval(interval)
  }, [firebaseUser, isAllowed])

  const saveBusiness = async () => {
    if (!selectedBusiness || !draft || !widget || busy || !canAct || !dirty) return
    setBusy(true)
    setStatusMessage('')
    setError('')
    try {
      const response = await vintraFetch('/api/vintra-admin/businesses/' + encodeURIComponent(selectedBusiness.id), {
        method: 'PATCH',
        body: JSON.stringify({ ...instruction, ...changedSettings(widget, draft) }),
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error || 'Kunne ikke lagre.')
      savedSelection.current = { businessId: selectedBusiness.id, widgetId: widget.id }
      setStatusMessage('Lagret endringer for ' + selectedBusiness.name + ' · ' + widget.label)
      setReloadSetup(n => n + 1)
      await loadSummary()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Kunne ikke lagre.')
    } finally {
      setBusy(false)
    }
  }

  const copyHelpLink = async (install = false) => {
    if (!widget) return
    const text = install
      ? '<script defer src="https://chat.vintrastudio.com/widget/' + encodeURIComponent(widget.id) + '.js"></script>'
      : window.location.origin + '/auth/forgot-password'
    try {
      await navigator.clipboard.writeText(text)
      setStatusMessage(install ? 'Installasjonskoden er kopiert.' : 'Lenken til selvbetjent passordbytte er kopiert.')
    } catch { window.prompt('Kopier teksten', text) }
  }

  const deleteBusiness = async () => {
    if (!selectedBusiness || !confirmBusinessDelete || busy || !canAct) return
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

  if (loading) {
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
          <p>This area is restricted to Vintra mail accounts only.</p>
        </div>
      </main>
    )
  }

  return (
    <main className={`workspaceTheme vintraAdminShell ${embedded ? "vintraAdminEmbedded" : ""}`} data-admin-theme={theme}>
      <section className="vintraAdminHero">
        <div>
          <p className="vintraAdminEyebrow">Internal control room</p>
          <h1>Vintra Admin</h1>
          <p>Monitor database users, businesses, Cloudflare Workers AI health, and AI usage from one place.</p>
        </div>
        <div className="vintraAdminHeroActions">
          {!embedded && <><Link className="vintraAdminButton secondary" href="/admin">Til adminpanelet</Link><button className="vintraAdminButton secondary" onClick={() => writeAppThemePreference(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? 'Lys modus' : 'Mørk modus'}</button></>}
          <button type="button" className="vintraAdminButton secondary" onClick={() => void loadSummary()} disabled={busy}>
            <FiRefreshCcw />
            Refresh
          </button>
        </div>
      </section>

      <nav className="vintraAdminTabs" aria-label="Vintra admin sections">
        {TAB_LABELS.map((tab) => (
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
          </button>
        ))}
      </nav>

      <section className="vintraAdminStats">
        <SummaryStat icon={<FiDatabase />} label="Businesses" value={summary?.totals.businesses ?? 0} />
        <SummaryStat icon={<FiUsers />} label="Users" value={summary?.totals.users ?? 0} />
        <SummaryStat icon={<FiActivity />} label="Chats" value={summary?.totals.chats ?? 0} />
        <SummaryStat
          icon={<FiTool />}
              label="Cloudflare Workers AI"
          value={summary?.health.model || 'Unknown'}
          hint={getHealthLabel(summary?.health.status)}
        />
      </section>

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
        <section className="vintraAdminGrid">
          <aside className="vintraAdminPanel">
            <div className="vintraAdminPanelHeader">
              <div>
                <h2>Bedrifter</h2>
                <p>{summary?.businesses.length ?? 0} bedrifter</p>
              </div>
              <span>{summary?.businesses.length ?? 0}</span>
            </div>

            <label className="vintraAdminSearch">Søk etter bedrift eller bruker<input type="search" value={businessSearch} onChange={event => setBusinessSearch(event.target.value)} placeholder="Navn eller e-post" /></label>
            <div className="vintraAdminList">
              {summary?.businesses.filter(business => [business.name, business.email, ...business.users.flatMap(u => [u.displayName, u.email])].join(' ').toLowerCase().includes(businessSearch.trim().toLowerCase())).map((business) => (
                <button
                  key={business.id}
                  type="button"
                  className={`vintraAdminListItem ${selectedBusiness?.id === business.id ? 'active' : ''}`}
                  aria-pressed={selectedBusiness?.id === business.id}
                  disabled={busy}
                  onClick={() => {
                    if (business.id !== selectedBusiness?.id && mayDiscard()) {
                      setError('')
                      setStatusMessage('')
                      setSelectedBusinessId(business.id)
                    }
                  }}
                >
                  <strong>{business.name}</strong>
                  <span>{business.email}</span>
                  <small>
                    {business.userCount} brukere · {business.chatCount} chatter · {business.plan}
                  </small>
                </button>
              ))}
            </div>
          </aside>

          <section className="vintraAdminPanel vintraAdminDetails">
            {selectedBusiness && draft && widget && setup ? (
              <>
                <div className="vintraAdminPanelHeader">
                  <div>
                    <h2>{selectedBusiness.name}</h2>
                    <p>{selectedBusiness.email}</p>
                  </div>
                  <div className="vintraAdminBadge">Oppdatert {formatDate(selectedBusiness.updatedAt)}</div>
                </div>

                <div className="vintraAdminSection vintraSupport">
                  <div className="vintraAdminSectionHeader">
                    <div>
                      <h3><FiShield /> Kundehjelp</h3>
                      <p>Du jobber som Vintra. Endringer logges med saksreferanse, tidspunkt og administrator.</p>
                    </div>
                    <span className="vintraAdminBadge">{setup.deleting ? 'Sletting pågår' : canAct ? 'Oppdrag bekreftet' : 'Kun lesing'}</span>
                  </div>
                  <div className="vintraAdminFormGrid">
                    <label>
                      <span>Saksreferanse uten personopplysninger</span>
                      <input value={caseId} maxLength={48} placeholder="V-1042" disabled={busy}
                        onChange={e => { setCaseId(e.target.value); setAuthorized(false) }} />
                    </label>
                    <label>
                      <span>Chat som skal konfigureres</span>
                      <select value={widgetId} disabled={busy || setup.deleting} onChange={event => {
                        const next = setup.widgets.find(w => w.id === event.target.value)
                        if (!next || !mayDiscard()) return
                        setWidgetId(next.id)
                        setDraft(draftFor(next))
                      }}>
                        {setup.widgets.map(w => <option key={w.id} value={w.id}>{w.label}{w.id === setup.activeId ? ' · valgt av kunden' : ''}</option>)}
                      </select>
                    </label>
                  </div>
                  <label className="vintraAdminConfirmRow">
                    <input type="checkbox" checked={authorized} disabled={busy || !/^[\w-]{3,48}$/.test(instruction.caseId)}
                      onChange={e => setAuthorized(e.target.checked)} />
                    <span>Jeg har kontrollert at oppdraget er dokumentert og godkjent av en autorisert kontakt hos {selectedBusiness.name}.</span>
                  </label>
                  {setup.deleting ? <p>Slettingen ble avbrutt. Bekreft oppdraget og gjenta slettingen nederst på siden.</p> :
                  <div className="vintraSupportActions">
                    {widget.id && <>
                      <a className="vintraAdminButton secondary" target="_blank" rel="noreferrer" href={'/widget-test/' + encodeURIComponent(widget.id)}>Test lagret chat ↗</a>
                      <button className="vintraAdminButton secondary" type="button" onClick={() => void copyHelpLink(true)}>Kopier installasjonskode</button>
                    </>}
                    <button className="vintraAdminButton secondary" type="button" onClick={() => void copyHelpLink()}>Kopier lenke til passordbytte</button>
                    <button className="vintraAdminButton secondary" type="button" disabled={busy} onClick={() => { if (mayDiscard()) setReloadSetup(n => n + 1) }}>Last inn på nytt</button>
                  </div>}
                </div>
                {!setup.deleting && <>
                <div className="vintraAdminSection">
                  <div className="vintraAdminSectionHeader">
                    <div>
                      <h3>Oppsett for {widget.label}</h3>
                      <p>Navn, kontaktadresse og plan gjelder hele bedriften. Chatinnstillingene gjelder valgt chat.</p>
                    </div>
                    <button type="button" className="vintraAdminButton primary" onClick={saveBusiness} disabled={busy || !canAct || !dirty}>
                      <FiSave /> Lagre
                    </button>
                  </div>
                  <div className="vintraAdminFormGrid">
                    <label>
                      <span>Bedriftsnavn</span>
                      <input
                        value={draft.name}
                        onChange={(event) => setDraft((prev) => (prev ? { ...prev, name: event.target.value } : prev))}
                      />
                    </label>
                    <label>
                      <span>Kontaktadresse</span>
                      <input
                        value={draft.email}
                        onChange={(event) => setDraft((prev) => (prev ? { ...prev, email: event.target.value } : prev))}
                      />
                    </label>
                    <label>
                      <span>Plan</span>
                      <select
                        disabled={setup.billed}
                        value={draft.plan}
                        onChange={(event) => setDraft((prev) => (prev ? { ...prev, plan: event.target.value } : prev))}
                      >
                        {PLAN_OPTIONS.map((plan) => (
                          <option key={plan.value} value={plan.value}>
                            {plan.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="vintraAdminToggle">
                      <span>Aktiver AI</span>
                      <input
                        type="checkbox"
                        checked={draft.assistantEnabled}
                        onChange={(event) =>
                          setDraft((prev) => (prev ? { ...prev, assistantEnabled: event.target.checked } : prev))
                        }
                      />
                    </label>
                    <label>
                      <span>Språkmodell</span>
                      <small className="vintraAdminHint">
                        Velg hvilken Cloudflare-modell som skal svare i denne chatten.
                      </small>
                      <div className="vintraAdminModelPills">
                        {CLOUDFLARE_MODELS.map((model) => (
                          <button
                            key={model.value}
                            type="button"
                            className={`vintraAdminButton secondary vintraAdminModelButton ${
                              draft.assistantModel === model.value ? 'active' : ''
                            } ${modelHealthMap.get(model.value) ? `status-${modelHealthMap.get(model.value)}` : ''}`}
                            onClick={() =>
                              setDraft((prev) => (prev ? { ...prev, assistantModel: model.value } : prev))
                            }
                          >
                            {model.label}
                            {model.value === DEFAULT_MODEL ? ' · Anbefalt' : ''}
                          </button>
                        ))}
                      </div>
                    </label>
                    <label className="vintraAdminToggle">
                      <span>Bruk bare valgt modell</span>
                      <input
                        type="checkbox"
                        checked={draft.forceSelectedModelOnly}
                        onChange={(event) =>
                          setDraft((prev) =>
                            prev ? { ...prev, forceSelectedModelOnly: event.target.checked } : prev
                          )
                        }
                      />
                    </label>
                    <small className="vintraAdminHint">
                      Hvis modellen er utilgjengelig, vil chatten ikke prøve en annen modell.
                    </small>
                    <label className="vintraAdminFull">
                      <span>Hovedinstruks</span>
                      <textarea
                        rows={4}
                        value={draft.systemPrompt}
                        onChange={(event) =>
                          setDraft((prev) => (prev ? { ...prev, systemPrompt: event.target.value } : prev))
                        }
                      />
                    </label>
                    {(Object.keys(factLabels) as Fact[]).map(key => (
                      <label key={key}>
                        <span>{factLabels[key]}</span>
                        <textarea rows={3} maxLength={12000} value={draft.knowledgeBase[key]}
                          onChange={e => setDraft({ ...draft, knowledgeBase: { ...draft.knowledgeBase, [key]: e.target.value } })} />
                      </label>
                    ))}
                    {widget.assistant.setupCompleted === false && (
                      <label className="vintraAdminToggle vintraAdminFull">
                        <span>Fullfør førstegangsoppsettet for kunden når jeg lagrer</span>
                        <input type="checkbox" checked={draft.setupCompleted} onChange={e => setDraft({ ...draft, setupCompleted: e.target.checked })} />
                      </label>
                    )}
                    <label className="vintraAdminFull">
                      <span>Om bedriften og tjenestene</span>
                      <textarea
                        rows={5}
                        value={draft.businessContext}
                        onChange={(event) =>
                          setDraft((prev) => (prev ? { ...prev, businessContext: event.target.value } : prev))
                        }
                      />
                    </label>
                    <label className="vintraAdminFull">
                      <span>Begrensninger</span>
                      <textarea
                        rows={3}
                        value={draft.restrictions}
                        onChange={(event) =>
                          setDraft((prev) => (prev ? { ...prev, restrictions: event.target.value } : prev))
                        }
                      />
                    </label>
                    <label className="vintraAdminFull">
                      <span>Nøkkelord for kundestøtte, skilt med komma</span>
                      <input
                        value={draft.supportTriggerKeywords}
                        onChange={(event) =>
                          setDraft((prev) => (prev ? { ...prev, supportTriggerKeywords: event.target.value } : prev))
                        }
                      />
                    </label>
                    <label className="vintraAdminFull">
                      <span>Melding ved overføring til medarbeider</span>
                      <textarea
                        rows={3}
                        value={draft.handoffMessage}
                        onChange={(event) =>
                          setDraft((prev) => (prev ? { ...prev, handoffMessage: event.target.value } : prev))
                        }
                      />
                    </label>
                    <label className="vintraAdminToggle">
                      <span>Svar på kundens språk</span>
                      <input type="checkbox" checked={draft.replyInUserLanguage} onChange={e => setDraft({ ...draft, replyInUserLanguage: e.target.checked })} />
                    </label>
                    <label className="vintraAdminToggle">
                      <span>Vis foreslåtte spørsmål</span>
                      <input type="checkbox" checked={draft.faqSuggestionsEnabled} onChange={e => setDraft({ ...draft, faqSuggestionsEnabled: e.target.checked })} />
                    </label>
                    <label className="vintraAdminFull">
                      <span>Foreslåtte spørsmål, ett per linje</span>
                      <textarea rows={3} value={draft.faqSuggestions} onChange={e => setDraft({ ...draft, faqSuggestions: e.target.value })} />
                    </label>
                    <label className="vintraAdminFull">
                      <span>Ekstra instruksjoner</span>
                      <textarea rows={3} value={draft.extraInstructions} onChange={e => setDraft({ ...draft, extraInstructions: e.target.value })} />
                    </label>
                    {dirty && <div className="vintraAdminFull vintraSupportActions">
                      <button type="button" className="vintraAdminButton primary" onClick={saveBusiness} disabled={busy || !canAct}><FiSave /> Lagre endringer</button>
                      <button type="button" className="vintraAdminButton secondary" onClick={() => setDraft(draftFor(widget))} disabled={busy}>Forkast</button>
                      {!canAct && <span>Bekreft oppdraget under Kundehjelp før du lagrer.</span>}
                    </div>}
                    {draft.plan !== selectedBusiness.plan ? (
                      <small className="vintraAdminHint vintraAdminFull">
                        Dette endrer bedriftens plan fra <strong>{selectedBusiness.plan}</strong> til{' '}
                        <strong>{draft.plan}</strong>.
                      </small>
                    ) : null}
                  </div>
                </div>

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
                      <h3>Slett bedrift</h3>
                      <p>Sletter bedriften, chatter, vedlegg, logger, oppgaver og kontoer som bare tilhører denne bedriften. Delte kontoer og Vintra-administratorer beholdes. Avslutt eventuelle abonnementer først.</p>
                    </div>
                    <span className="vintraAdminStatus status-offline">Permanent sletting</span>
                  </div>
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
                    disabled={busy || !canAct || !confirmBusinessDelete}
                  >
                    <FiTrash2 />
                    Slett bedrift
                  </button>
                </div>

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

      {error ? <div role="alert" className="vintraAdminBanner error">{error}</div> : null}
      {statusMessage ? <div role="status" className="vintraAdminBanner success">{statusMessage}</div> : null}
    </main>
  )
}
