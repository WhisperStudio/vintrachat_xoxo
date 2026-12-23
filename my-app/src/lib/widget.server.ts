import { normalizeConversationCards } from '@/lib/conversation-cards'
import { adminDb } from '@/lib/firebase-admin'
import type {
  ChatAnalytics,
  ChatAssistantConfig,
  ChatWidgetConfig,
} from '@/types/database'
import { getEffectiveBusinessPlan, getPlanLimits, sanitizeChatWidgetConfigForPlan } from '@/lib/subscription'
import { paidPlan } from '@/lib/billing/catalog.mjs'

const launcherIconChoiceMap: Record<string, string> = {
  chat: 'FiMessageCircle',
  phone: 'FiPhone',
  cpu: 'FiCpu',
  message: 'FiMessageSquare',
  support: 'FiLifeBuoy',
}

function buildDefaultWidgetConfig(businessName = 'Chat Widget'): ChatWidgetConfig {
  return {
    plan: 'free',
    billingCycle: 'monthly',
    colorTheme: 'modern',
    appearance: {
      glassLookEnabled: false,
    },
    position: 'bottom-right',
    bubbleStyle: {
      showStatus: true,
      iconChoice: 'chat',
      borderType: 'rounded',
      shadowType: 'medium',
      animationType: 'fade',
      sizeType: 'medium',
      orbStyle: {
        hoverEnabled: true,
        hoverGlyph: 'A',
        replyEnabled: false,
        replyGlyphs: '',
        inactiveEnabled: false,
        inactiveGlyphs: '',
        inactivityMinMinutes: 2,
        inactivityMaxMinutes: 4,
      },
    },
    headerStyle: {
      showStatus: true,
      showCloseButton: true,
      borderType: 'rounded',
      cornerStyle: 'rounded',
      showBorder: true,
      shadowType: 'light',
      showAvatar: true,
      showTitle: true,
    },
    bodyStyle: {
      borderType: 'none',
      shadowType: 'none',
      messageStyle: 'bubble',
      showTimestamps: true,
      showReadReceipts: false,
      showConversationCards: true,
      conversationCardsLayout: 'grid',
      conversationCardsStyle: 'modern',
    },
    footerStyle: {
      showSendButton: true,
      borderType: 'none',
      cornerStyle: 'rounded',
      showBorder: false,
      shadowType: 'none',
      inputStyle: 'rounded',
      showPlaceholder: true,
    },
    customBranding: {
      title: businessName,
      description: 'Usually replies in a few minutes',
      logoStyle: {
        zoom: 100,
        focusX: 50,
        focusY: 50,
      },
    },
    widgetIcons: {
      launcherIcon: 'FiMessageCircle',
      avatarIcon: 'FiMessageCircle',
      heroIcon: 'FiMessageCircle',
      closeIcon: 'FiX',
      backIcon: 'FiArrowLeft',
      sendIcon: 'FiSend',
      aiIcon: 'FiCpu',
      supportIcon: 'FiLifeBuoy',
      userIcon: 'FiUser',
    },
    visibility: {
      showOnPaths: [],
      hideOnPaths: [],
    },
    settings: {
      autoOpen: false,
      delayMs: 3000,
      tasksEnabled: false,
      reviewsEnabled: false,
    },
    allowedDomains: [],
  }
}

