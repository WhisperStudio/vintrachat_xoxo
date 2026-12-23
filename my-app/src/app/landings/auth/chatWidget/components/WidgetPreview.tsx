'use client'
import type { WidgetFontId } from '@/lib/widget-fonts'
import { getWidgetFont } from '@/lib/widget-fonts'
import VintraHost from '@/svgs/VintraHost'
import { getWidgetChannels, normalizeChannelPlacement, safeMascotUrl } from '@/lib/widget-channels.mjs'
import WidgetLanguagePicker from '@/components/chat/WidgetLanguagePicker'
import { requestsReview, requestsTicket, getWidgetPageStyle, getContextualWidgetSuggestions, resolveWidgetFlow, showWidgetSupportShortcut, validateWidgetContact } from '@/lib/widget-flow.mjs'

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { normalizeLocalization, collectWidgetCopy } from '@/lib/widget-localization'
import { useWidgetTranslation } from '@/components/chat/useWidgetTranslation'
import { isHumanSupportRequest } from '@/lib/assistant-answer-policy.mjs'
import { supportCopy, supportMessageText } from '@/lib/widget-support-copy.mjs'
import type { WidgetLocalization, WidgetLanguage, ChatAssistantConfig, WidgetTicket, WidgetTicketSubmission } from '@/types/database'
import { createPortal } from 'react-dom'
import { createWidgetMessageScroll, installWidgetMobileViewport, shouldAnimateWidgetLauncher, widgetMobileQuery } from '@/lib/widget-mobile.mjs'
import { OrbIcon } from '@/components/chat/OrbIcon'
import { siteConfig } from '@/lib/site-config'
import { paidPlan } from '@/lib/billing/catalog.mjs'
import { FiArrowLeft, FiRotateCcw, FiChevronRight, FiCpu, FiLifeBuoy, FiMessageCircle, FiMessageSquare, FiPhone, FiSend } from 'react-icons/fi'
import { getWidgetThemeClass, getWidgetThemeStyle, joinWidgetClasses } from '@/components/chat/widgetDesign'
import { getConversationCardAction, normalizeConversationCards } from '@/lib/conversation-cards'
import { getWidgetMotionClasses } from '@/lib/widget-motion'
import { getMessageSurfaceClasses, getSurfaceClasses } from '@/lib/surface-design'
import { createLauncherArtwork } from '@/lib/launcher-design'
import { renderWidgetIcon } from '@/lib/widget-icons'
import { chatWidgetPricingI18n, useVintraLanguage } from '@/lib/i18n'
import FeedbackFormOverlay from '@/components/chat/FeedbackFormOverlay'
import WebGLLiquidGlassSendButton from './glass/WebGLLiquidGlassSendButton'
import './WidgetPreview.css'
import './WidgetExperience.css'
import type { AssistantConversationCard, AssistantWidgetIcons, ChatWidgetInterfaceIcons, BubbleIconChoice, OrbStyleConfig, ChatWidgetConfig } from '@/types/database'


interface WidgetPreviewProps {
  containedPreview?: boolean
  previewTranslationEnabled?: boolean
  localization?: WidgetLocalization
  startCard?: ChatAssistantConfig['startCard']
  translationWidgetKey?: string
  translationEmbedToken?: string
  translationFingerprint?: string
  onStartCardVisibleChange?: (visible: boolean) => void
  total?: number
  billingCycle?: 'monthly' | 'yearly'
  plan?: 'free' | 'pro' | 'business'
  showVintraBranding?: boolean
  bubbleStyle: {
    launcherPreset?: 'icon' | 'mascot';
    mascotUrl?: string;
    launcherLabel?: string;
    showStatus: boolean
    iconChoice: BubbleIconChoice
    borderType: 'none' | 'solid' | 'rounded' | 'shadow' | 'dashed' | 'double' | 'wavy'
    shape?: 'circle' | 'rounded-square' | 'square' | 'triangle' | 'diamond'
    shadowType: 'none' | 'light' | 'medium' | 'heavy'
    animationType: 'none' | 'bounce' | 'fade' | 'slide'
    sizeType: 'small' | 'medium' | 'large'
    orbStyle?: OrbStyleConfig
  }
  headerStyle: {
    borderLine?: 'none' | 'solid' | 'dashed' | 'double' | 'wavy'
    showStatus: boolean
    showCloseButton: boolean
    borderType: 'none' | 'solid' | 'rounded' | 'shadow'
    cornerStyle?: 'rounded' | 'square'
    showBorder?: boolean
    shadowType: 'none' | 'light' | 'medium' | 'heavy'
    showAvatar: boolean
    showTitle: boolean
  }
  bodyStyle: {
    fontFamily?: WidgetFontId
    messageCornerStyle?: 'rounded' | 'square'
    messageBorderLine?: 'none' | 'solid' | 'dashed' | 'double' | 'wavy'
    borderLine?: 'none' | 'solid' | 'dashed' | 'double' | 'wavy'
    cornerStyle?: 'rounded' | 'square'
    borderType: 'none' | 'solid' | 'rounded' | 'shadow'
    shadowType: 'none' | 'light' | 'medium' | 'heavy'
    messageStyle: 'bubble' | 'flat' | 'card'
    showTimestamps: boolean
    showReadReceipts: boolean
    showConversationCards: boolean
    conversationCardsLayout: 'grid' | 'list' | 'stack'
    conversationCardsStyle: 'modern' | 'minimal' | 'bubble' | 'image' | 'chips'
  }
  footerStyle: {
    borderLine?: 'none' | 'solid' | 'dashed' | 'double' | 'wavy'
    showSendButton: boolean
    borderType: 'none' | 'solid' | 'rounded' | 'shadow'
    cornerStyle?: 'rounded' | 'square'
    showBorder?: boolean
    shadowType: 'none' | 'light' | 'medium' | 'heavy'
    inputStyle: 'flat' | 'rounded' | 'outlined'
    showPlaceholder: boolean
  }
  settings?: ChatWidgetConfig['settings']
  position: 'bottom-right' | 'bottom-left'
  colorTheme:
    | 'modern'
    | 'chilling'
    | 'corporate'
    | 'luxury'
    | 'pink-blast'
    | 'red-velvet'
    | 'deep-blue'
    | 'banana-bonanza'
  appearance?: {
    openAnimation?: 'none' | 'fade' | 'slide' | 'pop' | 'bounce'
    sentAnimation?: 'none' | 'fade' | 'slide' | 'pop' | 'bounce'
    receivedAnimation?: 'none' | 'fade' | 'slide' | 'pop' | 'bounce'
    glassLookEnabled?: boolean
  }
  customBranding: {
    title?: string
    description?: string
    logo?: string
    logoStyle?: {
      zoom: number
      focusX: number
      focusY: number
    }
  }
  assistantIcons?: AssistantWidgetIcons & ChatWidgetInterfaceIcons
  initialOpen?: boolean
  variant?: 'default' | 'embedded'
  previewMode?: 'desktop' | 'mobile'
  designPage?: 'contact' | 'reviews' | 'tickets'
  ticketOpenRequest?: number
  supportUnread?: boolean
  humanSupportStatus?: 'none' | 'needs-human' | 'open' | 'ai-active' | 'closed'
  ticketsEnabled?: boolean
  visitorContact?: { name: string; email: string; phone: string }
  onVisitorContactChange?: (contact: { name: string; email: string; phone: string }) => void
  aiEnabled?: boolean
  activeChannel?: 'chats' | 'support' | 'tasks'
  onChannelChange?: (channel: 'chats' | 'support' | 'tasks') => void
  onResetChat?: () => void
  onRequestSupport?: (request: string) => void
  supportEnabled?: boolean
  onOpenReview?: () => void
  onCreateTicket?: (ticket: WidgetTicketSubmission) => Promise<void>
  tickets?: WidgetTicket[]
  previewScenario?: 'welcome' | 'conversation' | 'start-card' | 'tickets' | 'contact' | 'reviews'
  enablePreviewChat?: boolean
  showConditionalFeaturePreview?: boolean
  previewReply?: string
  faqSuggestionsEnabled?: boolean
  faqSuggestions?: string[]
  conversationCardsEnabled?: boolean
  conversationCards?: AssistantConversationCard[]
  conversationCardsLimit?: number
  messagesOverride?: Message[]
  inputValueOverride?: string
  onInputValueChange?: (value: string) => void
  onSendMessage?: (message?: string) => void
  openOverride?: boolean
  onToggleOpen?: (open: boolean) => void
  errorMessage?: string | null
  statusText?: string
  disableInput?: boolean
  disableSend?: boolean
  bubbleActivityState?: 'idle' | 'replying'
  bubbleAttentionPending?: boolean
  supportTypingIndicator?: boolean
  humanHandoffOverlay?: {
    open: boolean
    message: string
    onMessageChange: (value: string) => void
    name: string
    email: string
    phone: string
    submitting?: boolean
    onNameChange: (value: string) => void
    onEmailChange: (value: string) => void
    onPhoneChange: (value: string) => void
    onSubmit: () => void
    onClose: () => void
  }
  feedbackOverlay?: {
    open: boolean
    title?: string
    description?: string
    rating: number
    text: string
    submitting?: boolean
    onRatingChange: (rating: number) => void
    onTextChange: (text: string) => void
    onSubmit: () => void
    onClose: () => void
  }
  highlightedSection?: 'bubble' | 'header' | 'body' | 'footer' | null
  flashSection?: 'bubble' | 'header' | 'body' | 'footer' | null
}

