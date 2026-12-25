'use client'

import LoadingAnimation from '@/components/LoadingAnimation'

import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react'
import {
  FiActivity,
  FiClock,
  FiCpu,
  FiGlobe,
  FiHeadphones,
  FiMessageSquare,
  FiPieChart,
  FiShield,
  FiTarget,
  FiTrendingUp,
} from 'react-icons/fi'
import { useAuth } from '@/context/AuthContext'
import { getBusinessChatAnalytics, getRecentAiChatLogs, getSupportChats, getSupportTasks } from '@/lib/chat.service'
import {
  getAnalyticsDayKey,
  getAnalyticsRangeStart,
  getAnalyticsPeriodDays,
  buildWeekdayActivity,
  getAnalyticsHourKey,
  getAnalyticsWeekdayIndex,
  normalizeChatAnalytics,
} from '@/lib/chat-analytics'
import { adminAnalyticsI18n, useVintraLanguage } from '@/lib/i18n'
import type { AiChatLog, ChatAnalytics, ChatAnalyticsEvent, SupportChatSession, SupportTask } from '@/types/database'
import AnalyticsBars from './AnalyticsBars'
import AdminDropdown from './AdminDropdown'
import './admin-components.css'

declare global {
  interface Window {
    google?: any
  }
}

type AnalyticsView = 'overview' | 'timeline' | 'weekly' | 'geography'
type AnalyticsRange = '24h' | '7d' | '30d' | 'all'

type RangeAnalytics = {
  totalSessions: number
  totalMessages: number
  supportRequests: number
  aiOnlySessions: number
  savedSupportChats: number
  countryCounts: Record<string, number>
  lastActivityAt: Date | null
}

type AnalyticsCardTone = 'orange' | 'purple' | 'cyan' | 'pink' | 'sky' | 'slate'

type AnalyticsCard = {
  label: string
  value: ReactNode
  detail: string
  icon: ComponentType
  tone: AnalyticsCardTone
}

const emptyAnalytics: ChatAnalytics = {
  totalSessions: 0,
  totalMessages: 0,
  aiOnlySessions: 0,
  supportRequests: 0,
  savedSupportChats: 0,
  dailyStats: {},
  countryCounts: {},
  timeline: [],
}

const emptyAiChatLogs: AiChatLog[] = []
const emptySupportChats: SupportChatSession[] = []
const emptySupportTasks: SupportTask[] = []

function loadGoogleCharts() {
  return new Promise<void>((resolve, reject) => {
    if (window.google?.charts) {
      resolve()
      return
    }

    const existing = document.querySelector<HTMLScriptElement>('script[data-google-charts="true"]')
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => reject(new Error('Google Charts failed to load')), {
        once: true,
      })
      return
    }

    const script = document.createElement('script')
    script.src = 'https://www.gstatic.com/charts/loader.js'
    script.async = true
    script.dataset.googleCharts = 'true'
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Google Charts failed to load'))
    document.head.appendChild(script)
  })
}

function buildRangeAnalytics(events: ChatAnalyticsEvent[]): RangeAnalytics {
  const sessionStarts = new Set<string>()
  const supportRequestedSessions = new Set<string>()
  const supportChatSessions = new Set<string>()
  const sessionCountries = new Map<string, string>()
  let totalMessages = 0
  let lastActivityAt: Date | null = null

  events.forEach((event) => {
    const createdAt = new Date(event.createdAt)
    if (!Number.isNaN(createdAt.getTime()) && (!lastActivityAt || createdAt > lastActivityAt)) {
      lastActivityAt = createdAt
    }

    if (event.countryCode && !sessionCountries.has(event.sessionId)) {
      sessionCountries.set(event.sessionId, event.countryCode)
    }

    switch (event.kind) {
      case 'session-start':
        sessionStarts.add(event.sessionId)
        break
      case 'visitor-message':
      case 'assistant-reply':
        totalMessages += 1
        break
      case 'support-request':
        totalMessages += 1
        supportRequestedSessions.add(event.sessionId)
        supportChatSessions.add(event.sessionId)
        break
      case 'support-message':
        totalMessages += 1
        supportChatSessions.add(event.sessionId)
        break
      case 'support-open':
      case 'support-returned':
        supportChatSessions.add(event.sessionId)
        break
      default:
        break
    }
  })

  const countryCounts = Array.from(sessionCountries.values()).reduce<Record<string, number>>(
    (accumulator, countryCode) => {
      accumulator[countryCode] = (accumulator[countryCode] || 0) + 1
      return accumulator
    },
    {}
  )

  return {
    totalSessions: sessionStarts.size,
    totalMessages,
    supportRequests: supportRequestedSessions.size,
    aiOnlySessions: Math.max(sessionStarts.size - supportRequestedSessions.size, 0),
    savedSupportChats: supportChatSessions.size,
    countryCounts,
    lastActivityAt,
  }
}