export function mergeWidgetConfig(
  config: Partial<ChatWidgetConfig> | undefined,
  businessName: string,
  enforcedPlan?: ChatWidgetConfig['plan']
): ChatWidgetConfig {
  const defaults = buildDefaultWidgetConfig(businessName)

  if (!config) return sanitizeChatWidgetConfigForPlan(defaults, enforcedPlan || defaults.plan)

  const mergedConfig: ChatWidgetConfig = {
    ...defaults,
    ...config,
    plan: enforcedPlan || config.plan || defaults.plan,
    allowedDomains: Array.isArray(config.allowedDomains)
      ? config.allowedDomains
      : defaults.allowedDomains,
    appearance: {
      ...defaults.appearance,
      ...(config.appearance || {}),
    },
    bubbleStyle: {
      ...defaults.bubbleStyle,
      ...(config.bubbleStyle || {}),
      orbStyle: {
        hoverEnabled: config.bubbleStyle?.orbStyle?.hoverEnabled ?? defaults.bubbleStyle.orbStyle!.hoverEnabled,
        hoverGlyph: config.bubbleStyle?.orbStyle?.hoverGlyph ?? defaults.bubbleStyle.orbStyle!.hoverGlyph,
        replyEnabled: config.bubbleStyle?.orbStyle?.replyEnabled ?? defaults.bubbleStyle.orbStyle!.replyEnabled,
        replyGlyphs: config.bubbleStyle?.orbStyle?.replyGlyphs ?? defaults.bubbleStyle.orbStyle!.replyGlyphs,
        inactiveEnabled: config.bubbleStyle?.orbStyle?.inactiveEnabled ?? defaults.bubbleStyle.orbStyle!.inactiveEnabled,
        inactiveGlyphs: config.bubbleStyle?.orbStyle?.inactiveGlyphs ?? defaults.bubbleStyle.orbStyle!.inactiveGlyphs,
        inactivityMinMinutes:
          config.bubbleStyle?.orbStyle?.inactivityMinMinutes ?? defaults.bubbleStyle.orbStyle!.inactivityMinMinutes,
        inactivityMaxMinutes:
          config.bubbleStyle?.orbStyle?.inactivityMaxMinutes ?? defaults.bubbleStyle.orbStyle!.inactivityMaxMinutes,
      },
    },
    headerStyle: {
      ...defaults.headerStyle,
      ...(config.headerStyle || {}),
    },
    bodyStyle: {
      ...defaults.bodyStyle,
      ...(config.bodyStyle || {}),
    },
    footerStyle: {
      ...defaults.footerStyle,
      ...(config.footerStyle || {}),
    },
    customBranding: {
      ...defaults.customBranding,
      ...(config.customBranding || {}),
      logoStyle: {
        zoom: config.customBranding?.logoStyle?.zoom ?? defaults.customBranding.logoStyle!.zoom,
        focusX: config.customBranding?.logoStyle?.focusX ?? defaults.customBranding.logoStyle!.focusX,
        focusY: config.customBranding?.logoStyle?.focusY ?? defaults.customBranding.logoStyle!.focusY,
      },
    },
    settings: {
      ...defaults.settings,
      ...(config.settings || {}),
    },
    widgetIcons: {
      ...(defaults.widgetIcons || {}),
      ...(config.widgetIcons || {}),
      launcherIcon:
        config.widgetIcons?.launcherIcon ||
        launcherIconChoiceMap[String(config.bubbleStyle?.iconChoice || '')] ||
        defaults.widgetIcons?.launcherIcon,
    },
    visibility: {
      showOnPaths: Array.isArray(config.visibility?.showOnPaths)
        ? config.visibility?.showOnPaths.filter(Boolean)
        : defaults.visibility?.showOnPaths || [],
      hideOnPaths: Array.isArray(config.visibility?.hideOnPaths)
        ? config.visibility?.hideOnPaths.filter(Boolean)
        : defaults.visibility?.hideOnPaths || [],
    },
  }

  return sanitizeChatWidgetConfigForPlan(mergedConfig, enforcedPlan || mergedConfig.plan)
}

export interface WidgetBusinessRecord {
  id: string
  name: string
  chatWidgetKey: string
  chatWidgetName?: string
  chatWidgetConfig?: ChatWidgetConfig
  chatAssistantConfig?: ChatAssistantConfig
  chatAnalytics?: ChatAnalytics
  chatWidgetEmbedSecret?: string
}

export function toPublicWidgetConfig(config: ChatWidgetConfig | undefined | null): ChatWidgetConfig | null {
  if (!config) return null

  return {
    ...config,
    plan: 'free',
    billingCycle: 'monthly',
    allowedDomains: [],
  }
}

export function toPublicAssistantConfig(
  config: ChatAssistantConfig | undefined | null
): (Partial<Omit<ChatAssistantConfig, 'studio'>> & { studio?: { version: 1 } }) | null {
  if (!config) return null

  return {
    localization: config.localization,
    startCard: config.startCard,
    enabled: config.enabled,
    humanSupportEnabled: config.humanSupportEnabled,
    studio: config.studio?.version === 1 ? { version: 1 } : undefined,
    handoffMessage: config.handoffMessage,
    faqSuggestionsEnabled: config.faqSuggestionsEnabled,
    faqSuggestions: Array.isArray(config.faqSuggestions) ? config.faqSuggestions : [],
    conversationCardsEnabled: config.conversationCardsEnabled,
    conversationCardsLimit: config.conversationCardsLimit,
    conversationCards: normalizeConversationCards(config.conversationCards),
    widgetIcons: config.widgetIcons || {},
    startLanguage: config.startLanguage,
    replyInUserLanguage: config.replyInUserLanguage,
  }
}

export function publicWidgetPayload(business: WidgetBusinessRecord) {
  return {
    businessName: business.name,
    widgetKey: business.chatWidgetKey,
    // Public config hides billing details. Derive branding from the enforced plan before redaction.
    showVintraBranding: !paidPlan(business.chatWidgetConfig?.plan),
    widgetConfig: toPublicWidgetConfig(business.chatWidgetConfig),
    assistantEnabled: business.chatAssistantConfig?.enabled ?? true,
    assistantConfig: toPublicAssistantConfig(business.chatAssistantConfig),
  }
}

