import { allowWidgetRequest, boundedWidgetHistory } from '@/lib/widget-request-budget.mjs'
import { chatPrompt, fallbackSupportKeywords } from '@/lib/chat-prompt'
import { isHumanSupportRequest, filterContactDisclosure } from '@/lib/assistant-answer-policy.mjs'
import { resolveWidgetFlow, validateWidgetContact } from '@/lib/widget-flow.mjs'
import { reserveUsage } from '@/lib/billing/usage.mjs'
import { saveChatWithNotifications } from '@/lib/notifications.server'
import { hasAvailableSupportAgent } from '@/lib/widget-support-presence.server'
import { NextRequest, NextResponse } from 'next/server'
import { FieldValue } from 'firebase-admin/firestore'
import { adminDb } from '@/lib/firebase-admin'
import { getBusinessByWidgetKey } from '@/lib/widget.server'
import { getDailyConversationCount, getPlanLimits, getTodayUsageKey } from '@/lib/subscription'
import { countCharacters, getClientIp } from '@/lib/widget-security'
import { enforceWidgetRateLimit } from '@/lib/widget-rate-limit.server'
import { authorizeWidgetRequest, getOrCreateWidgetEmbedSecret } from '@/lib/widget-embed-token.server'
import { createWidgetCaptchaChallenge, verifyWidgetCaptchaToken } from '@/lib/widget-captcha.server'
import { generateChatReply, WorkersAIError } from '@/lib/cloudflare-ai.server'
import { cloudflareSettings, modelUsageKey } from '@/lib/cloudflare-models.mjs'
import { getAnalyticsDayKey, getAnalyticsHourKey } from '@/lib/chat-analytics'

export const maxDuration = 180

function corsHeaders(origin?: string | null) {
  return {
    'Access-Control-Allow-Origin': origin || '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, X-Vintra-Embed-Token, X-Vintra-Fingerprint, X-Vintra-Captcha-Token, X-Vintra-App-Origin, X-Vintra-Debug',
    Vary: 'Origin',
  }
}

type IncomingMessage = {
  id?: string
  role: 'user' | 'assistant'
  text: string
  createdAt?: string
}

const fallbackFeedbackKeywords = [
  'feedback',
  'review',
  'rating',
  'star',
  'stars',
  'vurdering',
  'anmeldelse',
  'tilbakemelding',
]

const fallbackTaskKeywords = [
  'ticket',
  'task',
  'case',
  'issue',
  'problem',
  'support ticket',
  'create ticket',
  'open ticket',
  'lag oppgave',
  'lag ticket',
  'opprett ticket',
  'opprett sak',
]

const MAX_WIDGET_MESSAGE_CHARS = 300
function buildHumanHandoffReply() {
  return 'Jeg kobler deg til menneskelig support. Du kan fortsatt bruke AI-chatten mens du venter på at en medarbeider svarer.'
}
function buildNoAgentReply(allowVisitorCreation: boolean) {
  return allowVisitorCreation
    ? 'Det er ingen menneskelige medarbeidere ledige akkurat nå. Jeg kan fortsatt hjelpe deg her. Hvis du ønsker det, kan du sende inn en ticket via ticket-knappen; teamet følger opp når de kan.'
    : 'Det er ingen menneskelige medarbeidere ledige akkurat nå. Jeg har sendt en forespørsel til supportteamet om oppfølging, men kan ikke garantere når den blir sett eller besvart. Jeg kan fortsatt hjelpe deg her imens.'
}
function buildNameRequestReply(humanAvailable = true, allowVisitorCreation = false) {
  if (humanAvailable) return 'To connect you with human support, please add your contact details. You can keep using the AI chat while you wait.'
  return allowVisitorCreation
    ? 'No human support staff are available right now. I can still help here. Add your contact details to leave a request, or create a ticket if you prefer.'
    : 'No human support staff are available right now. Add your contact details and I will send a follow-up request, but I cannot guarantee when it will be seen or answered. You can keep using the AI chat.'
}
function trimHistory(history: unknown[]): IncomingMessage[] {
  return boundedWidgetHistory(history).map((message: { role: 'user' | 'assistant'; text: string }) => ({
    ...message, id: crypto.randomUUID(), createdAt: new Date().toISOString(),
  }))
}

function didUserRequestHumanSupport(message: string, keywords: string[]) {
  return isHumanSupportRequest(message, keywords)
}

