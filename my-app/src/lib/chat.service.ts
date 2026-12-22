import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  onSnapshot,
  type QuerySnapshot,
  type DocumentData,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { supportCopy } from '@/lib/widget-support-copy.mjs'
import {
  buildDailyStatsFromEvents,
  getAnalyticsDayKey,
  normalizeChatAnalytics,
  normalizeDailyStatsMap,
  toDate,
} from '@/lib/chat-analytics'
import type {
  AiChatLog,
  AiChatMessage,
  Business,
  BusinessFeedback,
  ChatAnalytics,
  ChatAnalyticsEvent,
  SupportChatAttachment,
  SupportChatMessage,
  SupportChatSession,
  SupportTaskComment,
  SupportTask,
  SupportTaskCategory,
  SupportTaskPriority,
  SupportTaskStatus,
} from '@/types/database'

const DEFAULT_SUPPORT_TASK_CATEGORIES: SupportTaskCategory[] = [
  'general',
  'security',
  'system',
  'billing',
  'account',
].map((name) => ({
  id: name,
  name: name.charAt(0).toUpperCase() + name.slice(1),
  default: true,
  createdAt: new Date(),
  updatedAt: new Date(),
}))

function mapSupportMessage(message: any): SupportChatMessage {
  return {
    id: message.id || crypto.randomUUID(),
    role:
      message.role === 'assistant' ||
      message.role === 'support' ||
      message.role === 'system'
        ? message.role
        : 'user',
    text: message.text || '',
    attachments: Array.isArray(message.attachments)
      ? message.attachments
          .map((attachment: any) => ({
            id: String(attachment?.id || crypto.randomUUID()),
            kind: attachment?.kind === 'image' ? 'image' : 'file',
            name: String(attachment?.name || 'Attachment'),
            url: String(attachment?.url || ''),
            storagePath: String(attachment?.storagePath || ''),
            contentType: attachment?.contentType ? String(attachment.contentType) : undefined,
            size: Number.isFinite(Number(attachment?.size)) ? Number(attachment.size) : undefined,
          }))
          .filter((attachment: SupportChatAttachment) => Boolean(attachment.url))
      : [],
    createdAt: toDate(message.createdAt),
  }
}

function mapAiChatMessage(message: any): AiChatMessage {
  return {
    id: message.id || crypto.randomUUID(),
    role: message.role === 'assistant' ? 'assistant' : 'user',
    text: String(message.text || ''),
    createdAt: toDate(message.createdAt),
  }
}

function mapAiChatLog(entry: any, businessId: string): AiChatLog {
  return {
    id: String(entry.id || entry.sessionId || crypto.randomUUID()),
    businessId,
    sessionId: String(entry.sessionId || entry.id || ''),
    widgetKey: entry.widgetKey || undefined,
    countryCode: entry.countryCode || undefined,
    pageTitle: entry.pageTitle || undefined,
    pageUrl: entry.pageUrl || undefined,
    visitorName: entry.visitorName || undefined,
    preview: String(entry.preview || ''),
    messageCount: Number(entry.messageCount || 0),
    messages: Array.isArray(entry.messages) ? entry.messages.map(mapAiChatMessage) : [],
    createdAt: toDate(entry.createdAt),
    updatedAt: toDate(entry.updatedAt),
  }
}

function mapAnalyticsEvent(event: any): ChatAnalyticsEvent {
  return {
    id: String(event.id || crypto.randomUUID()),
    kind: event.kind || 'visitor-message',
    sessionId: String(event.sessionId || ''),
    widgetKey: event.widgetKey || undefined,
    countryCode: event.countryCode || undefined,
    createdAt: toDate(event.createdAt),
  }
}

