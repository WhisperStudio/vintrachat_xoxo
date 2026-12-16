import { cloudflareSettings } from '@/lib/cloudflare-models.mjs'
import { customerErrorMessage, reportCustomerError } from '@/lib/customer-errors'
import { createFreshStudioAssistant } from '@/lib/studio-modules.mjs'
import { accessRequest } from '@/lib/access-client';
import { auth, db } from "@/lib/firebase";

import {
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  User as FirebaseUser,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  type AuthError,
} from "firebase/auth";

import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  serverTimestamp,
  collection,
  getDocs,
  deleteDoc,
} from "firebase/firestore";

import {
  AuthResponse,
  UserRole,
  BusinessUser,
  ChatWidgetConfig,
  Business,
  ChatAssistantConfig,
  AssistantBusinessProfile,
  AssistantKnowledgeBase,
  AssistantIntegrationSettings,
  AssistantWidgetIcons,
  ChatAnalytics,
  ChatAnalyticsEvent,
  SupportTaskCategory,
  ChatWidgetRecord,
} from "@/types/database";
import { defaultConversationCards, normalizeConversationCards } from '@/lib/conversation-cards'
import { normalizeDailyStatsMap } from '@/lib/chat-analytics'
import {
  getEffectiveBusinessPlan,
  normalizeSubscriptionPlan,
  sanitizeBubbleStyleForPlan,
  sanitizeChatWidgetConfigForPlan,
  getPlanLimits,
  type SubscriptionPlan,
} from "@/lib/subscription";
import { normalizeEmail } from "@/lib/vintra-admin";
import { parseAllowedDomainsInput } from "@/lib/widget-security";

// ----------------------
// Google Auth
// ----------------------
const googleProvider = new GoogleAuthProvider();

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function stripUndefinedForFirestore<T>(value: T): T {
  if (value === undefined) return undefined as T

  if (Array.isArray(value)) {
    return value
      .map((item) => stripUndefinedForFirestore(item))
      .filter((item) => item !== undefined) as T
  }

  if (!isPlainObject(value)) return value

  return Object.fromEntries(
    Object.entries(value)
      .map(([key, item]) => [key, stripUndefinedForFirestore(item)] as const)
      .filter(([, item]) => item !== undefined)
  ) as T
}

export async function signInWithGoogle(): Promise<AuthResponse> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const firebaseUser = result.user;

    if (!firebaseUser.emailVerified) {
      await firebaseSignOut(auth);
      return { success: false, message: 'Verifiser emailen din først.' };
    }
    // AuthProvider alone loads membership and decides the workspace destination.
    return { success: true, message: 'Innlogging OK', redirectTo: '/admin' };
  } catch (error) {
    console.error(error);
    return { success: false, message: "Innlogging feilet" };
  }
}

// ----------------------
// Get business users
// ----------------------
export async function getBusinessUsers(businessId: string) {
  const ref = collection(db, `businesses/${businessId}/users`);
  const snap = await getDocs(ref);
  return snap.docs.map((d) => ({
    id: d.id,
    ...d.data(),
    createdAt: d.data().createdAt?.toDate?.() || new Date(),
    updatedAt: d.data().updatedAt?.toDate?.() || new Date(),
    lastLogin: d.data().lastLogin?.toDate?.() || undefined,
  }));
}

// ----------------------
// Update role
// ----------------------
export async function updateUserRole(
  businessId: string,
  userId: string,
  role: UserRole
) {
  await accessRequest('updateUserRole', { businessId, userId, role });
}

// ----------------------
// Logout
// ----------------------
export async function signOut() {
  await firebaseSignOut(auth);
}

// ----------------------
// Auth listener
// ----------------------
export function setupAuthListener(
  callback: (user: FirebaseUser | null) => void
) {
  return onAuthStateChanged(auth, callback);
}

// ----------------------
// Utils
// ----------------------
export function generateChatWidgetKey() {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 24);
}