interface Message {
  createdAt?: string
  id: string
  text: string
  isBot: boolean
  role?: 'assistant' | 'user' | 'support' | 'system'
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function countChars(text: string) {
  return Array.from(String(text || '')).length
}

function truncateToChars(text: string, maxChars: number) {
  return Array.from(String(text || '')).slice(0, maxChars).join('')
}

function normalizeLogoStyle(raw?: { zoom: number; focusX: number; focusY: number }) {
  return {
    zoom: clamp(Number(raw?.zoom || 100), 80, 180),
    focusX: clamp(Number(raw?.focusX || 50), 0, 100),
    focusY: clamp(Number(raw?.focusY || 50), 0, 100),
  }
}

function resolveCornerStyle(style: { borderType: 'none' | 'solid' | 'rounded' | 'shadow'; cornerStyle?: 'rounded' | 'square' }) {
  if (style.cornerStyle) return style.cornerStyle
  return style.borderType === 'rounded' ? 'rounded' : 'square'
}

function resolveShowBorder(style: { borderType: 'none' | 'solid' | 'rounded' | 'shadow'; showBorder?: boolean }) {
  if (typeof style.showBorder === 'boolean') return style.showBorder
  return style.borderType === 'solid' || style.borderType === 'rounded'
}

export default function WidgetPreview({
  containedPreview = false,
  previewTranslationEnabled = true,
  localization, startCard, translationWidgetKey, translationEmbedToken, translationFingerprint, onStartCardVisibleChange,
  total,
  billingCycle,
  plan,
  showVintraBranding = !paidPlan(plan),
  bubbleStyle,
  headerStyle,
  bodyStyle,
  footerStyle,
  settings,
  position,
  colorTheme,
  appearance,
  customBranding,
  assistantIcons,
  initialOpen = false,
  variant = 'default',
  previewMode = 'desktop',
  previewScenario = 'welcome',
  aiEnabled = true, activeChannel, onChannelChange, onResetChat, onRequestSupport,
  designPage, ticketOpenRequest = 0, supportUnread = false, humanSupportStatus = 'none', ticketsEnabled, visitorContact, onVisitorContactChange, supportEnabled = true, onOpenReview, onCreateTicket, tickets = [],
  enablePreviewChat = false,
  showConditionalFeaturePreview = false,
  previewReply = 'hi, this is only a test',
  faqSuggestionsEnabled = false,
  faqSuggestions = [],
  messagesOverride,
  inputValueOverride,
  onInputValueChange,
  onSendMessage,
  openOverride,
  onToggleOpen,
  errorMessage = null,
  statusText = 'Online',
  disableInput = false,
  disableSend = false,
  bubbleActivityState = 'idle',
  bubbleAttentionPending = false,
  supportTypingIndicator = false,
  humanHandoffOverlay,
  feedbackOverlay,
  conversationCardsEnabled = false,
  conversationCards = [],
  conversationCardsLimit = 4,
  highlightedSection = null,
  flashSection = null,
}: WidgetPreviewProps) {
  const { language } = useVintraLanguage()
  const languageConfig = normalizeLocalization(localization || { defaultLanguage: translationWidgetKey ? 'no' : language })
  const [chosenLanguage, setChosenLanguage] = useState<WidgetLanguage | null>(null)
  useEffect(() => {
    if (!translationWidgetKey) return
    try { setChosenLanguage(window.localStorage.getItem('vintra-widget-language:' + translationWidgetKey) as WidgetLanguage | null) } catch { /* Storage is optional. */ }
  }, [translationWidgetKey])
  const chooseLanguage = (code: WidgetLanguage) => {
    setChosenLanguage(code)
    if (translationWidgetKey) try { window.localStorage.setItem('vintra-widget-language:' + translationWidgetKey, code) } catch { /* Storage is optional. */ }
  }
  const uiLanguage = languageConfig.enabled && chosenLanguage && languageConfig.allowedLanguages.includes(chosenLanguage) ? chosenLanguage : languageConfig.defaultLanguage
  const { t, error: translationError, loading: translationLoading, retry: retryTranslation } = useWidgetTranslation(uiLanguage, collectWidgetCopy({ customBranding, settings, startCard, conversationCards, faqSuggestions, preview: { text: previewReply } }), translationWidgetKey, translationEmbedToken, Boolean((localization || translationWidgetKey) && previewTranslationEnabled), translationFingerprint, languageConfig.defaultLanguage)
  const no = uiLanguage === 'no'
  const [startCardDismissed, setStartCardDismissed] = useState(false)
  const widgetId = useId()
  const launcherRef = useRef<HTMLDivElement | null>(null)
  const replyTimerRef = useRef<number | null>(null)
  const pricingText = chatWidgetPricingI18n[language]
  const safeTotal = typeof total === 'number' ? total : 0
  const formattedTotal =
    language === 'no'
      ? `${new Intl.NumberFormat('nb-NO').format(safeTotal)} kr`
      : `$${safeTotal}`
  const billingPeriod = billingCycle === 'yearly' ? pricingText.year : pricingText.month
  const [internalIsChatOpen, setInternalIsChatOpen] = useState(initialOpen)
  const [internalIsReplying, setInternalIsReplying] = useState(false)
  const [internalIsOrbHovered, setInternalIsOrbHovered] = useState(false)
  const [orbInactiveActive, setOrbInactiveActive] = useState(false)
  const [orbActivityNonce, setOrbActivityNonce] = useState(0)
  const orbInactivityTimerRef = useRef<number | null>(null)
  const orbInactiveHoldTimerRef = useRef<number | null>(null)
  const chatBodyRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const [internalMessages, setInternalMessages] = useState<Message[]>(() => [
    { id: 'preview-welcome', text: 'Hi! How can we help you?', isBot: true, role: 'assistant' },
    ...(enablePreviewChat && (previewScenario === 'conversation' || previewScenario === 'tickets') ? [
      { id: 'preview-question', text: t("I’d like to learn more about your services.", "Jeg vil gjerne vite mer om tjenestene deres."), isBot: false, role: 'user' as const },
      { id: 'preview-answer', text: previewReply, isBot: true, role: 'assistant' as const },
    ] : []),
  ])
  useEffect(() => () => { if (replyTimerRef.current) window.clearTimeout(replyTimerRef.current) }, [])
  const [internalSupportMessages, setInternalSupportMessages] = useState<Message[]>([])
  const [internalInputValue, setInternalInputValue] = useState('')
  const [internalFeedbackOpen, setInternalFeedbackOpen] = useState(false)
  const [internalFeedbackRating, setInternalFeedbackRating] = useState(0)
  const [internalFeedbackText, setInternalFeedbackText] = useState('')
  const [internalFeedbackSubmitting, setInternalFeedbackSubmitting] = useState(false)
  const [internalErrorMessage, setInternalErrorMessage] = useState<string | null>(null)
  const [faqSuggestionNonce, setFaqSuggestionNonce] = useState(0)
  const [faqSuggestionsDismissed, setFaqSuggestionsDismissed] = useState(false)
  const [activeConversationCardId, setActiveConversationCardId] = useState<string | null>(null)
  const [internalPanel, setInternalPanel] = useState<'chats' | 'support' | 'tasks'>('chats')
  const activePortalPanel = activeChannel ?? internalPanel
  const previewDrafts = useRef({ chats: '', support: '', tasks: '' })
  const setActivePortalPanel = (channel: 'chats' | 'support' | 'tasks') => {
    if (channel === activePortalPanel) return
    if (!onChannelChange) {
      previewDrafts.current[activePortalPanel] = internalInputValue
      setInternalInputValue(previewDrafts.current[channel])
    }
    setInternalPanel(channel)
    onChannelChange?.(channel)
  }
  const messageScroll = useRef<ReturnType<typeof createWidgetMessageScroll> | null>(null)
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const previewFitRef = useRef<HTMLDivElement | null>(null)
  const [previewScale, setPreviewScale] = useState(0.7)
  const [mobileViewport, setMobileViewport] = useState(false)
  const [hasOpened, setHasOpened] = useState(initialOpen)
  const [unread, setUnread] = useState(false)
  const lastMessageRef = useRef('')
  const isChatOpen = openOverride ?? internalIsChatOpen
  const showStartCard = Boolean(startCard?.enabled && startCard.text.trim() && !startCardDismissed && !isChatOpen && !hasOpened)
  useEffect(() => { onStartCardVisibleChange?.(showStartCard) }, [showStartCard, onStartCardVisibleChange])
  useEffect(() => {
    const fit = previewFitRef.current
    if (!fit || variant === 'embedded') return
    const width = previewMode === 'mobile' ? 390 : 528
    const observer = new ResizeObserver(() => setPreviewScale(Math.min(1, fit.clientWidth / width)))
    observer.observe(fit)
    return () => observer.disconnect()
  }, [variant, previewMode, mobileViewport, isChatOpen])

  const effectiveAssistantIcons = {
    launcherIcon: assistantIcons?.launcherIcon ?? '',
    avatarIcon: assistantIcons?.avatarIcon ?? 'FiMessageCircle',
    heroIcon: assistantIcons?.heroIcon ?? 'FiMessageCircle',
    closeIcon: assistantIcons?.closeIcon ?? 'FiX',
    backIcon: assistantIcons?.backIcon ?? 'FiArrowLeft',
    sendIcon: assistantIcons?.sendIcon ?? 'FiSend',
    aiIcon: assistantIcons?.aiIcon ?? 'FiCpu',
    supportIcon: assistantIcons?.supportIcon ?? 'FiLifeBuoy',
    userIcon: assistantIcons?.userIcon ?? 'FiUser',
  }

  const messages = useMemo(() => messagesOverride ?? (activePortalPanel === 'support' ? internalSupportMessages : internalMessages).map((message) => {
    const sampleCopy: Record<string, string> = {
      'preview-welcome': t("Hi! How can we help you?", "Hei! Hva kan vi hjelpe deg med?"),
      'preview-question': t("I’d like to learn more about your services.", "Jeg vil gjerne vite mer om tjenestene deres."),
      'preview-answer': t("We’d be happy to help. Tell us a little about what you need, and we’ll find the right solution together.", "Det hjelper vi deg gjerne med. Fortell litt om hva du trenger, så finner vi riktig løsning sammen."),
    }
    return sampleCopy[message.id] ? { ...message, text: sampleCopy[message.id] } : message
  }), [messagesOverride, internalMessages, internalSupportMessages, activePortalPanel, no, t])
  const inputValue = inputValueOverride ?? internalInputValue
  const isReplying = bubbleActivityState === 'replying' || internalIsReplying
  const showTypingIndicator = isReplying
  const showSupportTypingIndicator = supportTypingIndicator
  const waitingForReply = isReplying || supportTypingIndicator || bubbleAttentionPending
  useEffect(() => {
    const media = window.matchMedia(widgetMobileQuery)
    const sync = () => setMobileViewport(media.matches && !containedPreview)
    sync()
    // Opening the builder on a phone should leave its controls reachable.
    if (media.matches && variant !== 'embedded' && !containedPreview) setInternalIsChatOpen(false)
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [variant, containedPreview])
  useEffect(() => {
    const root = viewportRef.current
    if (!root || containedPreview) return
    const controller = installWidgetMobileViewport(root)
    controller.setOpen(isChatOpen)
    return () => controller.destroy()
  }, [isChatOpen, mobileViewport, containedPreview])
  useEffect(() => {
    const last = messages[messages.length - 1]
    if (isChatOpen) { setHasOpened(true); setUnread(false) }
    else if (hasOpened && (last?.isBot || last?.role === 'support') && last.id !== lastMessageRef.current) setUnread(true)
    lastMessageRef.current = last?.id || ''
  }, [messages, isChatOpen, hasOpened])
  const rawFlow = resolveWidgetFlow(ticketsEnabled ? { ...settings, tasksEnabled: true } : settings, { humanSupportEnabled: supportEnabled, studio: { version: 1 } })
  const flow = { ...rawFlow, ticketsEnabled: ticketsEnabled ?? rawFlow.ticketsEnabled, ticketTitle: t(rawFlow.ticketTitle), ticketDescription: t(rawFlow.ticketDescription), reviewTitle: t(rawFlow.reviewTitle), reviewDescription: t(rawFlow.reviewDescription), contactTitle: t(rawFlow.contactTitle), contactDescription: t(rawFlow.contactDescription) }
  const [ticketDraft, setTicketDraft] = useState(() => ({
    visitorName: visitorContact?.name || '',
    visitorEmail: visitorContact?.email || '',
    visitorPhone: visitorContact?.phone || '',
  }))
  const [ticketNotice, setTicketNotice] = useState('')
  const [replyDrafts, setReplyDrafts] = useState<Record<string, { text: string; id: string }>>({})
  const sendTaskReply = async (taskId: string) => {
    const draft = replyDrafts[taskId]
    if (ticketSubmitting || !onCreateTicket || !draft?.text.trim()) return
    setTicketSubmitting(true)
    setTicketNotice('')
    try {
      await onCreateTicket({ taskId, requestId: draft.id, description: draft.text.trim() })
      setReplyDrafts(previous => ({ ...previous, [taskId]: { text: '', id: '' } }))
    } catch (error) {
      setTicketNotice(error instanceof Error && !(error instanceof TypeError) ? error.message : 'Failed to create task')
      chatBodyRef.current?.scrollTo({ top: 0 })
    } finally { setTicketSubmitting(false) }
  }
  const [ticketFormOpen, setTicketFormOpen] = useState(false)
  const [subject, setSubject] = useState('')
  const [requestDescription, setDescription] = useState('')
  const requestId = useRef('')
  const [previewMessage, setPreviewMessage] = useState('')
  const [previewPending, setPreviewPending] = useState(false)
  if (previewPending && !humanHandoffOverlay) humanSupportStatus = 'needs-human'
  const [previewContactOpen, setPreviewContactOpen] = useState(false)
  const [ticketSubmitting, setTicketSubmitting] = useState(false)
  const [previewContact, setPreviewContact] = useState({ name: '', email: '', phone: '' })
  const isTicketDesignPreview = enablePreviewChat && previewScenario === 'tickets'
  const channels = getWidgetChannels(aiEnabled, flow.supportEnabled, flow.ticketsEnabled) as ('chats' | 'support' | 'tasks')[]
  useEffect(() => {
    if (channels.length && !channels.includes(activePortalPanel)) setActivePortalPanel(channels[0])
  }, [aiEnabled, flow.supportEnabled, flow.ticketsEnabled, activePortalPanel])
  const placement = normalizeChannelPlacement(settings?.channelPlacement)
  const channelLabel = (channel: string) => channel === 'chats' ? t('AI chat', 'AI-chat') : channel === 'support' ? t('Human support', 'Menneskelig support') : t('Tickets', 'Tickets')
  const iconsOnly = settings?.channelDisplay === 'icons'
  const navigation = channels.length > 1 ? (
    <nav className={'widget-channel-nav widget-channel-nav--top-tabs' + (highlightedSection === 'header' ? ' preview-section-highlight' : '')} aria-label={t('Conversations', 'Samtaler')}>
      {channels.map(channel => {
        const label = channel === 'support' && !iconsOnly ? t('Support', 'Kundeservice') : channelLabel(channel)
        return (
          <button type="button" key={channel} aria-label={label} title={channelLabel(channel)}
            aria-pressed={(humanHandoffOverlay?.open || previewContactOpen ? 'support' : activePortalPanel) === channel} disabled={disableSend || ticketSubmitting || feedbackOverlay?.submitting}
            onClick={() => {
              if (activeHumanHandoffOverlay.open) activeHumanHandoffOverlay.onClose()
              if (activeFeedbackOverlay.open) activeFeedbackOverlay.onClose()
              setActivePortalPanel(channel)
            }}>
            {channel === 'support' && supportUnread && <i className="widget-reply-dot" role="img" aria-label={t('New reply')} />}
            <span className="widget-svg-icon" aria-hidden="true">
              {renderWidgetIcon(channel === 'chats' ? 'FiMessageCircle' : channel === 'support' ? 'FiHeadphones' : 'FiClipboard')}
            </span>
            {!iconsOnly && <span className="widget-channel-label">{label}</span>}
          </button>
        )
      })}
    </nav>
  ) : null
  const showSupportPage = flow.ticketsEnabled || designPage === 'tickets'
  const showSupportShortcut = showWidgetSupportShortcut(flow, {
    taskCount: tickets.length,
    supportStatus: humanSupportStatus,
    hasConversation: messages.some(message => message.role ? message.role === 'user' : !message.isBot),
    preview: isTicketDesignPreview || showConditionalFeaturePreview,
  })
  useEffect(() => {
    if (!visitorContact) return
    setTicketDraft({
      visitorName: visitorContact.name,
      visitorEmail: visitorContact.email,
      visitorPhone: visitorContact.phone,
    })
  }, [visitorContact?.email, visitorContact?.name, visitorContact?.phone])
  useEffect(() => {
    setActivePortalPanel(designPage === 'tickets' || isTicketDesignPreview ? 'tasks' : 'chats')
    setInternalFeedbackOpen(designPage === 'reviews')
    setPreviewContactOpen(designPage === 'contact')
    setInternalFeedbackRating(0)
    setInternalFeedbackText('')
  }, [designPage, isTicketDesignPreview])
  useEffect(() => {
    if (ticketOpenRequest > 0) {
      setTicketFormOpen(true)
      setTicketNotice('')
      setActivePortalPanel('tasks')
    }
  }, [ticketOpenRequest])
  const ticketContact = { name: ticketDraft.visitorName, email: ticketDraft.visitorEmail, phone: ticketDraft.visitorPhone }
  const canSubmitTicket = flow.allowVisitorCreation && requestDescription.trim() && !validateWidgetContact(flow, ticketContact)
  const submitTicket = async () => {
    if (ticketSubmitting || !canSubmitTicket) return
    if (!onCreateTicket) { setTicketNotice('Preview only. Nothing was sent.'); return }
    setTicketSubmitting(true)
    setTicketNotice('')
    requestId.current ||= crypto.randomUUID()
    try {
      await onCreateTicket({
        requestId: requestId.current,
        title: subject.trim() || requestDescription.trim().split('\n')[0].slice(0, 100),
        description: requestDescription.trim(),
        visitorName: ticketContact.name.trim(),
        visitorEmail: flow.showEmail ? ticketContact.email.trim() : '',
        visitorPhone: flow.showPhone ? ticketContact.phone.trim() : '',
      })
      requestId.current = ''
      setSubject('')
      setDescription('')
      setTicketFormOpen(false)
      setTicketNotice('Ticket submitted.')
      chatBodyRef.current?.scrollTo({ top: 0 })
    } catch (error) {
      setTicketNotice(error instanceof Error && !(error instanceof TypeError) ? error.message : 'Failed to create task')
    } finally { setTicketSubmitting(false) }
  }
  const activeFaqSuggestions = useMemo(() => {
    if (!faqSuggestionsEnabled) return []

    const cleaned = faqSuggestions
      .map((item) => item.trim())
      .filter(Boolean)

    if (!cleaned.length) return []

    const unique = Array.from(new Set(cleaned))
    const seeded = unique.map((item) => ({ item, sort: Math.random() }))
    seeded.sort((a, b) => a.sort - b.sort)
    return seeded.slice(0, 3).map((entry) => entry.item)
  }, [faqSuggestions, faqSuggestionsEnabled, faqSuggestionNonce])
  const activeFeedbackOverlay = feedbackOverlay || {
    open: internalFeedbackOpen,
    rating: internalFeedbackRating,
    text: internalFeedbackText,
    submitting: internalFeedbackSubmitting,
    onRatingChange: setInternalFeedbackRating,
    onTextChange: setInternalFeedbackText,
    onSubmit: () => {
      setInternalFeedbackSubmitting(true)
      window.setTimeout(() => {
        setInternalFeedbackSubmitting(false)
        setInternalFeedbackOpen(false)
        setInternalFeedbackText('')
        setInternalFeedbackRating(0)
      }, 450)
    },
    onClose: () => {
      setInternalFeedbackOpen(false)
      setInternalFeedbackText('')
      setInternalFeedbackRating(0)
    },
  }
  const activeHumanHandoffOverlay = humanHandoffOverlay || {
    open: previewContactOpen,
    message: previewMessage,
    onMessageChange: setPreviewMessage,
    name: previewContact.name,
    email: previewContact.email,
    phone: previewContact.phone,
    submitting: false,
    onNameChange: (name: string) => setPreviewContact(prev => ({ ...prev, name })),
    onEmailChange: (email: string) => setPreviewContact(prev => ({ ...prev, email })),
    onPhoneChange: (phone: string) => setPreviewContact(prev => ({ ...prev, phone })),
    onSubmit: () => {
      setInternalSupportMessages(previous => [...previous,
        { id: crypto.randomUUID(), text: previewMessage.trim(), isBot: false, role: 'user' },
        { id: crypto.randomUUID(), text: t('Preview only. Nothing was sent.'), isBot: true, role: 'assistant' },
      ])
      setPreviewPending(true)
      setPreviewContactOpen(false)
      setInternalInputValue('')
      setActivePortalPanel('support')
    },
    onClose: () => setPreviewContactOpen(false),
  }
  const formPageOpen = Boolean(activeHumanHandoffOverlay.open || activeFeedbackOverlay.open)
  const pageDesign = activeHumanHandoffOverlay.open ? settings?.contactForm?.design : activeFeedbackOverlay.open ? settings?.reviewPage?.design : activePortalPanel === 'tasks' ? settings?.ticket?.design : undefined
  const pageStyle = getWidgetPageStyle(pageDesign) as CSSProperties
  const pageIcon = pageDesign?.icon === 'none' ? null : renderWidgetIcon(pageDesign?.icon || (activeHumanHandoffOverlay.open ? 'FiUser' : activeFeedbackOverlay.open ? 'FiStar' : 'FiLifeBuoy'), { 'aria-hidden': true })
  const hasUserMessage = messages.some((message) => !message.isBot)
  const visibleErrorMessage = errorMessage || internalErrorMessage
  const hasTypedMessage = countChars(String(inputValue ?? '').trim()) > 0
  const starterCards = useMemo<AssistantConversationCard[]>(() => {


    if (!conversationCardsEnabled) return []

    const normalized = normalizeConversationCards(conversationCards)
    const limited = normalized.slice(0, Math.max(1, Number(conversationCardsLimit || 4)))
    return limited.map(card => ({ ...card, title: t(card.title), description: t(card.description), options: card.options.map(option => ({ ...option, label: t(option.label), description: option.description ? t(option.description) : undefined, prompt: t(option.prompt) })) }))
  }, [conversationCardsLimit, conversationCards, conversationCardsEnabled, t])
  const showStarterCards =
    starterCards.length > 0 &&
    isChatOpen &&
    activePortalPanel === 'chats' &&
    !hasUserMessage &&
    countChars(String(inputValue ?? '').trim()) === 0
  const typedQuery = String(inputValue ?? '').trim()
  const contextualSuggestionCandidates = useMemo(() => [
    ...starterCards.flatMap((card) => card.options.map((option) => ({
      prompt: option.prompt,
      label: option.label,
      context: `${card.title} ${card.description} ${option.description || ''}`,
    }))),
    ...(faqSuggestionsEnabled ? faqSuggestions.map((prompt) => ({ prompt, label: prompt })) : []),
  ], [faqSuggestions, faqSuggestionsEnabled, starterCards])
  const helpSuggestions = useMemo(
    () => getContextualWidgetSuggestions(typedQuery, contextualSuggestionCandidates, activeFaqSuggestions),
    [activeFaqSuggestions, contextualSuggestionCandidates, typedQuery]
  )
  const showFaqSuggestions =
    isChatOpen && activePortalPanel === 'chats' && !faqSuggestionsDismissed && messages.length <= 1 && helpSuggestions.length > 0
  const showComposerSuggestions = showFaqSuggestions && !showStarterCards
  const starterCardsPerPage =
    bodyStyle.conversationCardsStyle === 'minimal' && starterCards.length > 4
      ? 8
      : bodyStyle.conversationCardsStyle === 'chips'
        ? 6
        : bodyStyle.conversationCardsStyle === 'bubble'
          ? 4
          : bodyStyle.conversationCardsStyle === 'image'
            ? 3
            : 4
  const starterCardPages = useMemo<AssistantConversationCard[][]>(() => {
    if (!starterCards.length) return []
    const pages: AssistantConversationCard[][] = []
    for (let index = 0; index < starterCards.length; index += starterCardsPerPage) {
      pages.push(starterCards.slice(index, index + starterCardsPerPage))
    }
    return pages
  }, [starterCards, starterCardsPerPage])
  const [starterCardPageIndex, setStarterCardPageIndex] = useState(0)
  const currentStarterCardPage = starterCardPages[Math.min(starterCardPageIndex, Math.max(0, starterCardPages.length - 1))] || []
  const activeConversationCard =
    starterCards.find((card) => card.id === activeConversationCardId) || null
  const showStarterCardList = showStarterCards && Boolean(activeConversationCard)
  const isMinimalCards = bodyStyle.conversationCardsStyle === 'minimal'
  const isImageCards = bodyStyle.conversationCardsStyle === 'image'
  const isChipsCards = bodyStyle.conversationCardsStyle === 'chips'
  const useDenseStarterGrid = isMinimalCards && starterCards.length > 4
  const renderStarterCardIcon = (icon?: string) => {
    if (!icon) return null
    return renderWidgetIcon(icon, { 'aria-hidden': true }) || icon
  }
  const getMessageRole = (message: Message) => message.role || (message.isBot ? 'assistant' : 'user')
  const getMessageClassName = (message: Message) => {
    const role = getMessageRole(message)
    if (role === 'support') return 'message-support'
    if (role === 'system') return 'message-system'
    return message.isBot ? 'message-bot' : 'message-user'
  }
  const getMessageIconKey = (message: Message) => {
    const role = getMessageRole(message)
    if (role === 'assistant') return effectiveAssistantIcons.aiIcon || effectiveAssistantIcons.heroIcon || ''
    if (role === 'support') return effectiveAssistantIcons.supportIcon || effectiveAssistantIcons.aiIcon || effectiveAssistantIcons.heroIcon || ''
    if (role === 'user') return effectiveAssistantIcons.userIcon || ''
    return ''
  }

  useEffect(() => {
    if (!showStarterCards) {
      setActiveConversationCardId(null)
      setStarterCardPageIndex(0)
      return
    }

    const nextActive =
      activeConversationCardId && starterCards.some((card) => card.id === activeConversationCardId)
        ? activeConversationCardId
        : null

    if (nextActive !== activeConversationCardId) {
      setActiveConversationCardId(nextActive)
    }
  }, [activeConversationCardId, currentStarterCardPage, showStarterCards, starterCards])

  const setIsChatOpen = (value: boolean | ((prev: boolean) => boolean)) => {
    const nextValue = typeof value === 'function' ? value(isChatOpen) : value

    if (onToggleOpen) {
      onToggleOpen(nextValue)
      return
    }

    setInternalIsChatOpen(nextValue)
  }

  const setInputValue = (value: string) => {
    const nextValue = truncateToChars(value, 300)
    setInternalErrorMessage(null)
    if (onInputValueChange) {
      onInputValueChange(nextValue)
      setOrbInactiveActive(false)
      setOrbActivityNonce((current) => current + 1)
      return
    }

    setInternalInputValue(nextValue)
    setOrbInactiveActive(false)
    setOrbActivityNonce((current) => current + 1)
  }

  useEffect(() => {
    if (isChatOpen) {
      setOrbInactiveActive(false)
      setOrbActivityNonce((current) => current + 1)
      setFaqSuggestionNonce((current) => current + 1)
    }
  }, [isChatOpen])

  useEffect(() => {
    if (!showSupportPage && activePortalPanel === 'tasks') setActivePortalPanel('chats')
  }, [activePortalPanel, showSupportPage])

  useLayoutEffect(() => {
    const scroll = createWidgetMessageScroll()
    messageScroll.current = scroll
    return () => scroll.reset()
  }, [])

  const scrollPanel = formPageOpen ? 'form' : showStarterCards ? 'starter' : activePortalPanel
  const lastMessageId = messages.at(-1)?.id
  useLayoutEffect(() => {
    messageScroll.current?.sync(isChatOpen ? chatBodyRef.current : null, scrollPanel, lastMessageId, messages.length)
  }, [isChatOpen, scrollPanel, lastMessageId, messages.length, mobileViewport, designPage])

  useLayoutEffect(() => {
    const node = inputRef.current
    if (!node || !isChatOpen) return
    const scrollTop = node.scrollTop
    node.style.height = 'auto'
    node.style.height = `${Math.min(128, node.scrollHeight)}px`
    node.scrollTop = node.selectionEnd === node.value.length ? node.scrollHeight : scrollTop
  }, [inputValue, isChatOpen, scrollPanel, mobileViewport])

  const handleSend = (messageOverride?: string) => {
    const nextText = String(messageOverride ?? inputValue ?? '').trim()
    if (disableInput || disableSend || internalIsReplying) return
    if (!nextText) return

    if (countChars(nextText) > 300) {
      setInternalErrorMessage(t("Message is too long. Max 300 characters.", "Meldingen er for lang. Maks 300 tegn."))
      return
    }

    setFaqSuggestionsDismissed(true)
    if (!onSendMessage && flow.supportEnabled && (
      (activePortalPanel === 'support' && !previewPending) ||
      (activePortalPanel === 'chats' && isHumanSupportRequest(nextText))
    )) {
      setPreviewMessage(nextText)
      if (previewPending) setActivePortalPanel('support')
      else setPreviewContactOpen(true)
      return
    }
    if (!onSendMessage && activePortalPanel === 'chats' && requestsReview(nextText) && flow.reviewsEnabled) {
      setInternalMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          text: nextText,
          isBot: false,
          role: 'user',
        },
        {
          id: crypto.randomUUID(),
          text: supportCopy.review,
          isBot: true,
          role: 'assistant',
        },
      ])
      setInputValue('')
      setInternalErrorMessage(null)
      setInternalFeedbackOpen(true)
      return
    }