function didUserRequestFeedback(message: string, keywords: string[]) {
  const normalized = message.toLowerCase()
  if (/\b(?:no|not|never|don't|dont|nei|ikke)\b/.test(normalized)) return false
  return keywords.some((keyword) => normalized.includes(keyword.toLowerCase()))
}

function didAssistantOfferFeedback(history: IncomingMessage[]) {
  const latestAssistantMessage = [...history].reverse().find((entry) => entry.role === 'assistant')
  if (!latestAssistantMessage) return false
  return /(?:give|leave|write|submit).{0,24}(?:review|feedback)|(?:gi|legge igjen|skrive).{0,24}(?:anmeldelse|tilbakemelding)/i.test(
    latestAssistantMessage.text
  )
}

function isAffirmativeReply(message: string) {
  return /^(?:yes|yes please|sure|okay|ok|yep|yeah|ja|ja takk|gjerne|klart|selvsagt|absolutely)[.!\s]*$/i.test(
    message.trim()
  )
}

function didUserRequestTask(message: string, keywords: string[]) {
  const normalized = message.toLowerCase()
  return keywords.some((keyword) => normalized.includes(keyword.toLowerCase()))
}

function getRequestCountryCode(req: NextRequest) {
  const headerCountry =
    req.headers.get('x-vercel-ip-country') ||
    req.headers.get('x-country-code') ||
    (req as any).geo?.country

  const country = String(headerCountry || 'XX').trim().toUpperCase()
  return /^[A-Z]{2}$/.test(country) ? country : 'XX'
}

function createAnalyticsEvent(
  kind: string,
  sessionId: string,
  countryCode?: string,
  widgetKey?: string
) {
  return {
    id: crypto.randomUUID(),
    kind,
    sessionId,
    widgetKey,
    countryCode,
    createdAt: new Date(),
  }
}

function buildDailyStatUpdatePaths(date: Date, countryCode: string) {
  const dayKey = getAnalyticsDayKey(date)
  const hourKey = getAnalyticsHourKey(date)

  return {
    dayKey,
    hourKey,
    messageCountPath: `chatAnalytics.dailyStats.${dayKey}.totalMessages`,
    sessionCountPath: `chatAnalytics.dailyStats.${dayKey}.totalSessions`,
    supportRequestsPath: `chatAnalytics.dailyStats.${dayKey}.supportRequests`,
    savedSupportChatsPath: `chatAnalytics.dailyStats.${dayKey}.savedSupportChats`,
    hourPath: `chatAnalytics.dailyStats.${dayKey}.hours.${hourKey}`,
    countryPath: `chatAnalytics.dailyStats.${dayKey}.countryCounts.${countryCode}`,
  }
}

function sanitizeAiChatMessages(history: IncomingMessage[]) {
  return history
    .filter((entry) => entry.role === 'user' || entry.role === 'assistant')
    .map((entry) => ({
      id: entry.id || crypto.randomUUID(),
      role: entry.role,
      text: String(entry.text || '').trim(),
      createdAt: entry.createdAt ? new Date(entry.createdAt) : new Date(),
    }))
    .filter((entry) => entry.text.length > 0)
}

async function persistAiOnlyChatLog(args: {
  businessId: string
  sessionId: string
  widgetKey: string
  countryCode: string
  pageTitle?: string
  pageUrl?: string
  visitorName?: string
  messageTimeline: IncomingMessage[]
}) {
  const aiChatLogRef = adminDb
    .collection('businesses')
    .doc(args.businessId)
    .collection('aiChatLogs')
    .doc(args.sessionId)
  const aiChatLogSnap = await aiChatLogRef.get()
  const sanitizedMessages = sanitizeAiChatMessages(args.messageTimeline)
  const latestVisitorMessage = [...sanitizedMessages]
    .reverse()
    .find((entry) => entry.role === 'user')
  const preview = latestVisitorMessage?.text || sanitizedMessages.at(-1)?.text || ''

  await adminDb.runTransaction(async tx => {
    const business = await tx.get(aiChatLogRef.parent.parent!)
    if (!business.exists || business.data()?.deletionPending) return
    tx.set(aiChatLogRef, {
      sessionId: args.sessionId,
      businessId: args.businessId,
      widgetKey: args.widgetKey,
      countryCode: args.countryCode,
      pageTitle: args.pageTitle || null,
      pageUrl: args.pageUrl || null,
      visitorName: args.visitorName || null,
      preview,
      messageCount: sanitizedMessages.length,
      messages: sanitizedMessages,
      createdAt: aiChatLogSnap.exists
        ? aiChatLogSnap.data()?.createdAt || FieldValue.serverTimestamp()
        : FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true })
  })
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: corsHeaders(req.headers.get('origin')),
  })
}