const defaultSupportTaskCategories: SupportTaskCategory[] = [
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
}));

const launcherIconChoiceMap: Record<string, string> = {
  chat: 'FiMessageCircle',
  phone: 'FiPhone',
  cpu: 'FiCpu',
  message: 'FiMessageSquare',
  support: 'FiLifeBuoy',
}

function buildDefaultWidgetConfig(businessName: string): ChatWidgetConfig {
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
      description: 'Vi er her for å hjelpe deg!',
      logoStyle: { zoom: 100, focusX: 50, focusY: 50 },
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

function buildDefaultAssistantConfig(): ChatAssistantConfig {
  return createFreshStudioAssistant({
    enabled: true,
    ...cloudflareSettings(),
    strictContextOnly: true,
    strictness: 'balanced',
    systemPrompt:
      "You are a helpful customer service assistant for the business. Use approved business information, keep answers concise, and be honest about uncertainty.",
    businessContext: '',
    businessProfile: {
      businessName: '',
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
    restrictions:
      'Do not invent policies, prices, opening hours, or legal guarantees. Only answer from the provided business context when possible.',
    supportTriggerKeywords: [
      'support',
      'human',
      'person',
      'agent',
      'contact',
      'call me',
      'ring me',
      'email me',
    ],
    humanSupportEnabled: true,
    handoffMessage:
      'I can help with that. I will flag this conversation for human follow-up so the team can contact you.',
    faqSuggestionsEnabled: true,
    faqSuggestions: [
      'What are your opening hours?',
      'How do I contact support?',
      'What services do you offer?',
    ],
  conversationCardsEnabled: true,
  conversationCardsLimit: 4,
  conversationCards: defaultConversationCards,
  widgetIcons: {
    avatarIcon: 'FiMessageCircle',
    heroIcon: 'FiMessageCircle',
    aiIcon: 'FiCpu',
    supportIcon: 'FiLifeBuoy',
    userIcon: 'FiUser',
  },
  startLanguage: 'English',
    replyInUserLanguage: true,
    responseStyle: 'Friendly, clear, and concise',
    extraInstructions: 'Always keep answers short unless the user asks for more detail.',
    forceSelectedModelOnly: false,
  }) as ChatAssistantConfig
}

function mergeWidgetConfig(
  config: Partial<ChatWidgetConfig> | undefined,
  businessName: string
): ChatWidgetConfig {
  const defaults = buildDefaultWidgetConfig(businessName)

  if (!config) return defaults

  return {
    ...defaults,
    ...config,
    allowedDomains: parseAllowedDomainsInput(config.allowedDomains ?? defaults.allowedDomains),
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
}

function mergeAssistantConfig(
  base?: Partial<ChatAssistantConfig> | null,
  override?: Partial<ChatAssistantConfig> | null
): ChatAssistantConfig {
  const defaults = buildDefaultAssistantConfig()
  const baseConfig = base || {}
  const overrideConfig = override || {}

  return {
    ...defaults,
    ...baseConfig,
    ...overrideConfig,
    ...((base || override) && !baseConfig.studio && !overrideConfig.studio ? { studio: undefined } : {}),
    ...((base || override) && baseConfig.setupCompleted === undefined && overrideConfig.setupCompleted === undefined ? { setupCompleted: undefined } : {}),
    businessProfile: {
      ...(defaults.businessProfile || {}),
      ...(baseConfig.businessProfile || {}),
      ...(overrideConfig.businessProfile || {}),
    } as AssistantBusinessProfile,
    knowledgeBase: {
      ...(defaults.knowledgeBase || {}),
      ...(baseConfig.knowledgeBase || {}),
      ...(overrideConfig.knowledgeBase || {}),
    } as AssistantKnowledgeBase,
    integrations: {
      ...(defaults.integrations || {}),
      ...(baseConfig.integrations || {}),
      ...(overrideConfig.integrations || {}),
    } as AssistantIntegrationSettings,
    widgetIcons: {
      ...(defaults.widgetIcons || {}),
      ...(baseConfig.widgetIcons || {}),
      ...(overrideConfig.widgetIcons || {}),
    } as AssistantWidgetIcons,
    strictness:
      overrideConfig.strictness ||
      baseConfig.strictness ||
      defaults.strictness ||
      'balanced',
    supportTriggerKeywords:
      (overrideConfig.supportTriggerKeywords ||
        baseConfig.supportTriggerKeywords ||
        defaults.supportTriggerKeywords) as string[],
    faqSuggestions:
      (overrideConfig.faqSuggestions ||
        baseConfig.faqSuggestions ||
        defaults.faqSuggestions) as string[],
    conversationCards: normalizeConversationCards(
      overrideConfig.conversationCards ||
        baseConfig.conversationCards ||
        defaults.conversationCards
    ),
    enabled:
      overrideConfig.enabled ?? baseConfig.enabled ?? defaults.enabled,
    ...cloudflareSettings(overrideConfig.model || baseConfig.model),
    strictContextOnly:
      overrideConfig.strictContextOnly ?? baseConfig.strictContextOnly ?? defaults.strictContextOnly,
    systemPrompt:
      overrideConfig.systemPrompt || baseConfig.systemPrompt || defaults.systemPrompt,
    businessContext:
      overrideConfig.businessContext ?? baseConfig.businessContext ?? defaults.businessContext,
    restrictions:
      overrideConfig.restrictions || baseConfig.restrictions || defaults.restrictions,
    humanSupportEnabled:
      overrideConfig.humanSupportEnabled ?? baseConfig.humanSupportEnabled ?? defaults.humanSupportEnabled,
    handoffMessage:
      overrideConfig.handoffMessage || baseConfig.handoffMessage || defaults.handoffMessage,
    faqSuggestionsEnabled:
      overrideConfig.faqSuggestionsEnabled ?? baseConfig.faqSuggestionsEnabled ?? defaults.faqSuggestionsEnabled,
    conversationCardsEnabled:
      overrideConfig.conversationCardsEnabled ??
      baseConfig.conversationCardsEnabled ??
      defaults.conversationCardsEnabled,
    conversationCardsLimit:
      Number.isFinite(overrideConfig.conversationCardsLimit)
        ? Number(overrideConfig.conversationCardsLimit)
        : Number.isFinite(baseConfig.conversationCardsLimit)
          ? Number(baseConfig.conversationCardsLimit)
          : defaults.conversationCardsLimit,
    startLanguage:
      overrideConfig.startLanguage || baseConfig.startLanguage || defaults.startLanguage,
    replyInUserLanguage:
      overrideConfig.replyInUserLanguage ?? baseConfig.replyInUserLanguage ?? defaults.replyInUserLanguage,
    responseStyle:
      overrideConfig.responseStyle || baseConfig.responseStyle || defaults.responseStyle,
    extraInstructions:
      overrideConfig.extraInstructions || baseConfig.extraInstructions || defaults.extraInstructions,
    forceSelectedModelOnly:
      overrideConfig.forceSelectedModelOnly ?? baseConfig.forceSelectedModelOnly ?? defaults.forceSelectedModelOnly,
  }
}

function buildDefaultChatAnalytics(): ChatAnalytics {
  return {
    totalSessions: 0,
    totalMessages: 0,
    aiOnlySessions: 0,
    supportRequests: 0,
    savedSupportChats: 0,
    dailyConversationCounts: {},
    dailyStats: {},
    countryCounts: {},
    modelUsage: {},
    timeline: [],
  }
}

function mapWidgetRecord(docSnap: { id: string; data: () => any }): ChatWidgetRecord {
  const data = docSnap.data() || {}
  return {
    id: docSnap.id,
    widgetKey: String(data.widgetKey || docSnap.id),
    name: String(data.name || 'Chat Widget'),
    config: mergeWidgetConfig(
      data.config || data.chatWidgetConfig,
      String(data.name || 'Chat Widget')
    ),
    assistantConfig: data.assistantConfig as ChatAssistantConfig | undefined,
    isDefault: Boolean(data.isDefault),
    createdAt: data.createdAt?.toDate?.() || new Date(0),
    updatedAt: data.updatedAt?.toDate?.() || new Date(0),
  }
}

function sortChatWidgetsByCreation(widgets: ChatWidgetRecord[]) {
  return [...widgets].sort((left, right) => {
    const leftTime = left.createdAt?.getTime?.() || 0
    const rightTime = right.createdAt?.getTime?.() || 0

    if (leftTime !== rightTime) return leftTime - rightTime
    if (left.isDefault !== right.isDefault) return left.isDefault ? -1 : 1

    return left.name.localeCompare(right.name)
  })
}

// ----------------------
// SIGN UP (INGEN DB SAVE)
// ----------------------
export async function signUpWithEmail(
  email: string,
  password: string,
  displayName: string,
  accountType?: 'business' | 'user',
  businessName?: string,
  language: 'no' | 'en' = 'en'
) {
  try {
    const normalizedEmail = normalizeEmail(email)
    const normalizedAccountType = accountType || 'user';
    const normalizedBusinessName =
      normalizedAccountType === 'business' ? businessName?.trim() || undefined : undefined;

    const cred = await createUserWithEmailAndPassword(
      auth,
      normalizedEmail,
      password
    );

    const idToken = await cred.user.getIdToken();

    // ❗ IKKE lagre user i Firestore enda

    const verificationResponse = await fetch("/api/auth/send-verification-email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        displayName,
        accountType: normalizedAccountType,
        businessName: normalizedBusinessName,
        language,
      }),
    });

    const verificationPayload = await verificationResponse.json().catch(() => ({}));
    if (!verificationResponse.ok || verificationPayload?.success === false) {
      return {
        success: false,
        message: (reportCustomerError('verification-delivery', 'signup'), 'verification-delivery'),
      };
    }

    return {
      success: true,
      message: "Sjekk email for verifisering",
    };
  } catch (err: any) {
    return { success: false, message: (reportCustomerError(err, 'account-action'), err.code || 'unknown') };
  }
}