export async function getBusinessByWidgetKey(
  widgetKey: string
): Promise<WidgetBusinessRecord | null> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(widgetKey)) return null
  const widgets = await adminDb.collectionGroup('chatWidgets').where('widgetKey', '==', widgetKey).limit(1).get()
  const widgetDoc = widgets.docs[0]
  if (widgetDoc) {
      const businessRef = widgetDoc.ref.parent.parent!
      const businessSnap = await businessRef.get()
      if (!businessSnap.exists) return null
      const businessData = businessSnap.data() || {}
      if (businessData.deletionPending) return null
      const widgetData = widgetDoc.data() || {}
      const isDefaultWidget = Boolean(widgetData.isDefault)
      const enforcedPlan = getEffectiveBusinessPlan(
        {
          manualPlan: businessData.manualPlan, billing: businessData.billing,
          chatWidgetConfig: businessData.chatWidgetConfig,
          chatWidgets: [{
            id: widgetDoc.id,
            widgetKey: String(widgetData.widgetKey || widgetDoc.id),
            name: String(widgetData.name || 'Chat Widget'),
            config: widgetData.config,
            isDefault: isDefaultWidget,
            createdAt: new Date(),
            updatedAt: new Date(),
          }],
          activeChatWidgetKey: String(businessData.activeChatWidgetKey || businessData.chatWidgetKey || ''),
        },
        widgetData.config
      )

        const limit = getPlanLimits(enforcedPlan).maxWidgets
        const allWidgets = limit === null ? null : await businessRef.collection('chatWidgets').get()
        const primary = String(businessData.chatWidgetKey || '')
        const ordered = (allWidgets?.docs || []).sort((a, b) => {
          if (a.id === primary) return -1
          if (b.id === primary) return 1
          return (a.data().createdAt?.toMillis?.() || 0) - (b.data().createdAt?.toMillis?.() || 0) || a.id.localeCompare(b.id)
        })
        // A legacy primary is still served by the fallback below and occupies one slot.
        const legacyCount = primary && !ordered.some(w => w.id === primary) ? 1 : 0
        if (limit !== null && !ordered.slice(0, limit - legacyCount).some(w => w.id === widgetKey)) return null
        return {
          id: businessSnap.id,
          name: String(businessData.name || ''),
          chatWidgetKey: String(widgetData.widgetKey || widgetDoc.id),
          chatWidgetName: String(widgetData.name || 'Chat Widget'),
          chatWidgetConfig: mergeWidgetConfig(
            widgetData.config || businessData.chatWidgetConfig,
            String(businessData.name || widgetData.name || 'Chat Widget'),
            enforcedPlan
          ),
          chatAssistantConfig: sanitizeAssistantForPlan(widgetData.assistantConfig || businessData.chatAssistantConfig, enforcedPlan),
          chatAnalytics: businessData.chatAnalytics,
          chatWidgetEmbedSecret: businessData.chatWidgetEmbedSecret,
        }
    }

    // Legacy workspaces without a chatWidgets record still use an indexed lookup.
    const legacy = await adminDb.collection('businesses').where('chatWidgetKey', '==', widgetKey).limit(1).get()
    const businessSnap = legacy.docs[0]
    if (businessSnap) {
      const businessData = businessSnap.data() || {}
      if (businessData.deletionPending) return null
      const enforcedPlan = getEffectiveBusinessPlan(
        { manualPlan: businessData.manualPlan, billing: businessData.billing, chatWidgetConfig: businessData.chatWidgetConfig },
        businessData.chatWidgetConfig
      )

      return {
        id: businessSnap.id,
        name: String(businessData.name || ''),
        chatWidgetKey: String(businessData.chatWidgetKey || widgetKey),
        chatWidgetConfig: mergeWidgetConfig(
          businessData.chatWidgetConfig,
          String(businessData.name || 'Chat Widget'),
          enforcedPlan
        ),
        chatAssistantConfig: sanitizeAssistantForPlan(businessData.chatAssistantConfig, enforcedPlan),
        chatAnalytics: businessData.chatAnalytics,
        chatWidgetEmbedSecret: businessData.chatWidgetEmbedSecret,
      }
    }

  return null
}

function sanitizeAssistantForPlan(config: ChatAssistantConfig | undefined, plan: ChatWidgetConfig['plan']) {
  return config && plan === 'free' ? { ...config, widgetIcons: undefined } : config
}