function countryCodeToFlagImage(countryCode?: string) {
  const normalized = String(countryCode || '').trim().toUpperCase()

  if (!/^[A-Z]{2}$/.test(normalized) || normalized === 'XX') {
    return null
  }

  return `https://flagcdn.com/w40/${normalized.toLowerCase()}.png`
}

function getWeekdayLabels(language: 'no' | 'en') {
  return language === 'no'
    ? ['Man', 'Tir', 'Ons', 'Tor', 'Fre', 'Lør', 'Søn']
    : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
}

export default function AdminAnalyticsPanel({ selectedWidgetKey = '', selectedWidgetName = '', theme = 'light' }: { selectedWidgetKey?: string; selectedWidgetName?: string; theme?: 'light' | 'dark' }) {
  const { dbUser } = useAuth()
  const { language } = useVintraLanguage()
  const text = adminAnalyticsI18n[language]
  const [analytics, setAnalytics] = useState<ChatAnalytics>(emptyAnalytics)
  const [aiChatLogs, setAiChatLogs] = useState<AiChatLog[]>(emptyAiChatLogs)
  const [supportChats, setSupportChats] = useState<SupportChatSession[]>(emptySupportChats)
  const [supportTasks, setSupportTasks] = useState<SupportTask[]>(emptySupportTasks)
  const [loading, setLoading] = useState(true)
  const [chartReady, setChartReady] = useState(false)
  const [view, setView] = useState<AnalyticsView>('overview')
  const [range, setRange] = useState<AnalyticsRange>('7d')
  const [selectedCountry, setSelectedCountry] = useState<string | null>(null)
  const geographyRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    let mounted = true

    async function loadAnalytics() {
      if (!dbUser?.businessId) return

      const [analyticsData, aiLogs, chats, tasks] = await Promise.all([
        getBusinessChatAnalytics(dbUser.businessId, {
          widgetKey: selectedWidgetKey || undefined,
        }),
        getRecentAiChatLogs(dbUser.businessId, {
          widgetKey: selectedWidgetKey || undefined,
          limitCount: 80,
        }),
        getSupportChats(dbUser.businessId),
        getSupportTasks(dbUser.businessId),
      ])

      if (!mounted) return

      setAnalytics(normalizeChatAnalytics(analyticsData || emptyAnalytics))
      setAiChatLogs(aiLogs)
      setSupportChats(chats)
      setSupportTasks(tasks)
      setLoading(false)
    }

    setLoading(true)
    void loadAnalytics()

    return () => {
      mounted = false
    }
  }, [dbUser?.businessId, selectedWidgetKey])

  useEffect(() => {
    let mounted = true

    async function bootstrapCharts() {
      if (typeof window === 'undefined') return

      try {
        await loadGoogleCharts()
        if (!mounted || !window.google?.charts) return

        window.google.charts.load('current', {
          packages: ['geochart'],
        })

        window.google.charts.setOnLoadCallback(() => {
          if (mounted) setChartReady(true)
        })
      } catch {
        if (mounted) setChartReady(false)
      }
    }

    void bootstrapCharts()

    return () => {
      mounted = false
    }
  }, [])

  const rangeStart = useMemo(() => getAnalyticsRangeStart(range), [range])
  const dailyStats = useMemo(() => analytics.dailyStats || {}, [analytics.dailyStats])

  const timelineEvents = useMemo(() => {
    return [...(analytics.timeline || [])]
      .filter((event) => {
        if (!selectedWidgetKey) return true
        return event.widgetKey ? event.widgetKey === selectedWidgetKey : false
      })
      .filter((event) => new Date(event.createdAt) >= rangeStart)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
  }, [analytics.timeline, rangeStart, selectedWidgetKey])

  const rangeAnalytics = useMemo(() => {
    if (!selectedWidgetKey && range === 'all') {
      return {
        totalSessions: Number(analytics.totalSessions || 0),
        totalMessages: Number(analytics.totalMessages || 0),
        supportRequests: Number(analytics.supportRequests || 0),
        aiOnlySessions: Number(analytics.aiOnlySessions || 0),
        savedSupportChats: Number(analytics.savedSupportChats || 0),
        countryCounts: analytics.countryCounts || {},
        lastActivityAt: analytics.lastChatAt || null,
      } satisfies RangeAnalytics
    }

    if (selectedWidgetKey || range === '24h') {
      return buildRangeAnalytics(timelineEvents)
    }

    const dayEntries = Object.entries(dailyStats).filter(([dayKey]) => dayKey >= getAnalyticsDayKey(rangeStart))
    const totals = dayEntries.reduce(
      (accumulator, [, day]) => {
        accumulator.totalSessions += Number(day.totalSessions || 0)
        accumulator.totalMessages += Number(day.totalMessages || 0)
        accumulator.supportRequests += Number(day.supportRequests || 0)
        accumulator.savedSupportChats += Number(day.savedSupportChats || 0)
        Object.entries(day.countryCounts || {}).forEach(([country, count]) => {
          accumulator.countryCounts[country] = (accumulator.countryCounts[country] || 0) + Number(count || 0)
        })
        return accumulator
      },
      {
        totalSessions: 0,
        totalMessages: 0,
        supportRequests: 0,
        savedSupportChats: 0,
        countryCounts: {} as Record<string, number>,
      }
    )

    return {
      totalSessions: totals.totalSessions,
      totalMessages: totals.totalMessages,
      supportRequests: totals.supportRequests,
      aiOnlySessions: Math.max(totals.totalSessions - totals.supportRequests, 0),
      savedSupportChats: totals.savedSupportChats,
      countryCounts: totals.countryCounts,
      lastActivityAt: analytics.lastChatAt || null,
    } satisfies RangeAnalytics
  }, [
    analytics.aiOnlySessions,
    analytics.countryCounts,
    analytics.lastChatAt,
    analytics.savedSupportChats,
    analytics.supportRequests,
    analytics.totalMessages,
    analytics.totalSessions,
    dailyStats,
    range,
    rangeStart,
    selectedWidgetKey,
    timelineEvents,
  ])

  const countryEntries = useMemo(() => {
    return Object.entries(rangeAnalytics.countryCounts || {}).sort((a, b) => b[1] - a[1])
  }, [rangeAnalytics.countryCounts])

  useEffect(() => {
    if (!countryEntries.length) {
      setSelectedCountry(null)
      return
    }

    if (selectedCountry && countryEntries.some(([country]) => country === selectedCountry)) {
      return
    }

    setSelectedCountry(countryEntries[0][0])
  }, [countryEntries, selectedCountry])

  const filteredAiChatLogs = useMemo(() => {
    return aiChatLogs
      .filter((log) => !selectedWidgetKey || log.widgetKey === selectedWidgetKey)
      .filter((log) => log.updatedAt >= rangeStart)
  }, [aiChatLogs, rangeStart, selectedWidgetKey])

  const filteredSupportChats = useMemo(() => {
    return supportChats.filter((chat) => !selectedWidgetKey || chat.widgetKey === selectedWidgetKey)
  }, [selectedWidgetKey, supportChats])

  const filteredSupportTasks = useMemo(() => {
    return supportTasks.filter((task) => !selectedWidgetKey || task.widgetKey === selectedWidgetKey)
  }, [selectedWidgetKey, supportTasks])

  const artifactSessionCount = useMemo(() => {
    const uniqueSessionIds = new Set<string>()

    filteredAiChatLogs
      .filter((log) => log.createdAt >= rangeStart)
      .forEach((log) => uniqueSessionIds.add(log.sessionId))

    filteredSupportChats
      .filter((chat) => chat.createdAt >= rangeStart)
      .forEach((chat) => uniqueSessionIds.add(chat.sessionId))

    return uniqueSessionIds.size
  }, [filteredAiChatLogs, filteredSupportChats, rangeStart])

  const artifactSupportRequestCount = useMemo(() => {
    return new Set(
      filteredSupportChats
        .filter((chat) => chat.createdAt >= rangeStart)
        .map((chat) => chat.sessionId)
    ).size
  }, [filteredSupportChats, rangeStart])

  const selectedCountryMessages = useMemo(() => {
    if (!selectedCountry) return []

    return filteredAiChatLogs
      .filter((log) => log.countryCode === selectedCountry)
      .flatMap((log) =>
        log.messages
          .filter((message) => message.role === 'user' && message.createdAt >= rangeStart)
          .map((message) => ({
            ...message,
            countryCode: log.countryCode,
            pageTitle: log.pageTitle,
            pageUrl: log.pageUrl,
            sessionId: log.sessionId,
          }))
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, 4)
  }, [filteredAiChatLogs, selectedCountry, rangeStart])

  const effectiveRangeAnalytics = useMemo(() => {
    const totalSessions = Math.max(rangeAnalytics.totalSessions, artifactSessionCount)
    const supportRequests = Math.max(rangeAnalytics.supportRequests, artifactSupportRequestCount)

    return {
      ...rangeAnalytics,
      totalSessions,
      supportRequests,
      aiOnlySessions: Math.max(totalSessions - supportRequests, 0),
    }
  }, [artifactSessionCount, artifactSupportRequestCount, rangeAnalytics])

  const analyticsCards = useMemo(() => {
    const supportRate =
      effectiveRangeAnalytics.totalSessions > 0
        ? Math.round((effectiveRangeAnalytics.supportRequests / effectiveRangeAnalytics.totalSessions) * 100)
        : 0
    const aiRate =
      effectiveRangeAnalytics.totalSessions > 0
        ? Math.round((effectiveRangeAnalytics.aiOnlySessions / effectiveRangeAnalytics.totalSessions) * 100)
        : 0
    const openChatsCount = filteredSupportChats.filter((chat) => chat.status !== 'closed').length
    const activeTicketsCount = filteredSupportTasks.filter((task) => task.status !== 'done').length

    return [
      {
        label: text.totalSessions,
        value: effectiveRangeAnalytics.totalSessions,
        detail: language === 'no' ? 'Valgt periode' : 'Selected range',
        icon: FiActivity,
        tone: 'orange',
      },
      {
        label: text.totalMessages,
        value: effectiveRangeAnalytics.totalMessages,
        detail: language === 'no' ? 'Alle meldinger i perioden' : 'All messages in range',
        icon: FiMessageSquare,
        tone: 'pink',
      },
      {
        label: text.supportRequests,
        value: effectiveRangeAnalytics.supportRequests,
        detail: text.supportRate(supportRate),
        icon: FiShield,
        tone: 'purple',
      },
      {
        label: text.aiOnlySessions,
        value: effectiveRangeAnalytics.aiOnlySessions,
        detail: text.aiRate(aiRate),
        icon: FiCpu,
        tone: 'cyan',
      },
      {
        label: text.openChats,
        value: openChatsCount,
        detail: language === 'no' ? 'Akkurat n\u00E5' : 'Right now',
        icon: FiHeadphones,
        tone: 'sky',
      },
      {
        label: text.activeTickets,
        value: activeTicketsCount,
        detail: language === 'no' ? 'Oppgaver som p\u00E5g\u00E5r' : 'Tasks in progress',
        icon: FiTarget,
        tone: 'slate',
      },
    ] satisfies AnalyticsCard[]
  }, [effectiveRangeAnalytics, filteredSupportChats, filteredSupportTasks, language, text])

  const no = language === 'no'
  const locale = no ? 'nb-NO' : 'en-GB'
  const periodDays = useMemo(() => {
    const first = Object.keys(dailyStats).sort()[0] || getAnalyticsDayKey()
    return getAnalyticsPeriodDays(range === 'all' ? new Date(first + 'T12:00:00Z') : rangeStart)
  }, [dailyStats, range, rangeStart])

  const timelineBuckets = useMemo(() => {
    if (range === '24h') {
      const start = Math.floor(rangeStart.getTime() / 3600000) * 3600000
      return Array.from({ length: 25 }, (_, i) => {
        const bucket = new Date(start + i * 3600000)
        const events = timelineEvents.filter(event => {
          const time = new Date(event.createdAt).getTime()
          return time >= bucket.getTime() && time < bucket.getTime() + 3600000
        })
        return { detail: bucket.toLocaleString(locale, { timeZone: 'Europe/Oslo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), label: new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Oslo' }).format(bucket), value: events.filter(e => ['visitor-message', 'assistant-reply', 'support-message', 'support-request'].includes(e.kind)).length, secondary: events.filter(e => e.kind === 'support-request').length }
      })
    }
    const groups = new Map<string, { label: string; value: number; secondary: number }>()
    periodDays.forEach(day => {
      const key = range === 'all' ? day.slice(0, 7) : day
      const date = new Date(day + 'T12:00:00Z')
      const item = groups.get(key) || { label: date.toLocaleDateString(locale, range === 'all' ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' }), value: 0, secondary: 0 }
      item.value += Number(dailyStats[day]?.totalMessages || 0)
      item.secondary += Number(dailyStats[day]?.supportRequests || 0)
      groups.set(key, item)
    })
    return [...groups.values()]
  }, [dailyStats, locale, periodDays, range, rangeStart, timelineEvents])

  const timelinePeakHours = useMemo(() => {
    const counts = Array.from({ length: 24 }, (_, hour) => ({ label: String(hour).padStart(2, '0'), value: 0 }))
    if (range === '24h') {
      timelineEvents.filter(e => ['visitor-message', 'assistant-reply', 'support-message', 'support-request'].includes(e.kind)).forEach(event => {
        counts[Number(getAnalyticsHourKey(event.createdAt))].value += 1
      })
    } else {
      periodDays.forEach(day => counts.forEach((entry, hour) => { entry.value += Number(dailyStats[day]?.hours?.[String(hour).padStart(2, '0')] || 0) }))
    }
    return counts
  }, [dailyStats, periodDays, range, timelineEvents])

  const weeklyActivity = useMemo(() => {
    const values = buildWeekdayActivity(dailyStats, periodDays, range !== '7d')
    return getWeekdayLabels(language).map((label, index) => ({
      label,
      value: values[index],
      current: range === '7d' && index === getAnalyticsWeekdayIndex(new Date()),
    }))
  }, [dailyStats, language, periodDays, range])

  const recentChats = useMemo(() => {
    const sessions = new Map<string, AiChatLog | SupportChatSession>()
    ;[...filteredAiChatLogs, ...filteredSupportChats].filter(chat => chat.updatedAt >= rangeStart).forEach(chat => {
      const previous = sessions.get(chat.sessionId)
      if (!previous || chat.updatedAt > previous.updatedAt) sessions.set(chat.sessionId, chat)
    })
    return [...sessions.values()].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()).slice(0, 5)
  }, [filteredAiChatLogs, filteredSupportChats, rangeStart])

  useEffect(() => {
    if (!chartReady || !window.google?.visualization || view !== 'geography' || !geographyRef.current || !countryEntries.length) return
    const node = geographyRef.current
    const draw = () => {
      const google = window.google
      const data = google.visualization.arrayToDataTable([[text.chartLabels.country, text.chartLabels.sessions], ...countryEntries])
      new google.visualization.GeoChart(node).draw(data, { backgroundColor: 'transparent', colorAxis: { colors: ['#dcece8', '#168577'] }, datalessRegionColor: getComputedStyle(node).getPropertyValue('--admin-surface-soft').trim() || '#edf2f5', legend: 'none' })
    }
    draw()
    const observer = new ResizeObserver(draw)
    observer.observe(node)
    return () => observer.disconnect()
  }, [chartReady, countryEntries, text, theme, view, loading])

  if (loading) return <div className="infoCard adminDataCard"><h1>{text.title}</h1><LoadingAnimation label={text.loading} /></div>

  const countryList = <div className="adminAnalyticsCountryList">
    {countryEntries.length ? countryEntries.slice(0,8).map(([country,count]) => <button key={country} type="button" className={'adminAnalyticsCountryRow ' + (selectedCountry === country ? 'is-active' : '')} onClick={() => setSelectedCountry(country)}>
      <strong>
        {countryCodeToFlagImage(country) ? <img className="adminAnalyticsCountryFlag" src={countryCodeToFlagImage(country)!} alt=""/> : <FiGlobe/>}{country === 'XX' ? (no ? 'Ukjent land' : 'Unknown country') : country}
      </strong>
      <span>
        {count}
      </span>
    </button>) : <p className="adminTaskEmptyState">
      {text.noCountryData}
    </p>}
  </div>
  const countryMessages = <section className="adminAnalyticsChartCard">
    <div className="adminAnalyticsChartHeader">
      <h2>
        {text.recentCountryMessages}
      </h2>
      <p>
        {text.recentCountryMessagesBody}
      </p>
    </div>
    <div className="adminAnalyticsMessageFeed">
      <div className="adminAnalyticsMessageFeedHeader">
        <span>
          {text.messagesFrom}
        </span>
        <strong>
          {selectedCountry}
        </strong>
      </div>
      {selectedCountryMessages.length ? selectedCountryMessages.map(message => <article key={message.id} className="adminAnalyticsMessageCard">
        <p>
          {message.text}
        </p>
        <small>
          {text.messageSentAt} {message.createdAt.toLocaleString(locale, { timeZone: 'Europe/Oslo' })}
        </small>
      </article>) : <p className="adminTaskEmptyState">
        {text.recentCountryMessagesEmpty}
      </p>}
    </div>
  </section>
  return <div className="infoCard adminDataCard adminAnalyticsPanel">
    <div className="adminSectionHeader adminAnalyticsHeader">
      <div>
        <h1>
          {text.title}
        </h1>
        <p className="adminDataHint">
          {no ? 'Samtaler, meldinger og aktivitet over tid.' : 'Conversations, messages and activity over time.'}
        </p>
        {selectedWidgetKey && <p className="adminDataHint">
          {no ? 'Viser analysen for chat' : 'Showing analytics for chat'} <strong>
            {selectedWidgetName || (no ? 'Valgt chat' : 'Selected chat')}
          </strong>.</p>}
      </div>
    </div>
    <div className="adminAnalyticsControls">
      <div className="adminAnalyticsBadge">
        {rangeAnalytics.lastActivityAt ? text.updated + ' ' + new Date(rangeAnalytics.lastActivityAt).toLocaleString(locale, { timeZone: 'Europe/Oslo' }) : text.noRecentActivity}
      </div>
      <div className="adminAnalyticsViewToggle">
        {(['overview', 'timeline', 'weekly', 'geography'] as AnalyticsView[]).map(next => <button key={next} type="button" className={view === next ? 'active' : ''} aria-pressed={view === next} onClick={() => setView(next)}>
          {next === 'overview' ? <FiPieChart/> : next === 'timeline' ? <FiTrendingUp/> : next === 'weekly' ? <FiActivity/> : <FiGlobe/>}{text[next]}
        </button>)}
      </div>
      <label className="adminTaskFilter adminAnalyticsRange">
        <span>
          <FiClock/>
          {text.timeRange}
        </span>
        <AdminDropdown value={range} options={[{value:'24h',label:text.ranges.day},{value:'7d',label:text.ranges.week},{value:'30d',label:text.ranges.month},{value:'all',label:text.ranges.all}]} onChange={value => setRange(value as AnalyticsRange)}/>
        </label>
      </div>
      <div className="adminAnalyticsSummaryStrip">
        {analyticsCards.map(card => {const Icon=card.icon;return <article key={card.label} className={'adminAnalyticsMiniStat adminAnalyticsTone-'+card.tone}>
          <span className="adminAnalyticsIcon">
            <Icon/>
          </span>
          <div className="adminAnalyticsMiniStatCopy">
            <span>
              {card.label}
            </span>
            <strong>
              {card.value}
            </strong>
          </div>
          <small>
            {card.detail}
          </small>
        </article>})}
      </div>
      {view === 'overview' && <div className="adminAnalyticsCharts">
        <section className="adminAnalyticsChartCard">
          <div className="adminAnalyticsChartHeader">
            <h2>
              {text.conversationMix}
            </h2>
            <p>
              {no ? 'Fordeling mellom AI og samtaler der support ble forespurt.' : 'Conversations handled by AI and conversations that requested support.'}
            </p>
          </div>
          <div className="analyticsMix">
            <div className={'analyticsRing'+(!effectiveRangeAnalytics.totalSessions ? ' is-empty' : '')} style={{'--mix':(effectiveRangeAnalytics.totalSessions ? effectiveRangeAnalytics.aiOnlySessions/effectiveRangeAnalytics.totalSessions*100 : 0)+'%'} as React.CSSProperties}>
              <div>
                <strong>
                  {effectiveRangeAnalytics.totalSessions}
                </strong>
                <span>
                  {no ? 'samtaler' : 'conversations'}
                </span>
              </div>
            </div>
            <div className="analyticsMixLegend">
              {[{label:no ? 'Kun AI' : 'AI only',value:effectiveRangeAnalytics.aiOnlySessions},{label:no ? 'Support forespurt' : 'Support requested',value:effectiveRangeAnalytics.supportRequests}].map((item,i) => <div key={item.label}>
                <i className={i ? 'support' : ''}/>
                <span>
                  {item.label}
                </span>
                <strong>
                  {item.value}
                </strong>
                <small>
                  {effectiveRangeAnalytics.totalSessions ? Math.round(item.value/effectiveRangeAnalytics.totalSessions*100) : 0}%</small>
              </div>)}
              <p>
                {text.chartLabels.savedFollowUps}: {effectiveRangeAnalytics.savedSupportChats}
              </p>
            </div>
          </div>
        </section>
        <div className="adminAnalyticsChartStack">
          <section className="adminAnalyticsChartCard">
            <div className="adminAnalyticsChartHeader">
              <h2>
                {text.topCountries}
              </h2>
              <p>
                {text.topCountriesHint}
              </p>
            </div>
            {countryList}
          </section>
          {countryMessages}
        </div>
      </div>}
      {view === 'timeline' && <div className="adminAnalyticsCharts">
        <section className="adminAnalyticsChartCard">
          <div className="adminAnalyticsChartHeader">
            <h2>
              {text.activityTimeline}
            </h2>
            <p>
              {no ? 'Meldinger og supportforesp\u00f8rsler' : 'Messages and support requests'} | {range === '24h' ? (no ? 'per time' : 'per hour') : range === 'all' ? (no ? 'per m\u00e5ned' : 'per month') : (no ? 'per dag' : 'per day')}
            </p>
          </div>
          <AnalyticsBars data={timelineBuckets} label={no ? 'Meldinger' : 'Messages'} secondaryLabel={no ? 'Supportforesp\u00f8rsler' : 'Support requests'} locale={locale}/>
        </section>
        <div className="adminAnalyticsChartStack">
          <section className="adminAnalyticsChartCard">
            <div className="adminAnalyticsChartHeader">
              <h2>
                {text.peakHours}
              </h2>
              <p>
                {no ? 'Meldinger fordelt p\u00e5 alle d\u00f8gnets timer.' : 'Messages across every hour of the day.'}
              </p>
            </div>
            <AnalyticsBars data={timelinePeakHours} label={no ? 'Meldinger' : 'Messages'} locale={locale} hourly/>
            <p className="analyticsCaption">
              {no ? '00.00-23.59 | Norsk tid | Totalt i valgt periode' : '00:00-23:59 | Oslo time | Total in selected period'}
            </p>
          </section>
          <section className="adminAnalyticsChartCard">
            <div className="adminAnalyticsChartHeader">
              <h2>
                {no ? 'Siste chatter' : 'Recent chats'}
              </h2>
              <p>
                {no ? 'De fem sist aktive samtalene i valgt periode.' : 'The five most recently active conversations in the selected period.'}
              </p>
            </div>
            <div className="adminAnalyticsEventList">
              {recentChats.map(chat => <article key={chat.sessionId} className="adminAnalyticsEventItem">
                <div>
                  <strong>
                    {chat.visitorName || (no ? 'Bes\u00f8kende' : 'Visitor')}
                  </strong>
                  <span>
                    {chat.countryCode === 'XX' ? '' : chat.countryCode}
                  </span>
                </div>
                <p className="analyticsChatPreview">
                  {chat.preview || (no ? 'Ingen meldinger enn\u00e5' : 'No messages yet')}
                </p>
                <small>
                  {chat.updatedAt.toLocaleString(locale, { timeZone: 'Europe/Oslo' })}
                </small>
              </article>)}{!recentChats.length && <p className="adminTaskEmptyState">
                {no ? 'Ingen chatter i valgt periode.' : 'No chats in this period.'}
              </p>}
            </div>
          </section>
        </div>
      </div>}
      {view === 'weekly' && <div className="adminAnalyticsCharts">
        <section className="adminAnalyticsChartCard">
          <div className="adminAnalyticsChartHeader">
            <h2>
              {no ? 'Aktivitet gjennom uken' : 'Activity throughout the week'}
            </h2>
            <p>
              {range === '24h' ? (no ? 'Sammenlign aktivitet fra mandag til s\u00f8ndag.' : 'Compare activity from Monday to Sunday.') : range === '7d' ? (no ? 'Meldinger de siste sju kalenderdagene, inkludert i dag. Dagens ukedag er understreket.' : 'Messages over the last seven calendar days, including today. Today is underlined.') : (no ? 'Gjennomsnittlig antall meldinger per ukedag over '+periodDays.length+' kalenderdager i valgt periode. Dager uten aktivitet er inkludert.' : 'Average messages per weekday over '+periodDays.length+' calendar days in the selected period, including inactive days.')}
            </p>
          </div>
          {range === '24h' ? <div className="analyticsWeeklyNotice">
            <FiActivity/>
            <h3>
              {no ? 'Se en hel uke for et tydeligere bilde' : 'View a full week for a clearer picture'}
            </h3>
            <p>
              {no ? '24 timer er for kort til \u00e5 sammenligne ukedager. Velg siste 7 dager for optimal visning.' : '24 hours is too short to compare weekdays. Choose the last 7 days for the best view.'}
            </p>
            <button type="button" onClick={() => setRange('7d')}>
              {no ? 'Vis siste 7 dager' : 'Show last 7 days'}
            </button>
          </div> : <AnalyticsBars data={weeklyActivity} label={range === '7d' ? (no ? 'Meldinger' : 'Messages') : (no ? 'Meldinger i gjennomsnitt' : 'Average messages')} locale={locale}/>}
        </section>
      </div>}
      {view === 'geography' && <div className="adminAnalyticsCharts">
        <section className="adminAnalyticsChartCard">
          <div className="adminAnalyticsChartHeader">
            <h2>
              {text.geographyMap}
            </h2>
            <p>
              {text.geographyMapBody}
            </p>
          </div>
          {countryEntries.length ? <div ref={geographyRef} className="adminGoogleChart adminGoogleChartTall"/> : <p className="adminTaskEmptyState">
            {text.noCountryData}
          </p>}
        </section>
        <div className="adminAnalyticsChartStack">
          <section className="adminAnalyticsChartCard">
            <div className="adminAnalyticsChartHeader">
              <h2>
                {text.countryBreakdown}
              </h2>
              <p>
                {text.topCountriesHint}
              </p>
            </div>
            {countryList}
          </section>
          {countryMessages}
        </div>
      </div>}
    </div>
}