// ----------------------
// VERIFY EMAIL
// ----------------------
export async function verifyEmail(token: string) {
  const response = await fetch('/api/auth/verify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ token }),
  })

  const payload = await response.json().catch(() => ({}))

  return {
    success: response.ok && Boolean(payload?.success),
    message: payload?.message || 'Feil ved verifisering',
    businessId: typeof payload?.businessId === 'string' ? payload.businessId : undefined,
  }

}

// ----------------------
// SIGN IN
// ----------------------
export async function signInWithEmail(email: string, password: string, language: 'no' | 'en' = 'no') {
  const trimmedEmail = String(email || "").trim()
  const normalizedEmail = normalizeEmail(email)

  try {
    let cred

    try {
      cred = await signInWithEmailAndPassword(auth, trimmedEmail, password);
    } catch (firstErr: any) {
      const firstCode = String(firstErr?.code || "")

      if (
        normalizedEmail &&
        normalizedEmail !== trimmedEmail &&
        (
          firstCode === "auth/invalid-credential" ||
          firstCode === "auth/invalid-login-credentials" ||
          firstCode === "auth/user-not-found" ||
          firstCode === "auth/wrong-password"
        )
      ) {
        cred = await signInWithEmailAndPassword(auth, normalizedEmail, password);
      } else {
        throw firstErr
      }
    }

    await cred.user.reload();
    if (!cred.user.emailVerified) {
      return { success: true, message: '', redirectTo: `/auth/verify-email-sent?email=${encodeURIComponent(cred.user.email || email)}` };
    }

    return {
      success: true,
      message: "Innlogging OK",
      redirectTo: "/admin",
    };
  } catch (err: any) {
    reportCustomerError(err, 'login')
    return { success: false, message: customerErrorMessage(err, language) };
  }
}