    if (!onSendMessage && activePortalPanel === 'chats' && requestsTicket(nextText) && flow.allowVisitorCreation) {
      setInternalMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          text: nextText,
          isBot: false,
          role: 'user',
        },
        {
          id: crypto.randomUUID(),
          text: supportCopy.ticket,
          isBot: true,
          role: 'assistant',
        },
      ])
      setTicketFormOpen(true)
      setActivePortalPanel('tasks')
      previewDrafts.current.chats = ''
      setInternalErrorMessage(null)
      return
    }

    if (onSendMessage) {
      setInternalErrorMessage(null)
      setOrbInactiveActive(false)
      setOrbActivityNonce((current) => current + 1)
      onSendMessage(nextText)
      return
    }

    if (!enablePreviewChat) return
    if (activePortalPanel === 'support') {
      setInternalSupportMessages(previous => [...previous, { id: crypto.randomUUID(), text: nextText, isBot: false, role: 'user' }])
      setInputValue('')
      return
    }
    setInternalMessages((prev) => [...prev, { id: crypto.randomUUID(), text: nextText, isBot: false, role: 'user' }])
    setInputValue('')
    setInternalErrorMessage(null)
    setInternalIsReplying(true)
    setOrbInactiveActive(false)
    setOrbActivityNonce((current) => current + 1)

    replyTimerRef.current = window.setTimeout(() => {
      if (enablePreviewChat) {
          setInternalMessages((prev) => [
            ...prev,
            {
              id: crypto.randomUUID(),
              text: previewReply,
              isBot: true,
              role: 'assistant',
            },
          ])
      }

      setInternalErrorMessage(null)
      setInternalIsReplying(false)
      replyTimerRef.current = null
    }, 850)
  }

  const themeClass = joinWidgetClasses(
    getWidgetThemeClass(colorTheme),
    appearance?.glassLookEnabled ? 'theme-glass-look' : ''
  )
  const useLiquidGlassControls = Boolean(appearance?.glassLookEnabled)
  const fontFamily = getWidgetFont(bodyStyle.fontFamily).family
  const themeVars = { ...getWidgetThemeStyle(colorTheme), '--widget-font': fontFamily, fontFamily }
  const headerCornerStyle = resolveCornerStyle(headerStyle)
  const headerShowBorder = resolveShowBorder(headerStyle)
  const footerCornerStyle = resolveCornerStyle(footerStyle)
  const footerShowBorder = resolveShowBorder(footerStyle)
  const bubbleClasses = joinWidgetClasses(
    `border-${bubbleStyle.borderType}`,
    `shadow-${bubbleStyle.shadowType}`,
    `animation-${shouldAnimateWidgetLauncher(isChatOpen, hasOpened, unread, waitingForReply) ? bubbleStyle.animationType : 'none'}`,
    `size-${bubbleStyle.sizeType}`
  )

  const bodyClasses = joinWidgetClasses(
    getSurfaceClasses(bodyStyle),
    'chat-body',
    `border-${bodyStyle.borderType}`,
    `shadow-${bodyStyle.shadowType}`,
    `messages-${bodyStyle.messageStyle}`
  )

  const headerClasses = joinWidgetClasses(
    getSurfaceClasses(headerStyle),
    'chat-header',
    `header-corners-${headerCornerStyle}`,
    headerShowBorder ? 'header-border-on' : 'header-border-off',
    `header-shadow-${headerStyle.shadowType}`,
    showStarterCardList ? 'chat-header--starter-list' : '',
    highlightedSection === 'header' ? 'preview-section-highlight' : '',
    flashSection === 'header' ? 'preview-section-flash' : ''
  )

  const footerClasses = joinWidgetClasses(
    getSurfaceClasses(footerStyle),
    'chat-footer',
    `footer-corners-${footerCornerStyle}`,
    footerShowBorder ? 'footer-border-on' : 'footer-border-off',
    `footer-shadow-${footerStyle.shadowType}`,
    `input-${footerStyle.inputStyle}`,
    highlightedSection === 'footer' ? 'preview-section-highlight' : ''
  )
  const title = t(customBranding.title || 'Support Chat')
  const description = customBranding.description ? t(customBranding.description) : (t("How can we help you?", "Hva kan vi hjelpe deg med?"))
  const logoStyle = normalizeLogoStyle(customBranding.logoStyle)
  const orbSettings = bubbleStyle.orbStyle || {
    hoverEnabled: true,
    hoverGlyph: 'A',
    replyEnabled: false,
    replyGlyphs: '',
    inactiveEnabled: false,
    inactiveGlyphs: '',
    inactivityMinMinutes: 2,
    inactivityMaxMinutes: 4,
  }
  const inactivityMinMinutes = Math.max(
    1,
    Math.min(orbSettings.inactivityMinMinutes || 2, orbSettings.inactivityMaxMinutes || 4)
  )
  const inactivityMaxMinutes = Math.max(
    inactivityMinMinutes,
    Math.max(orbSettings.inactivityMaxMinutes || 4, inactivityMinMinutes)
  )
  const orbPhase =
    bubbleStyle.iconChoice !== 'orb'
      ? 'none'
      : !isChatOpen && !waitingForReply && unread && orbSettings.replyEnabled
          ? 'reply'
          : orbInactiveActive && orbSettings.inactiveEnabled
            ? 'inactive'
            : internalIsOrbHovered && orbSettings.hoverEnabled
              ? 'hover'
            : 'spin'
  const glyphs = Array.from(orbPhase === 'reply' ? orbSettings.replyGlyphs : orbPhase === 'inactive' ? orbSettings.inactiveGlyphs : orbPhase === 'hover' ? orbSettings.hoverGlyph : '').slice(0, orbPhase === 'hover' ? 1 : orbPhase === 'reply' ? 3 : 5)
  const [glyphIndex, setGlyphIndex] = useState(0)
  const glyphKey = glyphs.join('')
  useEffect(() => {
    setGlyphIndex(0)
    if (Array.from(glyphKey).length < 2) return
    const timer = window.setInterval(() => setGlyphIndex((value) => value + 1), 650)
    return () => window.clearInterval(timer)
  }, [glyphKey, orbPhase])

  useEffect(() => {
    if (bubbleStyle.iconChoice !== 'orb' || !orbSettings.hoverEnabled) {
      setInternalIsOrbHovered(false)
    }
  }, [bubbleStyle.iconChoice, orbSettings.hoverEnabled])

  useEffect(() => {
    if (bubbleStyle.iconChoice !== 'orb' || !orbSettings.inactiveEnabled) {
      setOrbInactiveActive(false)
      return
    }

    if (isReplying) {
      setOrbInactiveActive(false)
      return
    }

    if (orbInactiveActive) {
      if (orbInactiveHoldTimerRef.current) {
        window.clearTimeout(orbInactiveHoldTimerRef.current)
      }

      orbInactiveHoldTimerRef.current = window.setTimeout(() => {
        setOrbInactiveActive(false)
        setOrbActivityNonce((current) => current + 1)
      }, 20_000)

      return () => {
        if (orbInactiveHoldTimerRef.current) {
          window.clearTimeout(orbInactiveHoldTimerRef.current)
          orbInactiveHoldTimerRef.current = null
        }
      }
    }

    if (orbInactivityTimerRef.current) {
      window.clearTimeout(orbInactivityTimerRef.current)
    }

    const minMs = inactivityMinMinutes * 60_000
    const maxMs = inactivityMaxMinutes * 60_000
    const delayMs = minMs >= maxMs ? minMs : minMs + Math.random() * (maxMs - minMs)

    orbInactivityTimerRef.current = window.setTimeout(() => {
      setOrbInactiveActive(true)
    }, delayMs)

    return () => {
      if (orbInactivityTimerRef.current) {
        window.clearTimeout(orbInactivityTimerRef.current)
        orbInactivityTimerRef.current = null
      }
    }
  }, [
    bubbleStyle.iconChoice,
    orbSettings.inactiveEnabled,
    orbSettings.inactivityMinMinutes,
    orbSettings.inactivityMaxMinutes,
    inactivityMinMinutes,
    inactivityMaxMinutes,
    isReplying,
    orbInactiveActive,
    orbActivityNonce,
  ])

  const previewContent = (
    <div
      ref={viewportRef}
      className={`vintra-widget widget-viewport ${variant === 'embedded' ? 'widget-viewport-embedded' : ''} position-${position} preview-${previewMode}`}
    >
      <div className={`floating-chat-preview ${themeClass}`} style={themeVars as CSSProperties} lang={uiLanguage === 'no' ? 'nb' : uiLanguage}>
        <div className="widgetcontainer">
          <div id={`${widgetId}-chat`} role="region" aria-label={title}
            onKeyDown={(event) => { if (event.key === 'Escape' && headerStyle.showCloseButton && !activeHumanHandoffOverlay.open && !activeFeedbackOverlay.open) { setIsChatOpen(false); launcherRef.current?.focus() } }}
            className={`chat-widget ${getWidgetMotionClasses(appearance)} ${isChatOpen ? 'open' : ''} ${showStarterCards ? 'chat-widget--starter' : ''}`} hidden={!isChatOpen} aria-hidden={!isChatOpen}>
            <div className="chat-content chat-widget-interaction-surface">
            <div className={headerClasses}>
              <div className="chat-header-left">
                {(activePortalPanel === 'tasks' || formPageOpen) ? (
                  <button
                    type="button"
                    className="chat-header-back"
                    disabled={disableSend || ticketSubmitting || activeFeedbackOverlay.submitting}
                    onClick={() => {
                      if (activeFeedbackOverlay.open) activeFeedbackOverlay.onClose()
                      else if (activeHumanHandoffOverlay.open) activeHumanHandoffOverlay.onClose()
                      else setActivePortalPanel(aiEnabled ? 'chats' : 'support')
                    }}
                    aria-label={t("Back to chat", "Tilbake til chatten")}
                  >
                    {renderWidgetIcon(effectiveAssistantIcons.backIcon, { 'aria-hidden': true }) || <FiArrowLeft aria-hidden="true" />}
                  </button>
                ) : null}

                {showStarterCardList ? (
                  <>
                    {headerStyle.showAvatar && (customBranding.logo || effectiveAssistantIcons.avatarIcon) ? (
                      <div className={`avatar ${customBranding.logo ? 'avatar--image' : ''}`}>
                        {customBranding.logo ? (
                          <img
                            className="avatar-image avatar-image--img"
                            src={customBranding.logo}
                            alt=""
                            aria-hidden="true"
                            style={{
                              objectFit: 'contain',
                              objectPosition: `${logoStyle.focusX}% ${logoStyle.focusY}%`,
                              transform: `scale(${logoStyle.zoom / 100})`,
                              transformOrigin: `${logoStyle.focusX}% ${logoStyle.focusY}%`,
                            }}
                          />
                        ) : (
                          renderWidgetIcon(effectiveAssistantIcons.avatarIcon, { 'aria-hidden': true })
                        )}
                      </div>
                    ) : null}

                    <div className="chat-header-copy">
                      {headerStyle.showTitle && <h3>{title}</h3>}
                      <p>{description}</p>
                    </div>
                  </>
                ) : (
                  <>
                    {activePortalPanel !== 'tasks' && headerStyle.showAvatar && (customBranding.logo || effectiveAssistantIcons.avatarIcon) ? (
                      <div className={`avatar ${customBranding.logo ? 'avatar--image' : ''}`}>
                        {customBranding.logo ? (
                          <img
                            className="avatar-image avatar-image--img"
                            src={customBranding.logo}
                            alt=""
                            aria-hidden="true"
                            style={{
                              objectFit: 'contain',
                              objectPosition: `${logoStyle.focusX}% ${logoStyle.focusY}%`,
                              transform: `scale(${logoStyle.zoom / 100})`,
                              transformOrigin: `${logoStyle.focusX}% ${logoStyle.focusY}%`,
                            }}
                          />
                        ) : (
                          renderWidgetIcon(effectiveAssistantIcons.avatarIcon, { 'aria-hidden': true })
                        )}
                      </div>
                    ) : null}

                    <div className="chat-header-copy">
                      {headerStyle.showTitle && <h3>{title}</h3>}
                      <p>{description}</p>
                    </div>

                  </>
                )}
              </div>

              <div className="chat-header-actions">
                {activePortalPanel === 'chats' && !formPageOpen && <button type="button" className="widget-reset-chat" disabled={disableSend} aria-label={t('New AI conversation', 'Ny AI-samtale')} title={t('New AI conversation', 'Ny AI-samtale')} onClick={() => { if (onResetChat) onResetChat(); else { if (replyTimerRef.current) window.clearTimeout(replyTimerRef.current); setInternalIsReplying(false); setInternalMessages([]); setInputValue(''); setFaqSuggestionsDismissed(false); setStarterCardPageIndex(0); setActiveConversationCardId('') } }}><FiRotateCcw aria-hidden="true" /></button>}
                {languageConfig.enabled && <WidgetLanguagePicker language={uiLanguage} languages={languageConfig.allowedLanguages} label={t("Choose language")} onChange={chooseLanguage} />}
                {activePortalPanel === 'chats' && !formPageOpen && flow.reviewHeaderButton && <button type="button" className="widget-review-open" aria-label={t("Leave a review", "Gi en anmeldelse")} title={t("Leave a review", "Gi en anmeldelse")} onClick={() => onOpenReview ? onOpenReview() : setInternalFeedbackOpen(true)}>&#9734;</button>}


                {(headerStyle.showCloseButton || mobileViewport || previewMode === 'mobile') && isChatOpen && (
                  useLiquidGlassControls ? (
                    <WebGLLiquidGlassSendButton
                      type="button"
                      className="close-btn"
                      radius="50%"
                      width={40}
                      height={40}
                      onClick={() => { setIsChatOpen(false); launcherRef.current?.focus() }}
                      aria-label={t("Close chat", "Lukk chatten")}
                    >
                      {renderWidgetIcon(effectiveAssistantIcons.closeIcon, { 'aria-hidden': true }) || 'x'}
                    </WebGLLiquidGlassSendButton>
                  ) : (
                    <button type="button" className="close-btn" onClick={() => { setIsChatOpen(false); launcherRef.current?.focus() }} aria-label={t("Close chat", "Lukk chatten")}>
                      {renderWidgetIcon(effectiveAssistantIcons.closeIcon, { 'aria-hidden': true }) || 'x'}
                    </button>
                  )
                )}
              </div>
            </div>

              {placement !== 'bottom-tabs' && navigation}
              <div className={`${bodyClasses} ${highlightedSection === 'body' ? 'preview-section-highlight' : ''} ${flashSection === 'body' ? 'preview-section-flash' : ''}`.trim()} ref={chatBodyRef} style={pageStyle}>
              <div hidden={formPageOpen} className="widget-body-content">
              {activePortalPanel === 'support' && (
                <div className="widget-support-intro">
                  <strong>{channelLabel('support')}</strong>
                  <p role="status">{humanSupportStatus === 'open' ? t('Connected to the team') : humanSupportStatus === 'needs-human'
                    ? t(aiEnabled ? 'Waiting for a reply. You can keep using AI chat.' : 'Waiting for support')
                    : humanSupportStatus === 'closed' ? t('This conversation is closed.')
                    : humanSupportStatus === 'ai-active' ? t(supportCopy.returned)
                    : t('Start a conversation with the team.')}</p>
                  {humanSupportStatus !== 'open' && humanSupportStatus !== 'needs-human' && (
                    <button type="button" onClick={() => {
                      const request = inputValue.trim() || t(supportCopy.request)
                      if (onRequestSupport) onRequestSupport(request)
                      else { setPreviewMessage(request); setPreviewContactOpen(true) }
                    }}>
                      {t('Contact the team', 'Kontakt teamet')}
                    </button>
                  )}
                </div>
              )}
              {activePortalPanel === 'tasks' && showSupportPage ? (
                <div className={`widget-panel-page widget-panel-page--tasks widget-page-design ticket-layout-${flow.ticketLayout}`} style={pageStyle}>
                  <div className="widget-page-heading">{pageIcon}<div><h4>{flow.ticketTitle}</h4><p>{flow.ticketDescription}</p></div></div>
                  {ticketNotice && <div className="widget-panel-inline-note" role="status">{t(ticketNotice)}</div>}
                  {flow.allowVisitorCreation && (ticketFormOpen || !tickets.length) ? (
                    <fieldset className="widget-request-fields" disabled={ticketSubmitting}
                      onChange={() => { requestId.current = ''; setTicketFormOpen(true) }}>
                      <label className="widget-feedback-field">
                        <span>{t('Subject (optional)')}</span>
                        <input maxLength={150} value={subject} onChange={event => setSubject(event.target.value)} />
                      </label>
                      <label className="widget-feedback-field">
                        <span>{t('Your message')} *</span>
                        <textarea rows={4} required maxLength={5000} placeholder={t('How can we help you?')} value={requestDescription}
                          onChange={event => setDescription(event.target.value)} />
                      </label>
                      {([
                        ['visitorName', 'name', 'text', settings?.contactForm?.nameLabel || 'Name', true, true],
                        ['visitorEmail', 'email', 'email', settings?.contactForm?.emailLabel || 'Email', flow.showEmail, flow.requireEmail],
                        ['visitorPhone', 'tel', 'tel', settings?.contactForm?.phoneLabel || 'Phone', flow.showPhone, flow.requirePhone],
                      ] as const).map(([key, autoComplete, type, label, visible, required]) => visible && (
                        <label className="widget-feedback-field" key={key}>
                          <span>{t(label)}{required && ' *'}</span>
                          <input type={type} autoComplete={autoComplete} maxLength={120} required={required} value={ticketDraft[key]} onChange={event => {
                            const next = { ...ticketDraft, [key]: event.target.value }
                            setTicketDraft(next)
                            onVisitorContactChange?.({ name: next.visitorName, email: next.visitorEmail, phone: next.visitorPhone })
                          }} />
                        </label>
                      ))}
                      <div className="widget-feedback-actions">
                        {tickets.length > 0 && <button type="button" className="widget-request-link" onClick={() => { setTicketFormOpen(false); setTicketNotice('') }}>{t('Cancel')}</button>}
                        <button type="button" className="widget-feedback-primary" disabled={ticketSubmitting || !canSubmitTicket} onClick={submitTicket}>
                          {ticketSubmitting ? t('Sending...') : t(settings?.ticket?.submitLabel || 'Send request')}
                        </button>
                      </div>
                    </fieldset>
                  ) : flow.allowVisitorCreation ? (
                    <button type="button" className="widget-request-new" onClick={() => { setTicketFormOpen(true); setTicketNotice('') }}>{t('New request')}</button>
                  ) : !tickets.length && !isTicketDesignPreview && <p>{t('Updates from the team will appear here.')}</p>}
                  {tickets.map(ticket => (
                    <article className="widget-task-card" key={ticket.id}>
                      <div className="widget-task-card__top"><strong>{ticket.title}</strong><span className={'widget-task-badge widget-task-badge--' + ticket.status}>{t(ticket.status)}</span></div>
                      <details className="widget-support-details">
                        <summary>{t('View details')}{ticket.replies?.length > 0 && ' (' + ticket.replies.length + ')'}</summary>
                        <p>{ticket.description}</p>
                        {ticket.replies?.map(reply => <div className="widget-request-reply" key={reply.id}>
                          <strong>{t(reply.role === 'visitor' ? 'You' : 'Support')}</strong>
                          <p>{reply.text}</p>
                        </div>)}
                        {ticket.canReply && flow.allowVisitorCreation && <div className="widget-request-fields">
                          <textarea rows={2} aria-label={t('Reply')} placeholder={t('Write a reply...')} disabled={ticketSubmitting}
                            maxLength={5000} value={replyDrafts[ticket.id]?.text || ''} onChange={event => {
                              const draft = { text: event.target.value, id: crypto.randomUUID() }
                              setReplyDrafts(previous => ({ ...previous, [ticket.id]: draft }))
                            }} />
                          <button type="button" className="widget-request-new" disabled={ticketSubmitting || !replyDrafts[ticket.id]?.text.trim()}
                            onClick={() => sendTaskReply(ticket.id)}>{t('Reply')}</button>
                        </div>}
                      </details>
                      <div className="widget-task-card__meta">
                        <span>#{ticket.id.slice(-8).toUpperCase()}</span>
                        {ticket.createdAt && <time dateTime={ticket.createdAt}>{new Date(ticket.createdAt).toLocaleDateString(no ? 'nb-NO' : uiLanguage)}</time>}
                      </div>
                    </article>
                  ))}
                  {['needs-human', 'open'].includes(humanSupportStatus) && <button type="button" className="widget-request-link" onClick={() => setActivePortalPanel('support')}>{t('Open conversation')}</button>}
                  {!onCreateTicket && isTicketDesignPreview && <div className="widget-task-list">
                    <article className="widget-task-card">
                      <div className="widget-task-card__top">
                        <strong>{t("Refund follow-up")}</strong>
                        <span className="widget-task-badge widget-task-badge--in-progress">{t("in-progress")}</span>
                      </div>
                      <p>{t("We have received your request and will keep you updated here.")}</p>
                      <div className="widget-task-card__meta">
                        <span>{t("Support")}</span>
                        <span>10:26 AM</span>
                      </div>
                    </article>
                  </div>}

                </div>
              ) : showStarterCards && !showStarterCardList ? (
                <div className={`widget-starter-cards widget-starter-cards--${bodyStyle.conversationCardsLayout} widget-starter-cards--${bodyStyle.conversationCardsStyle} ${useDenseStarterGrid ? 'widget-starter-cards--dense' : ''}`.trim()}>
                  <div className={`widget-starter-cards__hero widget-starter-cards__hero--${bodyStyle.conversationCardsStyle}`}>
                    {effectiveAssistantIcons.heroIcon ? (
                      <div className="widget-starter-cards__hero-icon" aria-hidden="true">
                        {renderWidgetIcon(effectiveAssistantIcons.heroIcon, { 'aria-hidden': true })}
                      </div>
                    ) : null}
                    <div className="widget-starter-cards__hero-copy">
                      <strong>{t("Hello, and welcome.", "Hei, og velkommen.")}</strong>
                      <p>{t("Choose a topic, or send us a message.", "Velg et tema, eller skriv til oss.")}</p>
                    </div>
                  </div>

                  {starterCardPages.length > 1 ? (
                    <div className="widget-starter-cards__dots" aria-label={t("Starter card pages")}>
                      {starterCardPages.map((_, pageIndex) => (
                        <button
                          key={pageIndex}
                          type="button"
                          className={pageIndex === starterCardPageIndex ? 'is-active' : ''}
                          onClick={() => setStarterCardPageIndex(pageIndex)}
                          aria-pressed={pageIndex === starterCardPageIndex}
                          aria-label={`Show page ${pageIndex + 1}`}
                        />
                      ))}
                    </div>
                  ) : null}

                  <div className={`widget-starter-cards__grid widget-starter-cards__grid--${bodyStyle.conversationCardsStyle}`}>
                    {currentStarterCardPage.map((card) => {
                      const hasImage = isImageCards && Boolean(card.image)
                      return (
                        <button
                          key={card.id}
                          type="button"
                          className={`widget-starter-card widget-starter-card--${bodyStyle.conversationCardsStyle}`}
                          onClick={() => {
                            const action = getConversationCardAction(card)
                            if (action.type === 'menu') {
                              setActiveConversationCardId(card.id)
                            } else {
                              setFaqSuggestionsDismissed(true)
                              setActiveConversationCardId(null)
                              void handleSend(action.prompt)
                            }
                          }}
                        >
                          {hasImage ? (
                            <span className="widget-starter-card__image-wrap">
                              <span className="widget-starter-card__image" style={{ backgroundImage: `url(${card.image})` }} />
                              <span className="widget-starter-card__image-overlay" aria-hidden="true" />
                              <span className="widget-starter-card__copy widget-starter-card__copy--image">
                                {card.icon ? <span className="widget-starter-card__icon">{renderStarterCardIcon(card.icon)}</span> : null}
                                <span className="widget-starter-card__title">{card.title}</span>
                                <span className="widget-starter-card__description">{card.description}</span>
                              </span>
                            </span>
                          ) : isChipsCards ? (
                            <span className="widget-starter-card__copy widget-starter-card__copy--chips">
                              {card.icon ? <span className="widget-starter-card__icon">{renderStarterCardIcon(card.icon)}</span> : null}
                              <span className="widget-starter-card__title">{card.title}</span>
                            </span>
                          ) : (
                            <>
                              {card.icon ? <span className="widget-starter-card__icon">{renderStarterCardIcon(card.icon)}</span> : null}
                              <span className="widget-starter-card__copy">
                                <span className="widget-starter-card__title">{card.title}</span>
                                <span className="widget-starter-card__description">{card.description}</span>
                              </span>
                              {isMinimalCards ? <FiChevronRight className="widget-starter-card__chevron" aria-hidden="true" /> : null}
                            </>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ) : showStarterCardList && activeConversationCard ? (
                <div className="widget-starter-options widget-starter-options--panel" aria-label={t("Suggested next steps")}>
                  <div className="widget-starter-options__title">
                    <strong>{activeConversationCard.title}</strong>
                    <p>{activeConversationCard.description}</p>
                  </div>
                  {activeConversationCard.options.map((option) => (
                    <button
                      key={`${activeConversationCard.id}-${option.label}`}
                      type="button"
                      className="widget-starter-option"
                      onClick={() => {
                        setFaqSuggestionsDismissed(true)
                        setActiveConversationCardId(null)
                        if (onSendMessage) {
                          onSendMessage(option.prompt)
                          return
                        }
                        void handleSend(option.prompt)
                      }}
                      >
                      <span className="widget-starter-option__text">
                        <span className="widget-starter-option__label">{option.label}</span>
                        {option.description ? (
                          <span className="widget-starter-option__description">{option.description}</span>
                        ) : null}
                      </span>
                      <FiChevronRight className="widget-starter-option__arrow" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              ) : (
                <div className="widget-message-thread" role="log" aria-live="polite">
                  {messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`message ${getMessageSurfaceClasses(bodyStyle)} message-${getMessageRole(msg)} message--${getMessageRole(msg)} ${getMessageClassName(msg)}`}
                    >
                      <div className="message-content">{enablePreviewChat && msg.id.startsWith('preview-') ? t(msg.text) : msg.id === 'initial-runtime-message' ? t("Hi! How can we help you?", "Hei! Hva kan vi hjelpe deg med?") : supportMessageText(msg, supportCopy, t)}</div>
                      {(bodyStyle.showTimestamps || (bodyStyle.showReadReceipts && !msg.isBot)) && (
                        <div className="message-meta">
                          {bodyStyle.showTimestamps && (
                            <span className="timestamp">
                              {new Date(msg.createdAt || Date.now()).toLocaleTimeString(uiLanguage === 'no' ? 'nb-NO' : uiLanguage, {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          )}
                          {bodyStyle.showReadReceipts && (msg.role === 'user' || (!msg.role && !msg.isBot)) && !disableSend && (
                            <span className="read-receipt">{t("Sent")}</span>
                          )}
                        </div>
                      )}
                      {getMessageIconKey(msg) ? (
                        <span className="message-role-icon" aria-hidden="true">
                          {renderWidgetIcon(getMessageIconKey(msg), { 'aria-hidden': true })}
                        </span>
                      ) : null}
                    </div>
                  ))}
                  {showComposerSuggestions && (
                    <div className="widget-faq-suggestions" aria-label={t("Suggested questions")}>
                      <strong className="widget-faq-suggestions__title">{t("Suggestions for you", "Forslag til deg")}</strong>
                      {helpSuggestions.map((suggestion) => (
                        <button
                          key={t(suggestion)}
                          type="button"
                          className="widget-faq-chip"
                          onClick={() => {
                            setFaqSuggestionsDismissed(true)
                            void handleSend(t(suggestion))
                          }}
                          disabled={disableInput}
                        >
                          {t(suggestion)}
                        </button>
                      ))}
                    </div>
                  )}
                  {showTypingIndicator && (
                    <div className="message message-bot message--assistant message-typing" aria-live="polite" aria-label={t("Assistant is typing")}>
                      {effectiveAssistantIcons.aiIcon || effectiveAssistantIcons.heroIcon ? (
                        <span className="message-role-icon" aria-hidden="true">
                          {renderWidgetIcon(effectiveAssistantIcons.aiIcon || effectiveAssistantIcons.heroIcon, { 'aria-hidden': true })}
                        </span>
                      ) : null}
                      <div className="typing-dots">
                        <span />
                        <span />
                        <span />
                      </div>
                    </div>
                  )}
                  {showSupportTypingIndicator ? (
                    <div className="message message-support message--support message-typing" aria-live="polite" aria-label={t("Support is typing")}>
                      {effectiveAssistantIcons.supportIcon ? (
                        <span className="message-role-icon" aria-hidden="true">
                          {renderWidgetIcon(effectiveAssistantIcons.supportIcon, { 'aria-hidden': true })}
                        </span>
                      ) : null}
                      <div className="typing-dots">
                        <span />
                        <span />
                        <span />
                      </div>
                    </div>
                  ) : null}
                </div>
              )}
              </div>

            {activeHumanHandoffOverlay.open ? (
              <div className="widget-handoff-overlay widget-page-design" style={pageStyle} role="region" aria-label={t("Human support request")}>
                <div className={`widget-handoff-card form-spacing-${flow.formStyle}`}>
                  <div className="widget-handoff-header">
                    <div>
                      <div className="widget-page-heading">{pageIcon}<h4>{flow.contactTitle}</h4></div>
                      <p>{flow.contactDescription}</p>
                    </div>
                  </div>
                  <fieldset className="widget-handoff-grid widget-request-fields" disabled={activeHumanHandoffOverlay.submitting}>
                    <label className="widget-feedback-field">
                      <span>{t('Your message')} *</span>
                      <textarea rows={3} maxLength={300} required value={activeHumanHandoffOverlay.message}
                        onChange={event => activeHumanHandoffOverlay.onMessageChange(event.target.value)} />
                    </label>
                    <label className="widget-handoff-field">
                      <span>{t(settings?.contactForm?.nameLabel || "Name")}</span>
                      <input
                        type="text" maxLength={120} required
                        value={activeHumanHandoffOverlay.name}
                        onChange={(event) => activeHumanHandoffOverlay.onNameChange(event.target.value)}
                        placeholder={t("Your name")}
                        autoComplete="name"
                      />
                    </label>
                    {flow.showEmail && (                    <label className="widget-handoff-field">
                      <span>{t(settings?.contactForm?.emailLabel || "Email")}</span>
                      <input
                        type="email" required={flow.requireEmail} maxLength={120}
                        value={activeHumanHandoffOverlay.email}
                        onChange={(event) => activeHumanHandoffOverlay.onEmailChange(event.target.value)}
                        placeholder="you@example.com"
                        autoComplete="email"
                      />
                    </label>)}
                    {flow.showPhone && (                    <label className="widget-handoff-field">
                      <span>{t(settings?.contactForm?.phoneLabel || "Phone")}</span>
                      <input
                        type="tel" required={flow.requirePhone} maxLength={120}
                        value={activeHumanHandoffOverlay.phone}
                        onChange={(event) => activeHumanHandoffOverlay.onPhoneChange(event.target.value)}
                        placeholder="+47 123 45 678"
                        autoComplete="tel"
                      />
                    </label>)}
                  </fieldset>
                  <div className="widget-handoff-actions">
                    <button
                      type="button"
                      className="widget-handoff-submit"
                      onClick={activeHumanHandoffOverlay.onSubmit}
                      disabled={!activeHumanHandoffOverlay.message.trim() || Boolean(validateWidgetContact(flow, activeHumanHandoffOverlay)) || Boolean(activeHumanHandoffOverlay.submitting)}
                    >
                      {activeHumanHandoffOverlay.submitting ? t('Sending...') : t(settings?.contactForm?.submitLabel || 'Start conversation')}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
            <FeedbackFormOverlay
              translate={t} title={flow.reviewTitle} description={flow.reviewDescription}
              design={settings?.reviewPage?.design} icon={pageIcon}
              submitLabel={settings?.reviewPage?.submitLabel} placeholder={settings?.reviewPage?.placeholder}
              open={Boolean(activeFeedbackOverlay.open)} rating={activeFeedbackOverlay.rating || 0}
              text={activeFeedbackOverlay.text || ''} submitting={activeFeedbackOverlay.submitting}
              onRatingChange={activeFeedbackOverlay.onRatingChange} onTextChange={activeFeedbackOverlay.onTextChange}
              onSubmit={activeFeedbackOverlay.onSubmit} onClose={activeFeedbackOverlay.onClose}
            />
            </div>
            {placement === 'bottom-tabs' && navigation}
            <div className={`${footerClasses} ${formPageOpen || activePortalPanel === 'tasks' ? 'widget-form-footer' : ''} ${flashSection === 'footer' ? 'preview-section-flash' : ''}`.trim()}>
            {!formPageOpen && activePortalPanel !== 'tasks' && (<>
              <div className="chat-footer-row">
                <label className="widget-composer-field">
                  <textarea
                    id={`${widgetId}-message`}
                    aria-label={t("Your message", "Meldingen din")}
                    name="widget-message-input"
                    ref={inputRef}
                    placeholder={footerStyle.showPlaceholder ? t(activePortalPanel === 'support' ? 'Write a message for human support...' : 'Write a message…') : ''}
                    readOnly={disableSend}
                    value={inputValue}
                    enterKeyHint="send"
                    onChange={(e) => setInputValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault()
                        handleSend()
                      }
                    }}
                    disabled={disableInput}
                    rows={1}
                  />
                </label>

                {footerStyle.showSendButton && (
                  useLiquidGlassControls ? (
                    <WebGLLiquidGlassSendButton
                      type="button"
                      radius={14}
                      width={52}
                      height={52}
                      onClick={() => handleSend()}
                      disabled={disableInput || disableSend || internalIsReplying || !inputValue.trim()}
                      aria-label={t("Send message")}
                    >
                      {renderWidgetIcon(effectiveAssistantIcons.sendIcon, { 'aria-hidden': true }) || <FiSend />}
                    </WebGLLiquidGlassSendButton>
                  ) : (
                    <button type="button" onPointerDown={(event) => event.preventDefault()} onClick={() => handleSend()} disabled={disableInput || disableSend || internalIsReplying || !inputValue.trim()} aria-label={t("Send message")}>
                      {renderWidgetIcon(effectiveAssistantIcons.sendIcon, { 'aria-hidden': true }) || <FiSend />}
                    </button>
                  )
                )}
              </div>
            </>)}

            {translationError && <div className="widget-translation-notice" role="status"><span>{t('Could not translate this content.')}</span><button type="button" className="widget-translation-retry" onClick={retryTranslation}>{t('Try again')}</button></div>}
            {translationLoading && <span role="status" className="widget-translation-status">{t("Loading...", "Laster...")}</span>}
            {visibleErrorMessage && <div className="widget-inline-error" role="alert">{t(visibleErrorMessage)}</div>}
            </div>
            {showVintraBranding && <div className="widget-vintra-credit" translate="no">Made by <a href={siteConfig.publicUrl} target="_blank" rel="noopener noreferrer">VintraNordic</a></div>}
            </div>
          </div>

          {showStartCard && <aside className="widget-start-card"><button type="button" className="widget-start-card-close" aria-label={t("Close", "Lukk")} onClick={() => setStartCardDismissed(true)}>&times;</button><button type="button" className="widget-start-card-message" onClick={() => setIsChatOpen(true)}>{t(startCard!.text)}<strong>{title}</strong></button></aside>}
          <div
            ref={launcherRef}
            className={`widget-icon launcher-custom ${bubbleStyle.launcherPreset === 'mascot' ? 'widget-icon--mascot' : ''} ${bubbleClasses} ${bubbleStyle.iconChoice === 'orb' ? 'widget-icon--orb' : ''} ${bubbleStyle.iconChoice === 'orb' && orbPhase === 'reply' ? 'widget-icon--orb-replying' : ''} ${bubbleStyle.iconChoice === 'orb' && orbPhase === 'inactive' ? 'widget-icon--orb-idle' : ''} ${highlightedSection === 'bubble' ? 'preview-section-highlight' : ''} ${flashSection === 'bubble' ? 'preview-section-flash' : ''}`}
            onPointerEnter={() => {
              if (bubbleStyle.iconChoice === 'orb' && orbSettings.hoverEnabled) {
                setInternalIsOrbHovered(true)
              }
            }}
            onPointerLeave={() => {
              if (bubbleStyle.iconChoice === 'orb' && orbSettings.hoverEnabled) {
                setInternalIsOrbHovered(false)
              }
            }}
            onClick={() => setIsChatOpen((prev) => !prev)}
            role="button"
            aria-label={isChatOpen ? (t("Close chat", "Lukk chatten")) : (t("Open chat", "Åpne chatten"))}
            aria-expanded={isChatOpen}
            aria-controls={`${widgetId}-chat`}
            onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setIsChatOpen((prev) => !prev); if (!isChatOpen) window.requestAnimationFrame(() => inputRef.current?.focus()) } }}
            tabIndex={0}
          >
            <span dangerouslySetInnerHTML={{ __html: createLauncherArtwork(bubbleStyle.borderType, bubbleStyle.shape) }} />
            <span className="widget-icon-inner" aria-hidden="true">
              {bubbleStyle.launcherPreset === 'mascot' ? <><span className="widget-mascot">{safeMascotUrl(bubbleStyle.mascotUrl) ? <img src={safeMascotUrl(bubbleStyle.mascotUrl)} alt="" /> : <VintraHost expression="happy" />}</span><span className="widget-launcher-label">{bubbleStyle.launcherLabel || t('Chat with us', 'Snakk med oss')}</span></> : null}
              {bubbleStyle.launcherPreset !== 'mascot' && bubbleStyle.iconChoice !== 'orb' && effectiveAssistantIcons.launcherIcon ? (
                renderWidgetIcon(effectiveAssistantIcons.launcherIcon, { 'aria-hidden': true })
              ) : null}
              {bubbleStyle.launcherPreset !== 'mascot' && !effectiveAssistantIcons.launcherIcon && bubbleStyle.iconChoice === 'chat' && <FiMessageCircle />}
              {bubbleStyle.launcherPreset !== 'mascot' && !effectiveAssistantIcons.launcherIcon && bubbleStyle.iconChoice === 'phone' && <FiPhone />}
              {bubbleStyle.launcherPreset !== 'mascot' && !effectiveAssistantIcons.launcherIcon && bubbleStyle.iconChoice === 'cpu' && <FiCpu />}
              {bubbleStyle.launcherPreset !== 'mascot' && !effectiveAssistantIcons.launcherIcon && bubbleStyle.iconChoice === 'message' && <FiMessageSquare />}
              {bubbleStyle.launcherPreset !== 'mascot' && !effectiveAssistantIcons.launcherIcon && bubbleStyle.iconChoice === 'support' && <FiLifeBuoy />}
              {bubbleStyle.launcherPreset !== 'mascot' && bubbleStyle.iconChoice === 'orb' && (
                <>
                  <span className={`widget-orb-avatar widget-icon--orb-mode-${orbPhase === 'hover' ? 'color-shift' : orbPhase === 'reply' ? 'pulse' : 'spin'}`}><OrbIcon /></span>
                  {glyphs.length > 0 && <span className={`widget-orb-overlay widget-orb-overlay--glyph widget-orb-overlay--${orbPhase}`}>{glyphs[glyphIndex % glyphs.length]}</span>}
                </>
              )}
              {bubbleStyle.showStatus && <span className="status-dot" />}
            </span>
          </div>
        </div>
      </div>
    </div>
  )

  if (mobileViewport && isChatOpen) return createPortal(previewContent, document.body)

  if (variant === 'embedded') {
    return previewContent
  }

  return (
    <div className={`widget-preview-shell preview-shell-${previewMode}`}>
      <div ref={previewFitRef} className="widget-preview-fit" style={{ height: 760 * previewScale }}>
        <div className="widget-preview-canvas" style={{ width: previewMode === 'mobile' ? 390 : 528, height: 760, transform: `scale(${previewScale})` }}>
          {previewContent}
        </div>
      </div>
      {typeof total === 'number' ? (
        <div className="widget-preview-total">
          <p className="widget-preview-total-label">{pricingText.subscriptionTotal}</p>
          <h3 className="widget-preview-total-price">
            {formattedTotal}
            <span>/{billingPeriod}</span>
          </h3>
          <div className="widget-preview-total-meta">
            <span>{plan ? plan.charAt(0).toUpperCase() + plan.slice(1) : pricingText.plan}</span>
            <span>{billingCycle === 'yearly' ? pricingText.year : pricingText.month}</span>
          </div>
        </div>
      ) : null}
    </div>
  )
}
