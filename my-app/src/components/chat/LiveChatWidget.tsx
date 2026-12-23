'use client'

import LoadingAnimation from '@/components/LoadingAnimation'

import { useEffect, useMemo, useRef, useState } from 'react'
import WidgetPreview from '@/app/landings/auth/chatWidget/components/WidgetPreview'
import '@/app/landings/auth/chatWidget/ChatWidget.css'
import './LiveChatWidget.css'
import { resolveWidgetFlow, validateWidgetContact } from '@/lib/widget-flow.mjs'
import { supportCopy } from '@/lib/widget-support-copy.mjs'
import { siteConfig } from '@/lib/site-config'
import type { ChatAssistantConfig, ChatWidgetConfig, WidgetTicket, WidgetTicketSubmission } from '@/types/database'

type WidgetMessage = {
  id: string
  role: 'user' | 'assistant' | 'support' | 'system'
  text: string
  createdAt: string
}

type SupportChatState = 'none' | 'needs-human' | 'open' | 'ai-active' | 'closed'

type WidgetConfigResponse = {
  showVintraBranding?: boolean
  businessName: string
  widgetKey: string
  widgetConfig: ChatWidgetConfig
  assistantEnabled: boolean
  assistantConfig?: ChatAssistantConfig | null
}

const emptyMessages: WidgetMessage[] = []

function sessionStorageKey(widgetKey: string) {
  return `vintra-widget-session:${widgetKey}`
}

function draftStorageKey(widgetKey: string) {
  return `vintra-widget-draft:${widgetKey}`
}

function handoffStorageKey(widgetKey: string) {
  return `vintra-widget-handoff:${widgetKey}`
}

function contactStorageKey(widgetKey: string) {
  return `vintra-widget-contact:${widgetKey}`
}

function readStoredVisitorContact(widgetKey: string) {
  if (typeof window === 'undefined') return { name: '', email: '', phone: '' }
  try {
    const raw = window.sessionStorage.getItem(contactStorageKey(widgetKey))
    if (!raw) return { name: '', email: '', phone: '' }
    const parsed = JSON.parse(raw)
    if (Number(parsed?.expiresAt || 0) <= Date.now()) {
      window.sessionStorage.removeItem(contactStorageKey(widgetKey))
      return { name: '', email: '', phone: '' }
    }
    return {
      name: String(parsed?.name || ''),
      email: String(parsed?.email || ''),
      phone: String(parsed?.phone || ''),
    }
  } catch {
    return { name: '', email: '', phone: '' }
  }
}

function writeStoredVisitorContact(widgetKey: string, contact: { name: string; email: string; phone: string }) {
  try {
    window.sessionStorage.setItem(contactStorageKey(widgetKey), JSON.stringify({
      ...contact,
      expiresAt: Date.now() + 10 * 60 * 1000,
    }))
  } catch (error) {
    console.error('Failed to store visitor contact details:', error)
  }
}

function messageId() {
  return crypto.randomUUID()
}

function stableMessageId(message: {
  id?: string
  role?: 'user' | 'assistant' | 'support' | 'system'
  text: string
  createdAt: string
}) {
  if (message.id) return message.id
  return `${message.role || 'user'}:${message.createdAt}:${message.text}`
}

function toWidgetMessage(message: {
  id?: string
  role?: 'user' | 'assistant' | 'support' | 'system'
  text: string
  createdAt: string
}): WidgetMessage {
  return {
    id: stableMessageId(message),
    role: message.role || 'user',
    text: message.text,
    createdAt: message.createdAt,
  }
}

function dedupeMessages(messages: WidgetMessage[]) {
  const seen = new Set<string>()
  return messages.filter((message) => {
    if (seen.has(message.id)) return false
    seen.add(message.id)
    return true
  })
}