// ----------------------
// REQUEST PASSWORD RESET
// ----------------------
export async function requestPasswordReset(email: string) {
  try {
    const response = await fetch("/api/auth/request-password-reset", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email }),
    });

    const data = await response.json();

    return {
      success: Boolean(response.ok && data.success),
      message: data.message,
    };
  } catch (err: any) {
    return { success: false, message: (reportCustomerError(err, 'account-action'), customerErrorMessage(err)) };
  }
}

// ----------------------
// RESET PASSWORD
// ----------------------
export async function resetPassword(token: string, newPassword: string) {
  try {
    const response = await fetch("/api/auth/reset-password", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ token, newPassword }),
    });

    const data = await response.json();

    return {
      success: Boolean(response.ok && data.success),
      message: data.message,
    };

  } catch (err: any) {
    return { success: false, message: (reportCustomerError(err, 'account-action'), customerErrorMessage(err)) };
  }
}

// ----------------------
// GET CURRENT USER (fra business)
// ----------------------
export async function getCurrentUser(firebaseUser: FirebaseUser): Promise<BusinessUser | null> {
  if (!firebaseUser.emailVerified) return null;
  const profiles = await accessRequest<Array<{ businessId: string; email: string; displayName: string; role: string }>>('listBusinesses');
  const profile = profiles[0];
  if (!profile) return null;
  return { id: firebaseUser.uid, ...profile, role: profile.role === 'owner' ? 'admin' : profile.role,
    status: 'active', createdAt: new Date(), updatedAt: new Date() } as BusinessUser;
}