export async function POST(req: NextRequest) {
  try {
    const headers = corsHeaders(req.headers.get('origin'))
    if (!allowWidgetRequest(getClientIp(req))) return NextResponse.json({ error: 'Too many requests', retryAfterSeconds: 60 }, { status: 429, headers })
    const rawBody = await req.text()
    if (Buffer.byteLength(rawBody, 'utf8') > 32_768) return NextResponse.json({ error: 'Request too large' }, { status: 413, headers })
    let body
    try { body = JSON.parse(rawBody) } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400, headers }) }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return NextResponse.json({ error: 'Invalid request' }, { status: 400, headers })
    const widgetKey = String(body.widgetKey || '')
    const message = String(body.message || '').trim()
    const sessionId = String(body.sessionId || crypto.randomUUID())
    const pageTitle = body.pageTitle ? String(body.pageTitle) : undefined
    const pageUrl = body.pageUrl ? String(body.pageUrl) : undefined
    const visitorName = body.visitorName ? String(body.visitorName).trim() : ''
    const visitorEmail = body.visitorEmail ? String(body.visitorEmail).trim() : ''
    const visitorPhone = body.visitorPhone ? String(body.visitorPhone).trim() : ''
    const countryCode = getRequestCountryCode(req)
    const requestHumanSupport = Boolean(body.requestHumanSupport)
    const supportRequestText = body.supportRequestText ? String(body.supportRequestText).trim() : ''
    const history = trimHistory(Array.isArray(body.history) ? body.history : [])
    const requestFeedbackForm =
      didUserRequestFeedback(message, fallbackFeedbackKeywords) ||
      (didAssistantOfferFeedback(history) && isAffirmativeReply(message))
    const requestTaskForm = didUserRequestTask(message, fallbackTaskKeywords)
    const fingerprint = String(req.headers.get('x-vintra-fingerprint') || body.fingerprint || '').trim()
    const captchaToken = String(req.headers.get('x-vintra-captcha-token') || body.captchaToken || '').trim()

    if (!widgetKey || (!message && !requestHumanSupport)) {
      return NextResponse.json(
        { error: 'Missing widget key or message' },
        { status: 400, headers }
      )
    }

    if (widgetKey.length > 128 || sessionId.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(sessionId) || countCharacters(message) > MAX_WIDGET_MESSAGE_CHARS) {
      return NextResponse.json({ error: 'Invalid widget, session or message length' }, { status: 400, headers })
    }
    const business = await getBusinessByWidgetKey(widgetKey)

    if (!business?.chatWidgetConfig) {
      return NextResponse.json({ error: 'Widget not found' }, { status: 404, headers })
    }

    const access = await authorizeWidgetRequest({ req, business })
    if (!access.allowed) {
      return NextResponse.json({ error: access.reason }, { status: 403, headers })
    }

    const captchaSecret = captchaToken ? await getOrCreateWidgetEmbedSecret(business.id) : ''
    const captchaVerification = captchaToken
      ? verifyWidgetCaptchaToken({
          secret: captchaSecret,
          captchaToken,
          businessId: business.id,
          widgetKey,
          sessionId,
          fingerprint,
          clientIp: getClientIp(req),
        })
      : { valid: false as const }

    const clientId = getClientIp(req)
    const rateLimitCheck = await enforceWidgetRateLimit({
      businessId: business.id,
      widgetKey,
      clientId,
      sessionId,
      fingerprint,
      action: 'widget-chat',
      rules: [
        { windowMs: 10_000, maxRequests: 3 },
        { windowMs: 60_000, maxRequests: 15 },
      ],
      captchaRules: [
        { windowMs: 60_000, maxRequests: 60 },
        { windowMs: 3_600_000, maxRequests: 240 },
      ],
      captchaTokenValid: captchaVerification.valid,
    })

    if (!rateLimitCheck.allowed) {
      if (rateLimitCheck.captchaRequired) {
        const challenge = createWidgetCaptchaChallenge({
          secret: captchaSecret || await getOrCreateWidgetEmbedSecret(business.id),
          businessId: business.id,
          widgetKey,
          sessionId,
          fingerprint,
          clientIp: clientId,
        })

        return NextResponse.json(
          {
            error: 'Captcha required',
            captchaRequired: true,
            captchaQuestion: challenge.question,
            captchaToken: challenge.challengeToken,
            captchaExpiresInSeconds: challenge.expiresInSeconds,
          },
          { status: 429, headers }
        )
      }

      return NextResponse.json(
        {
          error: `You're sending messages too quickly. Please wait ${rateLimitCheck.retryAfterSeconds}s and try again.`,
          retryAfterSeconds: rateLimitCheck.retryAfterSeconds,
        },
        { status: 429, headers }
      )
    }

    if (message && countCharacters(message) > MAX_WIDGET_MESSAGE_CHARS) {
      return NextResponse.json(
        { error: `Message is too long. Max ${MAX_WIDGET_MESSAGE_CHARS} characters.` },
        { status: 400, headers }
      )
    }

    if (sessionId.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(sessionId)) {
      return NextResponse.json({ error: 'Invalid session ID' }, { status: 400, headers })
    }
    const usage = await reserveUsage(adminDb, business.id, widgetKey, sessionId)
    const todayKey = getTodayUsageKey()
    const isNewConversation = usage.isNewConversation
    if ('retry' in usage && usage.retry) {
      return NextResponse.json({ error: 'Chatten er opptatt akkurat nå. Prøv igjen om noen sekunder.', code: 'USAGE_BUSY' }, { status: 503, headers: { ...headers, 'Retry-After': '3' } })
    }
    if (!usage.allowed) {
      return NextResponse.json({ error: 'Dagens grense for chat er nådd. Prøv igjen i morgen.', code: 'PLAN_LIMIT_REACHED' }, { status: 429, headers })
    }

    const assistantConfig = business.chatAssistantConfig || {
      contactSharing: { enabled: false },
      enabled: true,
      ...cloudflareSettings(),
      strictContextOnly: true,
      strictness: 'balanced' as const,
      systemPrompt: '',
      businessContext: '',
      businessProfile: {
        businessName: String(business.name || ''),
        industry: '',
        shortDescription: '',
        toneOfVoice: 'professional, warm, helpful',
        language: 'English',
        multilingual: false,
        mainGoal: 'convert visitors into leads',
        fallbackContact: '',
      },
      knowledgeBase: {
        websiteUrls: [],
        uploadedDocuments: [],
        manualNotes: '',
        openingHours: '',
        contactInfo: '',
        addresses: '',
        keyFAQs: [],
      },
      integrations: {
        replyToQuestions: true,
        collectLeads: true,
        bookMeetings: false,
        routeToPages: true,
        createSupportTickets: false,
        fetchOrderStatus: false,
        handoffToHuman: true,
      },
      restrictions: '',
      supportTriggerKeywords: fallbackSupportKeywords,
      humanSupportEnabled: true,
      handoffMessage:
        'I understand. I am putting you through to a human assistant now. Please hold on while I connect you with someone available.',
      faqSuggestionsEnabled: false,
      faqSuggestions: [],
      conversationCardsEnabled: false,
      conversationCardsLimit: 4,
      conversationCards: [],
      widgetIcons: {
        avatarIcon: 'FiMessageCircle',
        heroIcon: 'FiMessageCircle',
        aiIcon: 'FiCpu',
        supportIcon: 'FiLifeBuoy',
        userIcon: 'FiUser',
      },
      startLanguage: 'English',
      replyInUserLanguage: true,
      responseStyle: '',
      extraInstructions: '',
      forceSelectedModelOnly: false,
    }
    const flow = resolveWidgetFlow(business.chatWidgetConfig?.settings, assistantConfig)
    const humanSupportEnabled = flow.supportEnabled
    const taskTabEnabled = flow.allowVisitorCreation
    const reviewTabEnabled = flow.reviewsEnabled

    if (requestFeedbackForm && reviewTabEnabled) {
      const businessRef = adminDb.collection('businesses').doc(business.id)
      const todayKey = getTodayUsageKey()
      const now = new Date()
      const statPaths = buildDailyStatUpdatePaths(now, countryCode)
      const analyticsTimelineEvents = [
        createAnalyticsEvent('visitor-message', sessionId, countryCode, widgetKey),
      ]

      if (isNewConversation) {
        analyticsTimelineEvents.unshift(
          createAnalyticsEvent('session-start', sessionId, countryCode, widgetKey)
        )
      }

      const finalReply = 'Absolutely. I opened a quick feedback form for you.'

      await businessRef.update({
        updatedAt: FieldValue.serverTimestamp(),
        'chatAnalytics.totalMessages': FieldValue.increment(1),
        'chatAnalytics.lastChatAt': FieldValue.serverTimestamp(),
        'chatAnalytics.timeline': FieldValue.arrayUnion(...analyticsTimelineEvents),
        [statPaths.messageCountPath]: FieldValue.increment(1),
        [statPaths.hourPath]: FieldValue.increment(1),
        ...(!isNewConversation ? {} : {
          'chatAnalytics.totalSessions': FieldValue.increment(1),
          'chatAnalytics.aiOnlySessions': FieldValue.increment(1),
          [`chatAnalytics.dailyConversationCounts.${todayKey}`]: FieldValue.increment(1),
          [`chatAnalytics.countryCounts.${countryCode}`]: FieldValue.increment(1),
          [statPaths.sessionCountPath]: FieldValue.increment(1),
          [statPaths.countryPath]: FieldValue.increment(1),
        }),
      })

      return NextResponse.json(
        {
          sessionId,
          reply: finalReply,
          feedbackFormRequested: true,
          countryCode,
        },
        { headers }
      )
    }

    if (requestTaskForm && taskTabEnabled) {
      const businessRef = adminDb.collection('businesses').doc(business.id)
      const todayKey = getTodayUsageKey()
      const now = new Date()
      const statPaths = buildDailyStatUpdatePaths(now, countryCode)
      const analyticsTimelineEvents = [
        createAnalyticsEvent('visitor-message', sessionId, countryCode, widgetKey),
      ]

      if (isNewConversation) {
        analyticsTimelineEvents.unshift(
          createAnalyticsEvent('session-start', sessionId, countryCode, widgetKey)
        )
      }

      await businessRef.update({
        updatedAt: FieldValue.serverTimestamp(),
        'chatAnalytics.totalMessages': FieldValue.increment(1),
        'chatAnalytics.lastChatAt': FieldValue.serverTimestamp(),
        'chatAnalytics.timeline': FieldValue.arrayUnion(...analyticsTimelineEvents),
        [statPaths.messageCountPath]: FieldValue.increment(1),
        [statPaths.hourPath]: FieldValue.increment(1),
        ...(!isNewConversation ? {} : {
          'chatAnalytics.totalSessions': FieldValue.increment(1),
          'chatAnalytics.aiOnlySessions': FieldValue.increment(1),
          [`chatAnalytics.dailyConversationCounts.${todayKey}`]: FieldValue.increment(1),
          [`chatAnalytics.countryCounts.${countryCode}`]: FieldValue.increment(1),
          [statPaths.sessionCountPath]: FieldValue.increment(1),
          [statPaths.countryPath]: FieldValue.increment(1),
        }),
      })

      return NextResponse.json(
        {
          sessionId,
          reply: 'Absolutely. I opened a support ticket form for you.',
          taskFormRequested: true,
          countryCode,
        },
        { headers }
      )
    }

    if (requestHumanSupport) {
      if (!humanSupportEnabled) {
        return NextResponse.json(
          {
            sessionId,
            reply:
              'Human support is currently turned off for this website. Please continue with the AI assistant or try again later.',
            supportRequested: false,
            countryCode,
          },
          { headers }
        )
      }

      const humanAvailable = await hasAvailableSupportAgent(business.id)
      const contactError = validateWidgetContact(flow, { name: visitorName, email: visitorEmail, phone: visitorPhone })
      if (visitorName && contactError) return NextResponse.json({ error: contactError }, { status: 400, headers })
      if (!visitorName) {
        return NextResponse.json(
          {
            sessionId,
            reply: buildNameRequestReply(humanAvailable, flow.allowVisitorCreation),
            supportRequested: false,
            humanAvailable,
            visitorNameRequired: true,
            countryCode,
          },
          { headers }
        )
      }

      if (!supportRequestText) {
        return NextResponse.json(
          { error: 'Missing support request text' },
          { status: 400, headers }
        )
      }

      if (countCharacters(supportRequestText) > MAX_WIDGET_MESSAGE_CHARS) {
        return NextResponse.json(
          { error: `Support request is too long. Max ${MAX_WIDGET_MESSAGE_CHARS} characters.` },
          { status: 400, headers }
        )
      }

      const now = new Date()
      const handoffReply = humanAvailable ? buildHumanHandoffReply() : buildNoAgentReply(flow.allowVisitorCreation)
      const userSupportMessage = {
        id: crypto.randomUUID(),
        role: 'user',
        text: supportRequestText,
        createdAt: now.toISOString(),
      }
      const assistantSupportMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        text: handoffReply,
        createdAt: now.toISOString(),
      }
      const supportMessages = [userSupportMessage, assistantSupportMessage]
      const businessRef = adminDb.collection('businesses').doc(business.id)
      const supportChatRef = businessRef.collection('supportChats').doc(sessionId)
      const supportChatSnap = await supportChatRef.get()
      const isNewSupportChat = !supportChatSnap.exists
      const statPaths = buildDailyStatUpdatePaths(now, countryCode)

      await saveChatWithNotifications(supportChatRef,
        {
          sessionId,
          widgetKey,
          businessId: business.id,
          status: 'needs-human',
          source: 'widget',
          preview: supportRequestText,
          visitorName,
          visitorEmail: visitorEmail || null,
          visitorPhone: visitorPhone || null,
          countryCode,
          pageTitle: pageTitle || null,
          pageUrl: pageUrl || null,
          messageCount: supportMessages.length,
          messages: supportMessages,
          supportRequestedAt: supportChatSnap.exists
            ? supportChatSnap.data()?.supportRequestedAt || FieldValue.serverTimestamp()
            : FieldValue.serverTimestamp(),
          visitorTypingAt: FieldValue.delete(),
          visitorTypingBy: FieldValue.delete(),
          createdAt: supportChatSnap.exists
            ? supportChatSnap.data()?.createdAt || FieldValue.serverTimestamp()
            : FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        [userSupportMessage]
      )

      const analyticsUpdates: Record<string, unknown> = {
        updatedAt: FieldValue.serverTimestamp(),
        'chatAnalytics.totalMessages': FieldValue.increment(1),
        'chatAnalytics.lastChatAt': FieldValue.serverTimestamp(),
        'chatAnalytics.supportRequests': FieldValue.increment(isNewSupportChat ? 1 : 0),
        'chatAnalytics.savedSupportChats': FieldValue.increment(isNewSupportChat ? 1 : 0),
        'chatAnalytics.timeline': FieldValue.arrayUnion(
          ...(isNewConversation ? [createAnalyticsEvent('session-start', sessionId, countryCode, widgetKey)] : []),
          createAnalyticsEvent('support-request', sessionId, countryCode, widgetKey)
        ),
        [statPaths.messageCountPath]: FieldValue.increment(1),
        [statPaths.hourPath]: FieldValue.increment(1),
        [statPaths.supportRequestsPath]: FieldValue.increment(isNewSupportChat ? 1 : 0),
        [statPaths.savedSupportChatsPath]: FieldValue.increment(isNewSupportChat ? 1 : 0),
      }

      if (isNewConversation) {
        analyticsUpdates['chatAnalytics.totalSessions'] = FieldValue.increment(1)
        analyticsUpdates[`chatAnalytics.dailyConversationCounts.${getTodayUsageKey(now)}`] = FieldValue.increment(1)
        analyticsUpdates[`chatAnalytics.countryCounts.${countryCode}`] = FieldValue.increment(1)
        analyticsUpdates[statPaths.sessionCountPath] = FieldValue.increment(1)
        analyticsUpdates[statPaths.countryPath] = FieldValue.increment(1)
      }

      await businessRef.update(analyticsUpdates)

      return NextResponse.json(
        {
          sessionId,
          reply: handoffReply,
          supportRequested: humanAvailable,
          humanRequestQueued: true,
          humanAvailable,
          countryCode,
        },
        { headers }
      )
    }

    const supportKeywords =
      assistantConfig.supportTriggerKeywords?.length > 0
        ? assistantConfig.supportTriggerKeywords
        : fallbackSupportKeywords

    const heuristicsTriggered = isHumanSupportRequest(message, supportKeywords, history)
    let humanAvailable = heuristicsTriggered && humanSupportEnabled
      ? await hasAvailableSupportAgent(business.id)
      : false

    let aiReply = 'The AI assistant is currently disabled.'
    let aiWantsHumanSupport = false
    let modelUsed: string | undefined

    if (assistantConfig.enabled) {
      const prompt = chatPrompt(business.name, assistantConfig, flow, history)

      try {
        const result = await generateChatReply(prompt, message, assistantConfig.model, assistantConfig.forceSelectedModelOnly)

        aiReply = filterContactDisclosure(result.reply, { contactSharing: assistantConfig.contactSharing, message, complex: result.complexUncertainty, language: assistantConfig.startLanguage })
        aiWantsHumanSupport = result.needsHumanSupport
        modelUsed = result.modelUsed
      } catch (error) {
        console.warn('Workers AI chat failed', error instanceof WorkersAIError ? error.message : 'Network error')
        aiReply = /^(no|nb|nn|norwegian|norsk)/i.test(assistantConfig.startLanguage || '')
          ? 'Chatten er midlertidig utilgjengelig. Prøv igjen om litt.'
          : 'The AI assistant is temporarily unavailable. Please try again shortly.'
        aiWantsHumanSupport = false
      }
    }

    const needsHumanSupport = humanSupportEnabled && (heuristicsTriggered || aiWantsHumanSupport)
    if (needsHumanSupport && !humanAvailable) {
      humanAvailable = await hasAvailableSupportAgent(business.id)
    }
    const requiresName = needsHumanSupport && Boolean(validateWidgetContact(flow, { name: visitorName, email: visitorEmail, phone: visitorPhone }))
    const finalReply = requiresName
      ? buildNameRequestReply(humanAvailable, flow.allowVisitorCreation)
      : needsHumanSupport
        ? humanAvailable
          ? buildHumanHandoffReply()
          : buildNoAgentReply(flow.allowVisitorCreation)
        : aiReply

    const now = new Date()
    const messageTimeline: IncomingMessage[] = [
      ...history,
      {
        id: crypto.randomUUID(),
        role: 'user',
        text: message,
        createdAt: now.toISOString(),
      },
      {
        id: crypto.randomUUID(),
        role: 'assistant',
        text: finalReply,
        createdAt: now.toISOString(),
      },
    ]

    const businessRef = adminDb.collection('businesses').doc(business.id)
    const supportChatRef = businessRef.collection('supportChats').doc(sessionId)
    const supportChatSnap = await supportChatRef.get()
    const existingSupportChat = supportChatSnap.exists ? supportChatSnap.data() || {} : null

    // Reopening support from the AI tab must never replace the team's transcript.
    if (body.channel === 'ai' && needsHumanSupport && existingSupportChat &&
        ['open', 'needs-human'].includes(existingSupportChat.status)) {
      return NextResponse.json({
        sessionId,
        reply: 'Supportsamtalen er allerede startet. Du kan fortsette med teamet i supportfanen.',
        supportRequested: true,
        status: existingSupportChat.status,
        countryCode,
      }, { headers })
    }

    if (body.channel !== 'ai' && existingSupportChat && existingSupportChat.status === 'open') {
      const statPaths = buildDailyStatUpdatePaths(new Date(), countryCode)
      const nextSupportMessage = {
        id: crypto.randomUUID(),
        role: 'user',
        text: message,
        createdAt: new Date().toISOString(),
      }
      const nextSupportMessages = Array.isArray(existingSupportChat.messages)
        ? [...existingSupportChat.messages, nextSupportMessage]
        : [nextSupportMessage]

      await saveChatWithNotifications(supportChatRef,
        {
          sessionId,
          widgetKey,
          businessId: business.id,
          status: existingSupportChat.status || 'needs-human',
          source: 'widget',
          preview: message,
          visitorName: visitorName || existingSupportChat.visitorName || null,
          visitorEmail: visitorEmail || existingSupportChat.visitorEmail || null,
          visitorPhone: visitorPhone || existingSupportChat.visitorPhone || null,
          countryCode: countryCode || existingSupportChat.countryCode || null,
          pageTitle: pageTitle || existingSupportChat.pageTitle || null,
          pageUrl: pageUrl || existingSupportChat.pageUrl || null,
          messageCount: nextSupportMessages.length,
          messages: nextSupportMessages,
          supportRequestedAt:
            existingSupportChat.supportRequestedAt || FieldValue.serverTimestamp(),
          visitorTypingAt: FieldValue.delete(),
          visitorTypingBy: FieldValue.delete(),
          createdAt: existingSupportChat.createdAt || FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        [nextSupportMessage],
        true,
      )

      await businessRef.update({
        updatedAt: FieldValue.serverTimestamp(),
        'chatAnalytics.totalMessages': FieldValue.increment(1),
        'chatAnalytics.lastChatAt': FieldValue.serverTimestamp(),
        'chatAnalytics.timeline': FieldValue.arrayUnion(
          createAnalyticsEvent('visitor-message', sessionId, countryCode, widgetKey)
        ),
        [statPaths.messageCountPath]: FieldValue.increment(1),
        [statPaths.hourPath]: FieldValue.increment(1),
      })

      return NextResponse.json(
        {
          sessionId,
          reply: buildHumanHandoffReply(),
          supportRequested: false,
          visitorNameRequired: false,
          countryCode,
        },
        { headers }
      )
    }

    const isNewSupportChat = needsHumanSupport && !requiresName && !supportChatSnap.exists
    const statPaths = buildDailyStatUpdatePaths(now, countryCode)

    const analyticsTimelineEvents = [
      createAnalyticsEvent('visitor-message', sessionId, countryCode, widgetKey),
    ]

    if (isNewConversation) {
      analyticsTimelineEvents.unshift(
        createAnalyticsEvent('session-start', sessionId, countryCode, widgetKey)
      )
    }

    if (needsHumanSupport && !requiresName) {
      analyticsTimelineEvents.push(
        createAnalyticsEvent('support-request', sessionId, countryCode, widgetKey)
      )
    }

    const analyticsUpdates: Record<string, unknown> = {
      updatedAt: FieldValue.serverTimestamp(),
      'chatAnalytics.totalMessages': FieldValue.increment(1),
      'chatAnalytics.lastChatAt': FieldValue.serverTimestamp(),
      'chatAnalytics.timeline': FieldValue.arrayUnion(...analyticsTimelineEvents),
      [statPaths.messageCountPath]: FieldValue.increment(1),
      [statPaths.hourPath]: FieldValue.increment(1),
    }

    if (isNewConversation) {
      analyticsUpdates['chatAnalytics.totalSessions'] = FieldValue.increment(1)
      analyticsUpdates['chatAnalytics.aiOnlySessions'] = FieldValue.increment(1)
      analyticsUpdates[`chatAnalytics.dailyConversationCounts.${todayKey}`] = FieldValue.increment(1)
      analyticsUpdates[`chatAnalytics.countryCounts.${countryCode}`] = FieldValue.increment(1)
      analyticsUpdates[statPaths.sessionCountPath] = FieldValue.increment(1)
      analyticsUpdates[statPaths.countryPath] = FieldValue.increment(1)
    }

    if (modelUsed) {
      analyticsUpdates[`chatAnalytics.modelUsage.${modelUsageKey(modelUsed)}`] =
        FieldValue.increment(1)
    }

    if (needsHumanSupport && !requiresName) {
      analyticsUpdates['chatAnalytics.supportRequests'] = FieldValue.increment(
        isNewSupportChat ? 1 : 0
      )
      analyticsUpdates['chatAnalytics.savedSupportChats'] = FieldValue.increment(
        isNewSupportChat ? 1 : 0
      )
      analyticsUpdates[statPaths.supportRequestsPath] = FieldValue.increment(
        isNewSupportChat ? 1 : 0
      )
      analyticsUpdates[statPaths.savedSupportChatsPath] = FieldValue.increment(
        isNewSupportChat ? 1 : 0
      )
      if (isNewConversation) {
        analyticsUpdates['chatAnalytics.aiOnlySessions'] = FieldValue.increment(-1)
      }

      await saveChatWithNotifications(supportChatRef,
        {
          sessionId,
          widgetKey,
          businessId: business.id,
          status: 'needs-human',
          source: 'widget',
          preview: message,
          visitorName: visitorName || null,
          visitorEmail: visitorEmail || null,
          visitorPhone: visitorPhone || null,
          countryCode,
          pageTitle: pageTitle || null,
          pageUrl: pageUrl || null,
          messageCount: messageTimeline.length,
          messages: messageTimeline,
          supportRequestedAt: supportChatSnap.exists
            ? supportChatSnap.data()?.supportRequestedAt || FieldValue.serverTimestamp()
            : FieldValue.serverTimestamp(),
          visitorTypingAt: FieldValue.delete(),
          visitorTypingBy: FieldValue.delete(),
          createdAt: supportChatSnap.exists
            ? supportChatSnap.data()?.createdAt || FieldValue.serverTimestamp()
            : FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        [messageTimeline[history.length]]
      )
    } else if (existingSupportChat && body.channel !== 'ai') {
      await saveChatWithNotifications(supportChatRef,
        {
          sessionId,
          widgetKey,
          businessId: business.id,
          status:
            existingSupportChat.status === 'ai-active'
              ? 'ai-active'
              : existingSupportChat.status || 'ai-active',
          source: 'widget',
          preview: message,
          visitorName: visitorName || existingSupportChat.visitorName || null,
          visitorEmail: visitorEmail || existingSupportChat.visitorEmail || null,
          visitorPhone: visitorPhone || existingSupportChat.visitorPhone || null,
          countryCode: countryCode || existingSupportChat.countryCode || null,
          pageTitle: pageTitle || existingSupportChat.pageTitle || null,
          pageUrl: pageUrl || existingSupportChat.pageUrl || null,
          messageCount: messageTimeline.length,
          messages: messageTimeline,
          supportRequestedAt:
            existingSupportChat.supportRequestedAt || FieldValue.serverTimestamp(),
          visitorTypingAt: FieldValue.delete(),
          visitorTypingBy: FieldValue.delete(),
          createdAt: existingSupportChat.createdAt || FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        [messageTimeline[history.length]]
      )
    } else {
      await persistAiOnlyChatLog({
        businessId: business.id,
        sessionId,
        widgetKey,
        countryCode,
        pageTitle,
        pageUrl,
        visitorName,
        messageTimeline,
      })
    }

    await businessRef.update(analyticsUpdates)

    return NextResponse.json({
      sessionId,
      reply: finalReply,
      supportRequested: needsHumanSupport && !requiresName && humanAvailable && !existingSupportChat,
      humanRequestQueued: needsHumanSupport && !requiresName,
      humanAvailable: needsHumanSupport && humanAvailable,
      visitorNameRequired: requiresName,
      countryCode,
    }, { headers })
  } catch (error) {
    console.error('Widget chat error:', error)
    return NextResponse.json(
      { error: 'Failed to process chat' },
      { status: 500, headers: corsHeaders(req.headers.get('origin')) }
    )
  }
}