function buildScopedChatAnalytics(events: ChatAnalyticsEvent[]): ChatAnalytics {
  const sessionStarts = new Set<string>()
  const supportRequestedSessions = new Set<string>()
  const supportChatSessions = new Set<string>()
  const sessionCountries = new Map<string, string>()
  const dailyConversationCounts: Record<string, number> = {}
  let totalMessages = 0
  let lastChatAt: Date | undefined

  events.forEach((event) => {
    const createdAt = toDate(event.createdAt)
    const dayKey = getAnalyticsDayKey(createdAt)

    if (!lastChatAt || createdAt > lastChatAt) {
      lastChatAt = createdAt
    }

    if (event.countryCode && !sessionCountries.has(event.sessionId)) {
      sessionCountries.set(event.sessionId, event.countryCode)
    }

    switch (event.kind) {
      case 'session-start':
        sessionStarts.add(event.sessionId)
        dailyConversationCounts[dayKey] = (dailyConversationCounts[dayKey] || 0) + 1
        break
      case 'visitor-message':
      case 'assistant-reply':
      case 'support-message':
        totalMessages += 1
        break
      case 'support-request':
        totalMessages += 1
        supportRequestedSessions.add(event.sessionId)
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
    aiOnlySessions: Math.max(sessionStarts.size - supportRequestedSessions.size, 0),
    supportRequests: supportRequestedSessions.size,
    savedSupportChats: supportChatSessions.size,
    dailyConversationCounts,
    dailyStats: buildDailyStatsFromEvents(events),
    countryCounts,
    modelUsage: {},
    timeline: events,
    lastChatAt,
  }
}

function mapFeedbackEntry(entry: any): BusinessFeedback {
  const rawRating = Number(entry.rating || 0)
  return {
    id: String(entry.id || crypto.randomUUID()),
    businessId: String(entry.businessId || ''),
    sessionId: entry.sessionId || undefined,
    widgetKey: entry.widgetKey || undefined,
    visitorName: entry.visitorName || undefined,
    rating: Number.isFinite(rawRating) ? Math.max(1, Math.min(5, rawRating)) : 0,
    text: String(entry.text || ''),
    pageTitle: entry.pageTitle || undefined,
    pageUrl: entry.pageUrl || undefined,
    countryCode: entry.countryCode || undefined,
    source: entry.source === 'widget' ? 'widget' : 'widget',
    seenAt: entry.seenAt ? toDate(entry.seenAt) : undefined,
    seenBy: entry.seenBy || undefined,
    createdAt: toDate(entry.createdAt),
  }
}

function createSupportMessage(
  role: SupportChatMessage['role'],
  text: string,
  attachments: SupportChatAttachment[] = []
): Omit<SupportChatMessage, 'createdAt'> & { createdAt: Date } {
  return {
    id: crypto.randomUUID(),
    role,
    text,
    attachments,
    createdAt: new Date(),
  }
}

function createAnalyticsEvent(
  kind: ChatAnalyticsEvent['kind'],
  sessionId: string,
  countryCode?: string,
  widgetKey?: string
): ChatAnalyticsEvent {
  return {
    id: crypto.randomUUID(),
    kind,
    sessionId,
    ...(widgetKey ? { widgetKey } : {}),
    ...(countryCode ? { countryCode } : {}),
    createdAt: new Date(),
  }
}

export async function getSupportChats(businessId: string): Promise<SupportChatSession[]> {
  const chatsRef = collection(db, `businesses/${businessId}/supportChats`)
  const chatsQuery = query(chatsRef, orderBy('updatedAt', 'desc'))
  const snap = await getDocs(chatsQuery)

  return mapSupportChats(snap, businessId)
}

export function subscribeSupportChats(businessId: string, onChange: (chats: SupportChatSession[]) => void, onError: (error: Error) => void) {
  return onSnapshot(query(collection(db, `businesses/${businessId}/supportChats`), orderBy('updatedAt', 'desc')), snapshot => onChange(mapSupportChats(snapshot, businessId)), onError)
}

function mapSupportChats(snap: QuerySnapshot<DocumentData>, businessId: string): SupportChatSession[] {
  return snap.docs.map((chatDoc) => {
    const data = chatDoc.data()

    return {
      id: chatDoc.id,
      businessId,
      widgetKey: data.widgetKey || '',
      sessionId: data.sessionId || chatDoc.id,
      status: data.status || 'needs-human',
      source: 'widget',
      preview: data.preview || '',
      pageTitle: data.pageTitle,
      pageUrl: data.pageUrl,
      visitorName: data.visitorName,
      visitorEmail: data.visitorEmail,
      visitorPhone: data.visitorPhone,
      countryCode: data.countryCode,
      createdAt: toDate(data.createdAt),
      updatedAt: toDate(data.updatedAt),
      supportRequestedAt: data.supportRequestedAt ? toDate(data.supportRequestedAt) : undefined,
      supportTypingAt: data.supportTypingAt ? toDate(data.supportTypingAt) : undefined,
      supportTypingBy: data.supportTypingBy || undefined,
      visitorTypingAt: data.visitorTypingAt ? toDate(data.visitorTypingAt) : undefined,
      visitorTypingBy: data.visitorTypingBy || undefined,
      messageCount: Number(data.messageCount || 0),
      messages: Array.isArray(data.messages) ? data.messages.map(mapSupportMessage) : [],
    } as SupportChatSession
  })
}

export async function getBusinessChatAnalytics(
  businessId: string,
  options?: { widgetKey?: string }
): Promise<ChatAnalytics | null> {
  const businessRef = doc(db, 'businesses', businessId)
  const snap = await getDoc(businessRef)

  if (!snap.exists()) {
    return null
  }

  const data = snap.data() as Business
  const analytics = data.chatAnalytics

  if (!analytics) {
    return null
  }

  const normalizedAnalytics = normalizeChatAnalytics({
    ...analytics,
    timeline: Array.isArray(analytics.timeline) ? analytics.timeline.map(mapAnalyticsEvent) : [],
    lastChatAt: analytics.lastChatAt ? toDate(analytics.lastChatAt) : undefined,
    dailyStats: normalizeDailyStatsMap(analytics.dailyStats || {}),
  })

  if (!options?.widgetKey) {
    return normalizedAnalytics
  }

  const scopedTimeline = (normalizedAnalytics.timeline || []).filter(
    (event) => event.widgetKey === options.widgetKey
  )

  return buildScopedChatAnalytics(scopedTimeline)
}

export async function getRecentAiChatLogs(
  businessId: string,
  options?: { limitCount?: number; widgetKey?: string }
): Promise<AiChatLog[]> {
  const logsRef = collection(db, `businesses/${businessId}/aiChatLogs`)
  const logsQuery = query(
    logsRef,
    orderBy('updatedAt', 'desc'),
    limit(Math.max(4, options?.limitCount || 60))
  )
  const snap = await getDocs(logsQuery)
  const logs = snap.docs.map((logDoc) =>
    mapAiChatLog({ id: logDoc.id, ...logDoc.data() }, businessId)
  )

  if (!options?.widgetKey) {
    return logs
  }

  return logs.filter((log) => log.widgetKey === options.widgetKey)
}

export async function acceptSupportChat(businessId: string, chatId: string) {
  const chatRef = doc(db, `businesses/${businessId}/supportChats/${chatId}`)
  const businessRef = doc(db, 'businesses', businessId)
  await runTransaction(db, async tx => {
    const chat = await tx.get(chatRef)
    if (!chat.exists()) throw new Error('Support chat not found')
    if (chat.data().status === 'open') return
    const event = createAnalyticsEvent('support-open', chatId, undefined, chat.data().widgetKey || undefined)
    tx.update(chatRef, {
      status: 'open',
      updatedAt: serverTimestamp(),
      messageCount: increment(1),
      messages: arrayUnion(createSupportMessage('system', supportCopy.accepted)),
    })
    tx.update(businessRef, {
      'chatAnalytics.timeline': arrayUnion(event),
      updatedAt: serverTimestamp(),
    })
  })
}

export async function returnSupportChatToAi(businessId: string, chatId: string) {
  const chatRef = doc(db, `businesses/${businessId}/supportChats/${chatId}`)
  const businessRef = doc(db, 'businesses', businessId)
  const chatSnap = await getDoc(chatRef)
  const chatData = chatSnap.exists() ? chatSnap.data() || {} : {}
  const systemMessage = createSupportMessage(
    'system',
    supportCopy.returned
  )
  const analyticsEvent = createAnalyticsEvent(
    'support-returned',
    chatId,
    undefined,
    chatData.widgetKey || undefined
  )

  await updateDoc(chatRef, {
    status: 'ai-active',
    updatedAt: serverTimestamp(),
    messageCount: increment(1),
    messages: arrayUnion(systemMessage),
  })

  await updateDoc(businessRef, {
    'chatAnalytics.timeline': arrayUnion(analyticsEvent),
    updatedAt: serverTimestamp(),
  })
}

export async function sendSupportReply(
  businessId: string,
  chatId: string,
  text: string,
  countryCode?: string,
  attachments: SupportChatAttachment[] = []
) {
  const trimmed = text.trim()
  if (!trimmed && attachments.length === 0) return

  const chatRef = doc(db, `businesses/${businessId}/supportChats/${chatId}`)
  const businessRef = doc(db, 'businesses', businessId)
  const chatSnap = await getDoc(chatRef)
  const chatData = chatSnap.exists() ? chatSnap.data() || {} : {}
  const supportMessage = createSupportMessage('support', trimmed, attachments)
  const analyticsEvent = createAnalyticsEvent(
    'support-message',
    chatId,
    countryCode,
    chatData.widgetKey || undefined
  )

  await updateDoc(chatRef, {
    status: 'open',
    updatedAt: serverTimestamp(),
    messages: arrayUnion(supportMessage),
    messageCount: increment(1),
  })

  await updateDoc(businessRef, {
    'chatAnalytics.timeline': arrayUnion(analyticsEvent),
    'chatAnalytics.totalMessages': increment(1),
    updatedAt: serverTimestamp(),
  })
}

export async function closeSupportChat(businessId: string, chatId: string) {
  const chatRef = doc(db, `businesses/${businessId}/supportChats/${chatId}`)
  await deleteDoc(chatRef)
}

function mapTaskCategory(category: any): SupportTaskCategory {
  return {
    id: String(category.id || crypto.randomUUID()),
    name: String(category.name || 'General'),
    default: Boolean(category.default),
    createdAt: toDate(category.createdAt),
    updatedAt: toDate(category.updatedAt),
  }
}

function mapTask(task: any): SupportTask {
  return {
    id: task.id || crypto.randomUUID(),
    businessId: String(task.businessId || ''),
    widgetKey: task.widgetKey || undefined,
    chatId: task.chatId || task.sourceChatId || undefined,
    sessionId: task.sessionId || task.sourceChatId || undefined,
    visitorName: task.visitorName || undefined,
    visitorEmail: task.visitorEmail || undefined,
    visitorPhone: task.visitorPhone || undefined,
    title: String(task.title || ''),
    description: String(task.description || ''),
    categoryId: String(task.categoryId || 'general'),
    categoryName: String(task.categoryName || 'General'),
    priority: (task.priority || 'medium') as SupportTaskPriority,
    status: (task.status || 'open') as SupportTaskStatus,
    createdAt: toDate(task.createdAt),
    updatedAt: toDate(task.updatedAt),
    createdBy: task.createdBy || undefined,
    chatMessages: Array.isArray(task.chatMessages) ? task.chatMessages.map(mapSupportMessage) : [],
    chatPreview: task.chatPreview || undefined,
    chatPageTitle: task.chatPageTitle || undefined,
    chatPageUrl: task.chatPageUrl || undefined,
    chatCountryCode: task.chatCountryCode || undefined,
    publicReplies: Array.isArray(task.publicReplies) ? task.publicReplies.map((reply: any) => ({
      id: String(reply.id),
      role: reply.role === 'visitor' ? 'visitor' : 'support',
      text: String(reply.text),
      createdAt: toDate(reply.createdAt),
    })) : [],
    comments: Array.isArray(task.comments)
      ? task.comments.map((comment: any) => ({
          id: String(comment.id || crypto.randomUUID()),
          text: String(comment.text || ''),
          createdAt: toDate(comment.createdAt),
          createdBy: String(comment.createdBy || ''),
          createdByName: comment.createdByName || undefined,
        }))
      : [],
  }
}

export async function getSupportTaskCategories(
  businessId: string
): Promise<SupportTaskCategory[]> {
  const businessRef = doc(db, 'businesses', businessId)
  const snap = await getDoc(businessRef)

  if (!snap.exists()) {
    return DEFAULT_SUPPORT_TASK_CATEGORIES
  }

  const data = snap.data() as Business
  const categories = Array.isArray(data.supportTaskCategories) ? data.supportTaskCategories : []

  if (categories.length === 0) {
    return DEFAULT_SUPPORT_TASK_CATEGORIES
  }

  return categories.map(mapTaskCategory)
}

export async function saveSupportTaskCategories(
  businessId: string,
  categories: Array<Pick<SupportTaskCategory, 'id' | 'name' | 'default'>>
) {
  const businessRef = doc(db, 'businesses', businessId)
  const payload = categories.map((category) => ({
    id: category.id || crypto.randomUUID(),
    name: category.name.trim() || 'General',
    default: Boolean(category.default),
    createdAt: new Date(),
    updatedAt: new Date(),
  }))

  await updateDoc(businessRef, {
    supportTaskCategories: payload,
    updatedAt: serverTimestamp(),
  })
}

export async function getSupportTasks(businessId: string): Promise<SupportTask[]> {
  const tasksRef = collection(db, `businesses/${businessId}/supportTasks`)
  const tasksQuery = query(tasksRef, orderBy('updatedAt', 'desc'))
  const snap = await getDocs(tasksQuery)

  return snap.docs.map((taskDoc) => mapTask({ id: taskDoc.id, ...taskDoc.data() }))
}

export async function createSupportTask(
  businessId: string,
  params: {
    widgetKey?: string
    chatId?: string
    sessionId?: string
    visitorName?: string
    chatMessages?: SupportChatMessage[]
    chatPreview?: string
    chatPageTitle?: string
    chatPageUrl?: string
    chatCountryCode?: string
    title: string
    description: string
    categoryId: string
    categoryName: string
    priority: SupportTaskPriority
    status: SupportTaskStatus
    createdBy?: string
  }
) {
  const taskRef = doc(collection(db, `businesses/${businessId}/supportTasks`))

  await setDoc(taskRef, {
    businessId,
    widgetKey: params.widgetKey || null,
    chatId: params.chatId || params.sessionId || null,
    sessionId: params.sessionId || params.chatId || null,
    visitorName: params.visitorName || null,
    chatMessages: Array.isArray(params.chatMessages) ? params.chatMessages : [],
    chatPreview: params.chatPreview || null,
    chatPageTitle: params.chatPageTitle || null,
    chatPageUrl: params.chatPageUrl || null,
    chatCountryCode: params.chatCountryCode || null,
    title: params.title.trim(),
    description: params.description.trim(),
    categoryId: params.categoryId,
    categoryName: params.categoryName,
    priority: params.priority,
    status: params.status,
    createdBy: params.createdBy || null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })

  return taskRef.id
}

export async function updateSupportTask(
  businessId: string,
  taskId: string,
  updates: Partial<{
    title: string
    description: string
    categoryId: string
    categoryName: string
    priority: SupportTaskPriority
    status: SupportTaskStatus
  }>
) {
  const taskRef = doc(db, `businesses/${businessId}/supportTasks/${taskId}`)
  await updateDoc(taskRef, {
    ...updates,
    updatedAt: serverTimestamp(),
  })
}

export async function deleteSupportTask(businessId: string, taskId: string) {
  const taskRef = doc(db, `businesses/${businessId}/supportTasks/${taskId}`)
  await deleteDoc(taskRef)
}

export async function replyToVisitorTask(businessId: string, taskId: string, message: string) {
  const text = message.trim()
  if (!text || text.length > 5000) throw new Error('Invalid reply')
  const taskRef = doc(db, `businesses/${businessId}/supportTasks/${taskId}`)
  await updateDoc(taskRef, {
    publicReplies: arrayUnion({ id: crypto.randomUUID(), role: 'support', text, createdAt: new Date() }),
    updatedAt: serverTimestamp(),
  })
}

export async function addSupportTaskComment(
  businessId: string,
  taskId: string,
  comment: {
    text: string
    createdBy: string
    createdByName?: string
  }
) {
  const taskRef = doc(db, `businesses/${businessId}/supportTasks/${taskId}`)
  const taskComment: SupportTaskComment = {
    id: crypto.randomUUID(),
    text: comment.text.trim(),
    createdAt: new Date(),
    createdBy: comment.createdBy,
    createdByName: comment.createdByName,
  }

  await updateDoc(taskRef, {
    comments: arrayUnion(taskComment),
    updatedAt: serverTimestamp(),
  })
}

export async function getBusinessFeedback(
  businessId: string
): Promise<BusinessFeedback[]> {
  const feedbackRef = collection(db, `businesses/${businessId}/feedback`)
  const feedbackQuery = query(feedbackRef, orderBy('createdAt', 'desc'))
  const snap = await getDocs(feedbackQuery)

  return snap.docs.map((feedbackDoc) =>
    mapFeedbackEntry({ id: feedbackDoc.id, ...feedbackDoc.data() })
  )
}

export function subscribeBusinessFeedback(businessId: string, onEntries: (entries: BusinessFeedback[]) => void, onError: (error: Error) => void) {
  return onSnapshot(query(collection(db, `businesses/${businessId}/feedback`), orderBy('createdAt', 'desc')),
    snapshot => onEntries(snapshot.docs.map(entry => mapFeedbackEntry({ id: entry.id, ...entry.data() }))), onError)
}