// ----------------------
// GET BUSINESS INFO
// ----------------------
export async function getBusinessInfo(
  businessId: string
): Promise<Business | null> {
  const businessRef = doc(db, "businesses", businessId);
  const snap = await getDoc(businessRef);

  if (snap.exists()) {
    const data = snap.data();
    const widgetSnap = await getDocs(collection(db, `businesses/${businessId}/chatWidgets`))
      const widgets = sortChatWidgetsByCreation(widgetSnap.docs.map(mapWidgetRecord))
      const activeChatWidgetKey = String(data.activeChatWidgetKey || data.chatWidgetKey || widgets[0]?.widgetKey || '')
      const activeWidget =
        widgets.find((widget) => widget.widgetKey === activeChatWidgetKey) ||
        widgets[0] ||
        null
      const chatWidgetConfig = activeWidget?.config
        || (data.chatWidgetConfig ? mergeWidgetConfig(data.chatWidgetConfig, String(data.name || 'Chat Widget')) : undefined)
      const chatWidgetKey = activeWidget?.widgetKey || data.chatWidgetKey || ''
      const chatAssistantConfig = mergeAssistantConfig(data.chatAssistantConfig, activeWidget?.assistantConfig)
      const normalizedWidgets = widgets.map((widget) => ({
        ...widget,
        assistantConfig: mergeAssistantConfig(data.chatAssistantConfig, widget.assistantConfig),
      }))

      return {
      id: snap.id,
      name: data.name,
      email: data.email,
      ownerId: data.ownerId,
      chatWidgetKey,
      activeChatWidgetKey: chatWidgetKey || activeChatWidgetKey || undefined,
      createdAt: data.createdAt?.toDate() || new Date(),
      updatedAt: data.updatedAt?.toDate() || new Date(),
      chatWidgetConfig,
        chatWidgets: normalizedWidgets.length
          ? normalizedWidgets
          : chatWidgetConfig && chatWidgetKey
            ? [{
                id: chatWidgetKey || 'default-widget',
                widgetKey: chatWidgetKey || String(data.chatWidgetKey || 'default-widget'),
                name: 'Main widget',
                config: chatWidgetConfig,
                assistantConfig: chatAssistantConfig,
                isDefault: true,
                createdAt: data.createdAt?.toDate() || new Date(),
                updatedAt: data.updatedAt?.toDate() || new Date(),
              }]
            : [],
      chatAssistantConfig,
      chatAnalytics: data.chatAnalytics
        ? {
            ...data.chatAnalytics,
            dailyConversationCounts: data.chatAnalytics.dailyConversationCounts || {},
            dailyStats: normalizeDailyStatsMap(data.chatAnalytics.dailyStats || {}),
            countryCounts: data.chatAnalytics.countryCounts || {},
            modelUsage: data.chatAnalytics.modelUsage || {},
            timeline: Array.isArray(data.chatAnalytics.timeline)
              ? data.chatAnalytics.timeline.map((event: any) => ({
                  id: event.id || crypto.randomUUID(),
                  kind: event.kind,
                  sessionId: event.sessionId || '',
                  countryCode: event.countryCode || undefined,
                  createdAt: event.createdAt?.toDate?.() || new Date(event.createdAt || Date.now()),
                })) as ChatAnalyticsEvent[]
              : [],
            lastChatAt: data.chatAnalytics.lastChatAt?.toDate?.() || undefined,
          }
        : undefined,
      supportTaskCategories: Array.isArray(data.supportTaskCategories)
        ? data.supportTaskCategories.map((category: any) => ({
            id: category.id,
            name: category.name,
            default: Boolean(category.default),
            createdAt: category.createdAt?.toDate?.() || new Date(),
            updatedAt: category.updatedAt?.toDate?.() || new Date(),
          }))
        : [],
      manualPlan: data.manualPlan,
      billing: data.billing,
      onboarding: data.onboarding
        ? {
            initialChoice: data.onboarding.initialChoice,
            choiceCompletedAt: data.onboarding.choiceCompletedAt?.toDate?.() || data.onboarding.choiceCompletedAt || null,
            widgetSetupCompletedAt:
              data.onboarding.widgetSetupCompletedAt?.toDate?.() || data.onboarding.widgetSetupCompletedAt || null,
            tutorialCompletedAt:
              data.onboarding.tutorialCompletedAt?.toDate?.() || data.onboarding.tutorialCompletedAt || null,
          }
        : undefined,
    };
  }

  return null;
}