export default function LiveChatWidget({ widgetKey }: { widgetKey: string }) {
  const forceOpen =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('open') === '1'
  const [configResponse, setConfigResponse] = useState<WidgetConfigResponse | null>(null)
  const [messages, setMessages] = useState<WidgetMessage[]>(emptyMessages)
  const [supportMessages, setSupportMessages] = useState<WidgetMessage[]>([])
  const [activeChannel, setActiveChannel] = useState<'chats' | 'support' | 'tasks'>('chats')
  const [supportSessionId, setSupportSessionId] = useState<string | null>(() => typeof window === 'undefined' ? null : window.localStorage.getItem('vintra-support-session:' + widgetKey))
  const aiDraftRef = useRef('')
  const supportDraftRef = useRef(typeof window === 'undefined' ? '' : window.localStorage.getItem(draftStorageKey(widgetKey) + ':support') || '')
  const changeChannel = (channel: 'chats' | 'support' | 'tasks') => {
    if (activeChannel === 'chats') aiDraftRef.current = inputValue
    if (activeChannel === 'support') supportDraftRef.current = handoffFormOpen ? pendingHumanSupportText : inputValue
    setInputValue(channel === 'support' ? supportDraftRef.current : channel === 'chats' ? aiDraftRef.current : '')
    setActiveChannel(channel)
    setError(null)
  }
  const resetAiChat = () => {
    if (sendLockRef.current) return
    const next = crypto.randomUUID()
    if (supportChatStatus !== 'none' && !supportSessionId && sessionId) {
      setSupportSessionId(sessionId)
      window.localStorage.setItem('vintra-support-session:' + widgetKey, sessionId)
    }
    setSessionId(next)
    window.localStorage.setItem(sessionStorageKey(widgetKey), next)
    setMessages(emptyMessages)
    setInputValue('')
    aiDraftRef.current = ''
    setError(null)
    setHandoffFormOpen(false)
    setPendingHumanSupportText('')
    setCaptchaToken('')
    setActiveChannel('chats')
    window.localStorage.removeItem(draftStorageKey(widgetKey))
  }
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [isOpen, setIsOpen] = useState(forceOpen)
  const [startCardVisible, setStartCardVisible] = useState(false)
  const [inputValue, setInputValue] = useState(() => {
    if (typeof window === 'undefined') return ''
    return window.localStorage.getItem(draftStorageKey(widgetKey)) || ''
  })
  const [handoffFormOpen, setHandoffFormOpen] = useState(() => {
    if (typeof window === 'undefined') return false
    try {
      const raw = window.localStorage.getItem(handoffStorageKey(widgetKey))
      if (!raw) return false
      const parsed = JSON.parse(raw)
      return Boolean(parsed?.open)
    } catch {
      return false
    }
  })
  const [handoffName, setHandoffName] = useState(() => {
    if (typeof window === 'undefined') return ''
    const savedContact = readStoredVisitorContact(widgetKey)
    if (savedContact.name) return savedContact.name
    try {
      const raw = window.localStorage.getItem(handoffStorageKey(widgetKey))
      if (!raw) return ''
      const parsed = JSON.parse(raw)
      return String(parsed?.name || '')
    } catch {
      return ''
    }
  })
  const [handoffEmail, setHandoffEmail] = useState(() => {
    if (typeof window === 'undefined') return ''
    const savedContact = readStoredVisitorContact(widgetKey)
    if (savedContact.email) return savedContact.email
    try {
      const raw = window.localStorage.getItem(handoffStorageKey(widgetKey))
      if (!raw) return ''
      const parsed = JSON.parse(raw)
      return String(parsed?.email || '')
    } catch {
      return ''
    }
  })
  const [handoffPhone, setHandoffPhone] = useState(() => {
    if (typeof window === 'undefined') return ''
    const savedContact = readStoredVisitorContact(widgetKey)
    if (savedContact.phone) return savedContact.phone
    try {
      const raw = window.localStorage.getItem(handoffStorageKey(widgetKey))
      if (!raw) return ''
      const parsed = JSON.parse(raw)
      return String(parsed?.phone || '')
    } catch {
      return ''
    }
  })
  const [pendingHumanSupportText, setPendingHumanSupportText] = useState(() => {
    if (typeof window === 'undefined') return ''
    try {
      const raw = window.localStorage.getItem(handoffStorageKey(widgetKey))
      if (!raw) return ''
      const parsed = JSON.parse(raw)
      return String(parsed?.pendingText || '')
    } catch {
      return ''
    }
  })
  const [isSending, setIsSending] = useState(false)
  const [supportChatStatus, setSupportChatStatus] = useState<SupportChatState>('none')
  const [supportTypingAt, setSupportTypingAt] = useState<string | null>(null)
  const [seenSupportReply, setSeenSupportReply] = useState('')
  const latestSupportReply = [...supportMessages].reverse().find(entry => entry.role === 'support')?.id || ''
  useEffect(() => {
    if (activeChannel === 'support' && isOpen) setSeenSupportReply(latestSupportReply)
  }, [activeChannel, isOpen, latestSupportReply])
  const [error, setError] = useState<string | null>(null)
  const ticketLoadVersion = useRef(0)
  const [ticketOpenRequest, setTicketOpenRequest] = useState(0)
  const [tickets, setTickets] = useState<WidgetTicket[]>([])
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [feedbackRating, setFeedbackRating] = useState(0)
  const [feedbackText, setFeedbackText] = useState('')
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false)
  const [rateLimitUntil, setRateLimitUntil] = useState(0)
  const [captchaToken, setCaptchaToken] = useState('')
  const [embedToken, setEmbedToken] = useState('')
  const [embedTokenExpiresAt, setEmbedTokenExpiresAt] = useState(0)
  const sendLockRef = useRef(false)
  const visitorTypingTimerRef = useRef<number | null>(null)
  const supportSnapshotRef = useRef('')

  useEffect(() => {
    window.parent.postMessage(
      {
        type: 'vintra-widget-debug',
        widgetKey,
        status: 'frame mounted',
      },
      '*'
    )
  }, [widgetKey])

  const fingerprintLight = useMemo(() => {
    const nav = typeof navigator !== 'undefined' ? navigator : undefined
    const screenRef = typeof window !== 'undefined' ? window.screen : undefined

    return [
      nav?.userAgent || 'ua:unknown',
      nav?.language || 'lang:unknown',
      nav?.platform || 'platform:unknown',
      Intl.DateTimeFormat().resolvedOptions().timeZone || 'tz:unknown',
      screenRef?.width || 0,
      screenRef?.height || 0,
      screenRef?.colorDepth || 0,
      nav?.hardwareConcurrency || 0,
      nav?.maxTouchPoints || 0,
    ].join('|')
  }, [])

  const requestEmbedToken = async (includeConfig = false, signal?: AbortSignal) => {
    const query = new URLSearchParams({ key: widgetKey })
    if (includeConfig) query.set('includeConfig', '1')
    const response = await fetch(`/api/widget/embed-token?${query}`, {
      signal,
      cache: 'no-store',
      headers: {
        'X-Vintra-Fingerprint': fingerprintLight,
      },
    })
    const data = await response.json()

    if (!response.ok || !data?.token) {
      throw new Error(data?.details || data?.error || 'Failed to load widget token')
    }

    const nextToken = String(data.token)
    const expiresInSeconds = Math.max(60, Number(data.expiresInSeconds || 600))
    setEmbedToken(nextToken)
    setEmbedTokenExpiresAt(Date.now() + expiresInSeconds * 1000)
    return { token: nextToken, config: data.config as WidgetConfigResponse | undefined }
  }

  const ensureEmbedToken = async (forceRefresh = false) => {
    if (!forceRefresh && embedToken && embedTokenExpiresAt > Date.now() + 30_000) {
      return embedToken
    }
    return (await requestEmbedToken()).token
  }

  useEffect(() => {
    if (!rateLimitUntil) return

    const timer = window.setInterval(() => {
      if (Date.now() >= rateLimitUntil) {
        setRateLimitUntil(0)
        window.clearInterval(timer)
      }
    }, 1000)

    return () => window.clearInterval(timer)
  }, [rateLimitUntil])

  useEffect(() => {
    const controller = new AbortController()
    let autoOpenTimer: number | undefined

    async function loadConfig() {
      try {
        const { config: data } = await requestEmbedToken(true, controller.signal)
        if (controller.signal.aborted) return
        if (!data?.widgetConfig) throw new Error('Failed to load widget config')

        setConfigResponse(data)
        window.parent.postMessage(
          {
            type: 'vintra-widget-debug',
            widgetKey,
            status: 'config loaded',
            details: `assistantEnabled=${String(data.assistantEnabled)}`,
          },
          '*'
        )

        const shouldAutoOpen = data.widgetConfig?.settings?.autoOpen
        const delayMs = Number(data.widgetConfig?.settings?.delayMs || 0)

        if (shouldAutoOpen) {
          autoOpenTimer = window.setTimeout(() => setIsOpen(true), delayMs)
        }
      } catch (err) {
        if (controller.signal.aborted) return
        console.error(err)
        setError('Could not load the chat widget.')
        window.parent.postMessage(
          {
            type: 'vintra-widget-debug',
            widgetKey,
            status: 'config failed',
            details: err instanceof Error ? err.message : 'unknown config error',
          },
          '*'
        )
      }
    }

    loadConfig()

    return () => {
      controller.abort()
      window.clearTimeout(autoOpenTimer)
    }
  }, [fingerprintLight, widgetKey])

  useEffect(() => {
    const existingSessionId = window.localStorage.getItem(sessionStorageKey(widgetKey))
    const currentSession = existingSessionId || crypto.randomUUID()
    if (!existingSessionId) window.localStorage.setItem(sessionStorageKey(widgetKey), currentSession)
    setSessionId(currentSession)
    const existingCaptchaToken = window.sessionStorage.getItem(`vintra-widget-captcha:${widgetKey}`)
    if (existingCaptchaToken) {
      setCaptchaToken(existingCaptchaToken)
    }
  }, [widgetKey])

  useEffect(() => {
    if (activeChannel === 'tasks') return
    window.localStorage.setItem(draftStorageKey(widgetKey) + (activeChannel === 'support' ? ':support' : ''), inputValue)
  }, [activeChannel, inputValue, widgetKey])

  useEffect(() => {
    try {
      if (!handoffFormOpen && !pendingHumanSupportText && !handoffName && !handoffEmail && !handoffPhone) {
        window.localStorage.removeItem(handoffStorageKey(widgetKey))
        return
      }

      window.localStorage.setItem(
        handoffStorageKey(widgetKey),
        JSON.stringify({
          open: handoffFormOpen,
          name: handoffName,
          email: handoffEmail,
          phone: handoffPhone,
          pendingText: pendingHumanSupportText,
        })
      )
    } catch {
      // Ignore storage failures.
    }
  }, [handoffEmail, handoffFormOpen, handoffName, handoffPhone, pendingHumanSupportText, widgetKey])

  useEffect(() => {
    if (!configResponse || !sessionId || !resolveWidgetFlow(configResponse.widgetConfig.settings, configResponse.assistantConfig || {}).supportEnabled) return

    let active = true
    let pollTimer: number | null = null
    let pollInFlight = false
    let nextPollAt = 0
    let pollingStatus = supportChatStatus

    async function syncSupportChat() {
      if (sendLockRef.current || pollInFlight || document.hidden || Date.now() < nextPollAt) return
      pollInFlight = true
      nextPollAt = Date.now() + (pollingStatus === 'open' || pollingStatus === 'needs-human' ? (isOpen ? 3500 : 15000) : 30000)
      try {
        const nextEmbedToken = await ensureEmbedToken()

        const response = await fetch(
          `/api/widget/support?key=${encodeURIComponent(widgetKey)}&sessionId=${encodeURIComponent(supportSessionId || sessionId || '')}`,
          {
            headers: {
              'X-Vintra-Embed-Token': nextEmbedToken,
              'X-Vintra-Fingerprint': fingerprintLight,
            },
          }
        )
        const data = await response.json()

        if (!response.ok || !active || sendLockRef.current) return

        const status = String(data.status || 'none') as SupportChatState
        pollingStatus = status
        nextPollAt = Date.now() + (status === 'open' || status === 'needs-human' ? (isOpen ? 3500 : 15000) : 30000)
        setSupportChatStatus(status)
        setSupportTypingAt(data.supportTypingAt ? String(data.supportTypingAt) : null)

        // A session without human support returns { status: 'none', messages: [] }.
        // That response must not replace the visitor's ongoing AI conversation.
        if (status === 'none') return

        const nextMessages = Array.isArray(data.messages) ? data.messages.map((message: any) => toWidgetMessage(message)) : []
        const nextSnapshot = JSON.stringify({
          status,
          messageCount: Number(data.messageCount || nextMessages.length || 0),
          messages: nextMessages.map((message: WidgetMessage) => ({
            id: message.id,
            role: message.role,
            text: message.text,
            createdAt: message.createdAt,
          })),
        })

        if (nextSnapshot !== supportSnapshotRef.current) {
          supportSnapshotRef.current = nextSnapshot
          setSupportMessages(nextMessages)
        }
      } catch (err) {
        if (active) {
          console.error('Support sync error:', err)
        }
      } finally { pollInFlight = false }
    }

    void syncSupportChat()
    pollTimer = window.setInterval(syncSupportChat, 3500)

    return () => {
      active = false
      if (pollTimer) window.clearInterval(pollTimer)
    }
  }, [configResponse, embedToken, embedTokenExpiresAt, fingerprintLight, sessionId, widgetKey, isOpen, supportSessionId, supportChatStatus])

  useEffect(() => {
    if (!configResponse) return

    const position = configResponse.widgetConfig.position
    const openWidth = 504
    const openHeight = 760
    const closedWidth = startCardVisible || configResponse.widgetConfig.bubbleStyle.launcherPreset === 'mascot' ? 320 : 84
    const closedHeight = startCardVisible ? 320 : 84

    window.parent.postMessage(
      {
        type: 'vintra-widget-layout',
        widgetKey,
        position,
        width: isOpen ? openWidth : closedWidth,
        height: isOpen ? openHeight : closedHeight,
      },
      '*'
    )
    window.parent.postMessage(
      {
        type: 'vintra-widget-debug',
        widgetKey,
        status: 'layout posted',
        details: `${position} ${isOpen ? 'open' : 'closed'}`,
      },
      '*'
    )
  }, [configResponse, isOpen, widgetKey, startCardVisible])

  const config = configResponse?.widgetConfig
  const flow = resolveWidgetFlow(configResponse?.widgetConfig.settings, configResponse?.assistantConfig || {})
  const supportAllowed = flow.supportEnabled
  const isHumanSupportOpen = supportAllowed && activeChannel === 'support' && supportChatStatus === 'open'
  const isHumanSupportPending = supportAllowed && activeChannel === 'support' && supportChatStatus === 'needs-human'
  const isSupportTyping =
    isHumanSupportOpen &&
    Boolean(supportTypingAt) &&
    Date.now() - new Date(supportTypingAt || 0).getTime() < 4500

  const handleToggle = (nextOpen: boolean) => {
    setIsOpen(nextOpen)
    if (!nextOpen) {
      void updateVisitorTyping(false)
    }
  }

  const isRateLimited = rateLimitUntil > Date.now()
  const cooldownSeconds = isRateLimited ? Math.max(1, Math.ceil((rateLimitUntil - Date.now()) / 1000)) : 0

  const updateVisitorTyping = async (isTyping: boolean) => {
    if (!sessionId || (!isHumanSupportPending && !isHumanSupportOpen)) return

    try {
      const nextEmbedToken = await ensureEmbedToken()
      await fetch('/api/widget/support', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Vintra-Embed-Token': nextEmbedToken,
          'X-Vintra-Fingerprint': fingerprintLight,
          ...(captchaToken ? { 'X-Vintra-Captcha-Token': captchaToken } : {}),
        },
        body: JSON.stringify({
          widgetKey,
          sessionId: supportSessionId || sessionId,
          typing: isTyping,
        }),
      })
    } catch (err) {
      console.error('Failed to sync visitor typing state:', err)
    }
  }

  useEffect(() => {
    if (visitorTypingTimerRef.current) {
      window.clearTimeout(visitorTypingTimerRef.current)
      visitorTypingTimerRef.current = null
    }

    if (!sessionId || (!isHumanSupportPending && !isHumanSupportOpen)) {
      void updateVisitorTyping(false)
      return
    }

    if (!String(inputValue || '').trim()) {
      void updateVisitorTyping(false)
      return
    }

    visitorTypingTimerRef.current = window.setTimeout(() => {
      void updateVisitorTyping(true)
    }, 450)

    return () => {
      if (visitorTypingTimerRef.current) {
        window.clearTimeout(visitorTypingTimerRef.current)
        visitorTypingTimerRef.current = null
      }
    }
  }, [captchaToken, inputValue, isHumanSupportOpen, isHumanSupportPending, sessionId, widgetKey])

  const handleSend = async (messageOverride?: string, verifiedToken = captchaToken) => {
    const text = String(messageOverride ?? inputValue).trim()
    if (!text || isSending || isRateLimited || sendLockRef.current) return
    if (supportAllowed && activeChannel === 'support' && !isHumanSupportOpen && !isHumanSupportPending) {
      setPendingHumanSupportText(text)
      setHandoffFormOpen(true)
      return
    }

    sendLockRef.current = true

    const userMessage: WidgetMessage = {
      id: messageId(),
      role: 'user',
      text,
      createdAt: new Date().toISOString(),
    }

    try {
      setIsSending(true)
      setError(null)

      if (isHumanSupportOpen || isHumanSupportPending) {
        setSupportMessages((prev) =>
          dedupeMessages([
            ...prev,
            userMessage,
          ])
        )
        setInputValue('')

        const nextEmbedToken = await ensureEmbedToken()
        const response = await fetch('/api/widget/support', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Vintra-Embed-Token': nextEmbedToken,
            'X-Vintra-Fingerprint': fingerprintLight,
            ...(verifiedToken ? { 'X-Vintra-Captcha-Token': verifiedToken } : {}),
          },
          body: JSON.stringify({
            widgetKey,
            sessionId: supportSessionId || sessionId,
            message: text,
            clientMessageId: userMessage.id,
            countryCode: '',
          }),
        })

        const data = await response.json()

        if (!response.ok) {
          if (response.status === 429 && data.captchaRequired && data.captchaQuestion && data.captchaToken) {
            setSupportMessages((prev) => prev.filter((message) => message.id !== userMessage.id))
            setInputValue(text)

            const answer = window.prompt(`${data.captchaQuestion}\n\nEnter the answer to continue:`)
            if (!answer) {
              throw new Error('Verification cancelled.')
            }

            const verifyResponse = await fetch('/api/widget/captcha/verify', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Vintra-Fingerprint': fingerprintLight,
              },
              body: JSON.stringify({
                widgetKey,
                sessionId: supportSessionId || sessionId || '',
                fingerprint: fingerprintLight,
                challengeToken: data.captchaToken,
                answer,
              }),
            })

            const verifyJson = await verifyResponse.json()
            if (!verifyResponse.ok) {
              throw new Error(verifyJson.error || 'Failed to verify captcha')
            }

            const nextCaptchaToken = String(verifyJson.captchaToken || '')
            setCaptchaToken(nextCaptchaToken)
            window.sessionStorage.setItem(`vintra-widget-captcha:${widgetKey}`, nextCaptchaToken)
            window.setTimeout(() => {
              void handleSend(text, nextCaptchaToken)
            }, 0)
            return
          }

          if (response.status === 429 && data.retryAfterSeconds) {
            setSupportMessages((prev) => prev.filter((message) => message.id !== userMessage.id))
            setInputValue(text)
            setRateLimitUntil(Date.now() + Number(data.retryAfterSeconds) * 1000)
            throw new Error(`You're sending messages too quickly. Try again in ${data.retryAfterSeconds}s.`)
          }
          if (response.status === 409) setSupportChatStatus(data.status || 'closed')
          throw new Error(data.error || 'Failed to send message')
        }

        const nextSessionId = String(data.sessionId || sessionId || messageId())
        setSupportSessionId(nextSessionId)
        window.localStorage.setItem('vintra-support-session:' + widgetKey, nextSessionId)
        setSupportChatStatus((String(data.status || 'needs-human') as SupportChatState) || 'needs-human')
        if (Array.isArray(data.messages)) {
          const nextMessages = data.messages.map((message: any) => toWidgetMessage(message))
          supportSnapshotRef.current = JSON.stringify({
            status: String(data.status || 'needs-human'),
            messageCount: Number(data.messageCount || nextMessages.length || 0),
            messages: nextMessages.map((message: WidgetMessage) => ({
              id: message.id,
              role: message.role,
              text: message.text,
              createdAt: message.createdAt,
            })),
          })
          setSupportMessages(nextMessages)
        }
      } else {
        setMessages((prev) =>
          dedupeMessages([
            ...prev,
            userMessage,
          ])
        )
        const nextEmbedToken = await ensureEmbedToken()
        const response = await fetch('/api/widget/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Vintra-Embed-Token': nextEmbedToken,
            'X-Vintra-Fingerprint': fingerprintLight,
            ...(verifiedToken ? { 'X-Vintra-Captcha-Token': verifiedToken } : {}),
          },
          body: JSON.stringify({
            widgetKey,
            sessionId,
            message: text,
            channel: 'ai',
            supportSessionId,
            history: messages,
            pageTitle: document.title,
            pageUrl: window.location.href,
          }),
        })

        const data = await response.json()

        if (!response.ok) {
          if (response.status === 429 && data.captchaRequired && data.captchaQuestion && data.captchaToken) {
            setMessages((prev) => prev.filter((message) => message.id !== userMessage.id))
            setInputValue(text)

            const answer = window.prompt(`${data.captchaQuestion}\n\nEnter the answer to continue:`)
            if (!answer) {
              throw new Error('Verification cancelled.')
            }

            const verifyResponse = await fetch('/api/widget/captcha/verify', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Vintra-Fingerprint': fingerprintLight,
              },
              body: JSON.stringify({
                widgetKey,
                sessionId: sessionId || '',
                fingerprint: fingerprintLight,
                challengeToken: data.captchaToken,
                answer,
              }),
            })

            const verifyJson = await verifyResponse.json()
            if (!verifyResponse.ok) {
              throw new Error(verifyJson.error || 'Failed to verify captcha')
            }

            const nextCaptchaToken = String(verifyJson.captchaToken || '')
            setCaptchaToken(nextCaptchaToken)
            window.sessionStorage.setItem(`vintra-widget-captcha:${widgetKey}`, nextCaptchaToken)

            setMessages((prev) => prev.filter((message) => message.id !== userMessage.id))
            setInputValue(text)
            window.setTimeout(() => {
              void handleSend(text, nextCaptchaToken)
            }, 0)
            return
          }

          if (response.status === 429 && data.retryAfterSeconds) {
            setRateLimitUntil(Date.now() + Number(data.retryAfterSeconds) * 1000)
            throw new Error(`You're sending messages too quickly. Try again in ${data.retryAfterSeconds}s.`)
          }
          throw new Error(data.error || 'Failed to send message')
        }

        const nextSessionId = String(data.sessionId || sessionId || messageId())
        setSessionId(nextSessionId)
        window.localStorage.setItem(sessionStorageKey(widgetKey), nextSessionId)

        const hasSupportChat = data.supportRequested || data.humanRequestQueued
        if (hasSupportChat) {
          const resumedId = data.supportSessionId || nextSessionId
          setSupportSessionId(resumedId)
          window.localStorage.setItem('vintra-support-session:' + widgetKey, resumedId)
          setActiveChannel('support')
          setSupportChatStatus(data.status || 'needs-human')
        }

        if (data.visitorNameRequired) {
          setPendingHumanSupportText(text)
          setHandoffFormOpen(true)
        }
        aiDraftRef.current = ''
        setInputValue(hasSupportChat ? supportDraftRef.current : '')
        window.localStorage.removeItem(draftStorageKey(widgetKey))

        if (hasSupportChat) {
          try {
            const supportEmbedToken = await ensureEmbedToken()
            const supportResponse = await fetch(
              `/api/widget/support?key=${encodeURIComponent(widgetKey)}&sessionId=${encodeURIComponent(data.supportSessionId || nextSessionId)}`,
              {
                headers: {
                  'X-Vintra-Embed-Token': supportEmbedToken,
                  'X-Vintra-Fingerprint': fingerprintLight,
                },
              }
            )
            const supportData = await supportResponse.json()
            if (supportResponse.ok && Array.isArray(supportData.messages)) {
              setSupportChatStatus((String(supportData.status || data.status || 'needs-human') as SupportChatState) || 'needs-human')
              setSupportTypingAt(supportData.supportTypingAt ? String(supportData.supportTypingAt) : null)
              setSupportMessages(supportData.messages.map((message: any) => toWidgetMessage(message)))
            }
          } catch (err) {
            console.error('Support sync after handoff failed:', err)
          }
        } else {
          setMessages((prev) => [
            ...prev,
            {
              id: messageId(),
              role: 'assistant',
              text: String(data.reply || ''),
              createdAt: new Date().toISOString(),
            },
          ])
        }

        if (data.taskFormRequested) setTicketOpenRequest(value => value + 1)
        if (data.feedbackFormRequested) {
          setFeedbackOpen(true)
        }
      }
    } catch (err) {
      console.error(err)
      const message = err instanceof Error ? err.message : ''
      if (!message.toLowerCase().includes('too quickly')) {
        setError(isHumanSupportOpen || isHumanSupportPending ? 'Support message could not be sent right now.' : 'The assistant could not reply right now.')
      }
      if (isHumanSupportOpen || isHumanSupportPending) {
        setSupportMessages((prev) => prev.filter((message) => message.id !== userMessage.id))
      } else {
        setMessages((prev) => prev.filter((message) => message.id !== userMessage.id))
      }
      setInputValue((draft) => draft.trim() ? draft : text)
    } finally {
      void updateVisitorTyping(false)
      setIsSending(false)
      sendLockRef.current = false
    }
  }

  const handleSubmitHumanHandoff = async (verifiedToken = captchaToken) => {
    const name = handoffName.trim()
    const contactError = validateWidgetContact(flow, { name, email: handoffEmail, phone: handoffPhone })
    if (contactError) { setError(contactError); return }
    if (!name || isSending || isRateLimited || sendLockRef.current) return
    const requestText = pendingHumanSupportText.trim()
    if (!requestText) return

    sendLockRef.current = true
    setIsSending(true)
    setError(null)

    try {
      const nextEmbedToken = await ensureEmbedToken()
      const response = await fetch('/api/widget/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Vintra-Embed-Token': nextEmbedToken,
          'X-Vintra-Fingerprint': fingerprintLight,
          ...(verifiedToken ? { 'X-Vintra-Captcha-Token': verifiedToken } : {}),
        },
        body: JSON.stringify({
          widgetKey,
          sessionId: supportSessionId || sessionId,
          requestHumanSupport: true,
          visitorName: name,
          visitorEmail: flow.showEmail ? handoffEmail.trim() : '',
          visitorPhone: flow.showPhone ? handoffPhone.trim() : '',
          supportRequestText: requestText,
          countryCode: '',
          pageTitle: document.title,
          pageUrl: window.location.href,
        }),
      })

      const data = await response.json()
      if (!response.ok) {
        if (response.status === 429 && data.captchaRequired && data.captchaQuestion && data.captchaToken) {
          const answer = window.prompt(`${data.captchaQuestion}\n\nEnter the answer to continue:`)
          if (!answer) {
            throw new Error('Verification cancelled.')
          }

          const verifyResponse = await fetch('/api/widget/captcha/verify', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Vintra-Fingerprint': fingerprintLight,
            },
            body: JSON.stringify({
              widgetKey,
              sessionId: supportSessionId || sessionId || '',
              fingerprint: fingerprintLight,
              challengeToken: data.captchaToken,
              answer,
            }),
          })

          const verifyJson = await verifyResponse.json()
          if (!verifyResponse.ok) {
            throw new Error(verifyJson.error || 'Failed to verify captcha')
          }

          const nextCaptchaToken = String(verifyJson.captchaToken || '')
          setCaptchaToken(nextCaptchaToken)
          window.sessionStorage.setItem(`vintra-widget-captcha:${widgetKey}`, nextCaptchaToken)

          window.setTimeout(() => {
            void handleSubmitHumanHandoff(nextCaptchaToken)
          }, 0)
          return
        }

        if (response.status === 429 && data.retryAfterSeconds) {
          setRateLimitUntil(Date.now() + Number(data.retryAfterSeconds) * 1000)
          throw new Error(`You're sending messages too quickly. Try again in ${data.retryAfterSeconds}s.`)
        }

        throw new Error(data.error || 'Failed to request human support')
      }

      if (!data.supportRequested && !data.humanRequestQueued) {
        setError(data.reply || 'Human support could not be requested right now.')
        return
      }
      const nextSessionId = String(data.sessionId || sessionId || messageId())
      if (!sessionId) {
        setSessionId(nextSessionId)
        window.localStorage.setItem(sessionStorageKey(widgetKey), nextSessionId)
      }
      setSupportChatStatus((String(data.status || 'needs-human') as SupportChatState) || 'needs-human')
      setSupportSessionId(nextSessionId)
      window.localStorage.setItem('vintra-support-session:' + widgetKey, nextSessionId)
      setActiveChannel('support')
      writeStoredVisitorContact(widgetKey, { name, email: handoffEmail.trim(), phone: handoffPhone.trim() })
      setHandoffFormOpen(false)
      setPendingHumanSupportText('')
      if (activeChannel === 'support') supportDraftRef.current = ''
      setInputValue(supportDraftRef.current)

      if (data.humanRequestQueued) {
        const createdAt = new Date().toISOString()
        setSupportMessages([
          { id: messageId(), role: 'user', text: requestText, createdAt },
          { id: messageId(), role: 'assistant', text: data.reply || supportCopy.queued, createdAt },
        ])
      }
      supportSnapshotRef.current = ''
    } catch (err) {
      console.error(err)
      const message = err instanceof Error ? err.message : ''
      if (!message.toLowerCase().includes('too quickly')) {
        setError('Human support could not be requested right now.')
      }
    } finally {
      void updateVisitorTyping(false)
      setIsSending(false)
      sendLockRef.current = false
    }
  }

  useEffect(() => {
    if (!isOpen || activeChannel !== 'tasks' || !sessionId || !flow.ticketsEnabled) return
    let cancelled = false
    const load = async () => {
      if (document.hidden) return
      const version = ++ticketLoadVersion.current
      try {
        const token = await ensureEmbedToken()
        const response = await fetch('/api/widget/tasks?key=' + encodeURIComponent(widgetKey) + '&sessionId=' + encodeURIComponent(supportSessionId || sessionId), {
          headers: { 'X-Vintra-Embed-Token': token, 'X-Vintra-Fingerprint': fingerprintLight },
        })
        const result = await response.json()
        if (!response.ok || !Array.isArray(result.tasks)) throw new Error()
        if (!cancelled && version === ticketLoadVersion.current) {
          setTickets(result.tasks)
          setError(previous => previous === 'Failed to load tasks' ? null : previous)
        }
      } catch {
        if (!cancelled && version === ticketLoadVersion.current) setError('Failed to load tasks')
      }
    }
    void load()
    const timer = window.setInterval(load, 20000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [activeChannel, isOpen, sessionId, widgetKey, flow.ticketsEnabled, supportSessionId, ticketOpenRequest])

  const handleCreateTicket = async (ticket: WidgetTicketSubmission) => {
    setError(null)
    const ticketSessionId = supportSessionId || sessionId || crypto.randomUUID()
    const token = await ensureEmbedToken()
    const response = await fetch('/api/widget/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Vintra-Embed-Token': token, 'X-Vintra-Fingerprint': fingerprintLight },
      body: JSON.stringify({ ...ticket, widgetKey, sessionId: ticketSessionId }),
    })
    const result = await response.json()
    if (!response.ok || !result.task?.id) throw new Error(result.error || 'Failed to create task')
    ticketLoadVersion.current++
    if (!('taskId' in ticket)) writeStoredVisitorContact(widgetKey, {
      name: ticket.visitorName,
      email: ticket.visitorEmail,
      phone: ticket.visitorPhone,
    })
    if (!sessionId) {
      setSessionId(ticketSessionId)
      window.localStorage.setItem(sessionStorageKey(widgetKey), ticketSessionId)
    }
    if (!supportSessionId) { setSupportSessionId(ticketSessionId); window.localStorage.setItem('vintra-support-session:' + widgetKey, ticketSessionId) }
    if (result.task) setTickets(previous => [result.task, ...previous.filter(item => item.id !== result.task.id)])
  }

  const handleSubmitFeedback = async () => {
    if (feedbackSubmitting || !feedbackText.trim() || isRateLimited) return
    const feedbackSessionId = sessionId || crypto.randomUUID()
    if (!sessionId) setSessionId(feedbackSessionId)

    setFeedbackSubmitting(true)
    setError(null)

    try {
      const nextEmbedToken = await ensureEmbedToken()
      const response = await fetch('/api/widget/feedback', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Vintra-Embed-Token': nextEmbedToken,
          'X-Vintra-Fingerprint': fingerprintLight,
          ...(captchaToken ? { 'X-Vintra-Captcha-Token': captchaToken } : {}),
        },
        body: JSON.stringify({
          widgetKey,
          sessionId: feedbackSessionId,
          rating: feedbackRating,
          text: feedbackText,
          pageTitle: document.title,
          pageUrl: window.location.href,
        }),
      })

      const data = await response.json()
      if (!response.ok) {
        if (response.status === 429 && data.captchaRequired && data.captchaQuestion && data.captchaToken) {
          const answer = window.prompt(`${data.captchaQuestion}\n\nEnter the answer to continue:`)
          if (!answer) {
            throw new Error('Verification cancelled.')
          }

          const verifyResponse = await fetch('/api/widget/captcha/verify', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Vintra-Fingerprint': fingerprintLight,
            },
            body: JSON.stringify({
              widgetKey,
              sessionId,
              fingerprint: fingerprintLight,
              challengeToken: data.captchaToken,
              answer,
            }),
          })

          const verifyJson = await verifyResponse.json()
          if (!verifyResponse.ok) {
            throw new Error(verifyJson.error || 'Failed to verify captcha')
          }

          const nextCaptchaToken = String(verifyJson.captchaToken || '')
          setCaptchaToken(nextCaptchaToken)
          window.sessionStorage.setItem(`vintra-widget-captcha:${widgetKey}`, nextCaptchaToken)

          window.setTimeout(() => {
            void handleSubmitFeedback()
          }, 0)
          return
        }

        if (response.status === 429 && data.retryAfterSeconds) {
          setRateLimitUntil(Date.now() + Number(data.retryAfterSeconds) * 1000)
          setError(null)
          throw new Error(`You're sending messages too quickly. Try again in ${data.retryAfterSeconds}s.`)
        }
        throw new Error(data.error || 'Failed to submit feedback')
      }

      setFeedbackOpen(false)
      setFeedbackText('')
      setFeedbackRating(0)
    } catch (err) {
      console.error(err)
      const message = err instanceof Error ? err.message : ''
      if (!message.toLowerCase().includes('too quickly')) {
        setError('The feedback form could not be submitted right now.')
      }
    } finally {
      setFeedbackSubmitting(false)
    }
  }

  if (!config) {
    return (
      <div className="widget-frame-shell">
        <div className="widget-frame-fallback">{error || <LoadingAnimation label="Loading widget…" />}</div>
      </div>
    )
  }

  const privacyUrl = `${siteConfig.url}/policy`
  const title = config.customBranding?.title || configResponse?.businessName || 'Support Chat'
  const description =
    config.customBranding?.description || `Ask a question and we will help you. Please avoid sharing sensitive information in chat. Read our privacy policy: ${privacyUrl}`

  const visibleMessages = activeChannel === 'support' ? supportMessages : messages
  const widgetMessages = visibleMessages.length || activeChannel === 'support'
    ? visibleMessages.map((message) => ({
        id: message.id,
        text: message.text,
        createdAt: message.createdAt,
        isBot: message.role === 'assistant',
        role: message.role,
      }))
    : [
        {
          id: 'initial-runtime-message',
          text: `Ask a question to start chatting with ${configResponse?.businessName || 'us'}. Please avoid sharing sensitive information in chat. Read our privacy policy: ${privacyUrl}`,
          isBot: true,
        },
      ]

  return (
    <div className="widget-frame-shell">
      <WidgetPreview
        showVintraBranding={configResponse.showVintraBranding !== false}
        localization={configResponse.assistantConfig?.localization}
        startCard={configResponse.assistantConfig?.startCard}
        translationWidgetKey={widgetKey}
        translationEmbedToken={embedToken || undefined}
        translationFingerprint={fingerprintLight}
        onStartCardVisibleChange={setStartCardVisible}
        bubbleStyle={config.bubbleStyle}
        headerStyle={config.headerStyle}
        bodyStyle={config.bodyStyle}
        footerStyle={config.footerStyle}
        settings={config.settings}
        aiEnabled={configResponse.assistantEnabled}
        activeChannel={activeChannel}
        onChannelChange={changeChannel}
        onResetChat={resetAiChat}
        onRequestSupport={(request) => {
          setPendingHumanSupportText(inputValue.trim() || request)
          setActiveChannel('support')
          setHandoffFormOpen(true)
        }}
        supportEnabled={supportAllowed}
        ticketsEnabled={flow.ticketsEnabled}
        onOpenReview={() => setFeedbackOpen(true)}
        tickets={tickets}
        ticketOpenRequest={ticketOpenRequest}
        supportUnread={activeChannel !== 'support' && Boolean(latestSupportReply && latestSupportReply !== seenSupportReply)}
        humanSupportStatus={supportChatStatus}
        visitorContact={{ name: handoffName, email: handoffEmail, phone: handoffPhone }}
        onVisitorContactChange={(contact) => {
          setHandoffName(contact.name)
          setHandoffEmail(contact.email)
          setHandoffPhone(contact.phone)
        }}
        onCreateTicket={handleCreateTicket}
        position={config.position}
        colorTheme={config.colorTheme}
        appearance={config.appearance}
        customBranding={{
          title,
          description,
          logo: config.customBranding?.logo,
          logoStyle: config.customBranding?.logoStyle,
        }}
        assistantIcons={{ ...configResponse?.assistantConfig?.widgetIcons, ...config.widgetIcons }}
        variant="embedded"
        messagesOverride={widgetMessages}
        inputValueOverride={inputValue}
        onInputValueChange={setInputValue}
        onSendMessage={handleSend}
        faqSuggestionsEnabled={Boolean(configResponse?.assistantConfig?.faqSuggestionsEnabled)}
        faqSuggestions={configResponse?.assistantConfig?.faqSuggestions || []}
        conversationCardsEnabled={Boolean(configResponse?.assistantConfig?.conversationCardsEnabled)}
        conversationCardsLimit={Number(configResponse?.assistantConfig?.conversationCardsLimit || 4)}
        conversationCards={configResponse?.assistantConfig?.conversationCards || []}
        openOverride={isOpen}
        onToggleOpen={handleToggle}
        statusText={configResponse?.assistantEnabled ? 'AI live' : 'AI off'}
        disableInput={feedbackOpen || isRateLimited || (supportAllowed && handoffFormOpen)}
        disableSend={isSending}
        bubbleActivityState={isSending && !(isHumanSupportOpen || isHumanSupportPending) ? 'replying' : 'idle'}
        bubbleAttentionPending={isSending || isHumanSupportPending || (isHumanSupportOpen && supportMessages[supportMessages.length - 1]?.role === 'user')}
        supportTypingIndicator={isSupportTyping}
        humanHandoffOverlay={{
          open: supportAllowed && handoffFormOpen,
          message: pendingHumanSupportText,
          onMessageChange: setPendingHumanSupportText,
          name: handoffName,
          email: handoffEmail,
          phone: handoffPhone,
          submitting: isSending,
          onNameChange: setHandoffName,
          onEmailChange: setHandoffEmail,
          onPhoneChange: setHandoffPhone,
          onSubmit: () => {
            void handleSubmitHumanHandoff()
          },
          onClose: () => {
            setHandoffFormOpen(false)
            setPendingHumanSupportText('')
            if (activeChannel === 'support') setInputValue(pendingHumanSupportText)
            setError(null)
          },
        }}
        feedbackOverlay={{
          open: feedbackOpen,
          rating: feedbackRating,
          text: feedbackText,
          submitting: feedbackSubmitting,
          onRatingChange: setFeedbackRating,
          onTextChange: setFeedbackText,
          onSubmit: handleSubmitFeedback,
          onClose: () => {
            setFeedbackOpen(false)
            setFeedbackText('')
            setFeedbackRating(0)
          },
        }}
        errorMessage={
          isRateLimited
            ? `Please wait ${cooldownSeconds}s before sending another message.`
            : error
        }
      />
    </div>
  )
}