// ----------------------
// UPDATE CHAT WIDGET CONFIG
// ----------------------
export async function updateChatWidgetConfig(
  businessId: string,
  config: Partial<ChatWidgetConfig>,
  widgetKey?: string
) {
  try {
    const businessRef = doc(db, "businesses", businessId);
    const existingSnap = await getDoc(businessRef);
    const existingData = existingSnap.exists() ? existingSnap.data() || {} : {};
    const existingConfig = (existingData.chatWidgetConfig || {}) as Partial<ChatWidgetConfig>;
    const targetWidgetKey = String(
      widgetKey || existingData.activeChatWidgetKey || existingData.chatWidgetKey || generateChatWidgetKey()
    )
    const widgetRef = doc(db, `businesses/${businessId}/chatWidgets/${targetWidgetKey}`)
    const widgetSnap = await getDoc(widgetRef)
    const widgetData = widgetSnap.exists() ? widgetSnap.data() || {} : {}
    const baseConfig = (widgetData.config || existingConfig || {}) as Partial<ChatWidgetConfig>
    const plan = normalizeSubscriptionPlan(
      getEffectiveBusinessPlan(
          {
            manualPlan: existingData.manualPlan,
            billing: existingData.billing,
            chatWidgetConfig: existingConfig as ChatWidgetConfig | undefined,
            chatWidgets: widgetSnap.exists()
              ? [{
                  id: targetWidgetKey,
                  widgetKey: targetWidgetKey,
                  name: String(widgetData.name || 'Chat Widget'),
                  config: baseConfig as ChatWidgetConfig,
                  isDefault: Boolean(widgetData.isDefault),
                  createdAt: new Date(),
                  updatedAt: new Date(),
                }]
              : undefined,
            activeChatWidgetKey: String(existingData.activeChatWidgetKey || existingData.chatWidgetKey || ''),
          },
          baseConfig
        )
    )
    const allowedDomains =
      config?.allowedDomains !== undefined
        ? parseAllowedDomainsInput(config.allowedDomains)
        : parseAllowedDomainsInput(baseConfig.allowedDomains)
    const mergedConfig = sanitizeChatWidgetConfigForPlan({
      ...baseConfig,
      ...config,
      plan,
      billingCycle: existingConfig.billingCycle || 'monthly',
      allowedDomains,
      bubbleStyle: config?.bubbleStyle
        ? sanitizeBubbleStyleForPlan(config.bubbleStyle, plan)
        : baseConfig.bubbleStyle,
    }, plan)

    const widgetDocPayload = stripUndefinedForFirestore({
      widgetKey: targetWidgetKey,
      name: String(widgetData.name || config?.customBranding?.title || existingData.name || 'Chat Widget'),
      config: mergedConfig,
      isDefault: Boolean(widgetData.isDefault || targetWidgetKey === existingData.chatWidgetKey || targetWidgetKey === existingData.activeChatWidgetKey),
      createdAt: widgetData.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    })

    await setDoc(widgetRef, widgetDocPayload, { merge: true })

    if (!widgetKey || targetWidgetKey === existingData.chatWidgetKey || targetWidgetKey === existingData.activeChatWidgetKey) {
      await updateDoc(businessRef, stripUndefinedForFirestore({
        chatWidgetKey: targetWidgetKey,
        activeChatWidgetKey: targetWidgetKey,
        chatWidgetConfig: mergedConfig,
        updatedAt: serverTimestamp(),
      }))
    } else {
      await updateDoc(businessRef, {
        updatedAt: serverTimestamp(),
      })
    }

    return { success: true, message: "Widget config oppdatert", widgetKey: targetWidgetKey };
  } catch (err: any) {
    return { success: false, message: (reportCustomerError(err, 'account-action'), customerErrorMessage(err)) };
  }
}

export async function listChatWidgets(businessId: string) {
  const businessRef = doc(db, 'businesses', businessId)
  const businessSnap = await getDoc(businessRef)
  const businessData = businessSnap.exists() ? businessSnap.data() || {} : {}
  const widgetSnap = await getDocs(collection(db, `businesses/${businessId}/chatWidgets`))
  const widgets = sortChatWidgetsByCreation(widgetSnap.docs.map(mapWidgetRecord))

  if (widgets.length > 0) {
    return widgets
  }

  const legacyConfig = businessData.chatWidgetConfig as Partial<ChatWidgetConfig> | undefined
  if (!legacyConfig || !(businessData.chatWidgetKey || businessData.activeChatWidgetKey)) return []

  const legacyWidgetKey = String(businessData.chatWidgetKey || businessData.activeChatWidgetKey || 'main-widget')
  return [{
    id: legacyWidgetKey,
    widgetKey: legacyWidgetKey,
    name: 'Main widget',
    config: mergeWidgetConfig(legacyConfig, String(businessData.name || 'Chat Widget')),
    assistantConfig: businessData.chatAssistantConfig as ChatAssistantConfig | undefined,
    isDefault: true,
    createdAt: businessData.createdAt?.toDate?.() || new Date(),
    updatedAt: businessData.updatedAt?.toDate?.() || new Date(),
  }]
}

export async function createChatWidget(
  businessId: string,
  name?: string,
  templateWidgetKey?: string,
  assistantConfigOverride?: Partial<ChatAssistantConfig>,
  startupPreset?: string
): Promise<{ success: boolean; message: string; widgetKey?: string }> {
  try {
    const user = auth.currentUser
    if (!user) return { success: false, message: 'Logg inn først.' }
    const response = await fetch('/api/widgets', { method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
      body: JSON.stringify({ businessId, name, templateWidgetKey, assistantConfigOverride, startupPreset }) })
    const result = await response.json()
    return response.ok ? result as { success: boolean; widgetKey: string; message: string }
      : { success: false, message: result.error || 'Kunne ikke opprette widget.' }
  } catch { return { success: false, message: 'Kunne ikke opprette widget. Prøv igjen.' } }

}

export async function setActiveChatWidget(
  businessId: string,
  widgetKey: string
) {
  const businessRef = doc(db, 'businesses', businessId)
  const widgetRef = doc(db, `businesses/${businessId}/chatWidgets/${widgetKey}`)
  const widgetSnap = await getDoc(widgetRef)

  if (!widgetSnap.exists()) {
    return { success: false, message: 'Widget not found' }
  }

  const widgetData = widgetSnap.data() || {}

  await updateDoc(businessRef, stripUndefinedForFirestore({
    chatWidgetKey: widgetKey,
    activeChatWidgetKey: widgetKey,
    chatWidgetConfig: widgetData.config || null,
    chatAssistantConfig: widgetData.assistantConfig || null,
    updatedAt: serverTimestamp(),
  }))

  return { success: true, message: 'Active widget updated' }
}

export async function deleteChatWidget(
  businessId: string,
  widgetKey: string
) {
  const businessRef = doc(db, 'businesses', businessId)
  const widgetRef = doc(db, `businesses/${businessId}/chatWidgets/${widgetKey}`)
  const businessSnap = await getDoc(businessRef)
  const widgetSnap = await getDoc(widgetRef)

  if (!businessSnap.exists() || !widgetSnap.exists()) {
    return { success: false, message: 'Widget not found' }
  }

  const widgets = await listChatWidgets(businessId)

  await deleteDoc(widgetRef)

  const remainingWidgets = widgets.filter((widget) => widget.widgetKey !== widgetKey)
  const nextActive = remainingWidgets[0]
  if (nextActive) {
    await updateDoc(businessRef, {
      chatWidgetKey: nextActive.widgetKey,
      activeChatWidgetKey: nextActive.widgetKey,
      chatWidgetConfig: nextActive.config,
      chatAssistantConfig: nextActive.assistantConfig || null,
      updatedAt: serverTimestamp(),
    })
  } else {
    await updateDoc(businessRef, {
      chatWidgetKey: '',
      activeChatWidgetKey: '',
      chatWidgetConfig: businessSnap.data()?.chatWidgetConfig || { plan: 'free', billingCycle: 'monthly' },
      chatAssistantConfig: null,
      updatedAt: serverTimestamp(),
    })
  }

  return { success: true, message: 'Widget deleted' }
}

export async function updateChatAssistantConfig(
  businessId: string,
  config: Partial<ChatAssistantConfig>,
  widgetKey?: string
) {
  try {
    const token = auth.currentUser ? await auth.currentUser.getIdToken() : ''
    if (!token) {
      return { success: false, message: 'You must be signed in to save AI settings' }
    }

    const response = await fetch('/api/chatwidget/update', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        businessId,
        widgetKey,
        assistantConfig: mergeAssistantConfig(undefined, config),
      }),
    })

    const data = await response.json().catch(() => ({}))
    if (!response.ok || !data?.success) {
      return {
        success: false,
        message: data?.error || 'Failed to update AI config',
      }
    }

    return { success: true, message: 'AI config oppdatert' }
  } catch (err: any) {
    return { success: false, message: (reportCustomerError(err, 'account-action'), customerErrorMessage(err)) };
  }
}
