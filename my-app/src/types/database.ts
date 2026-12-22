import type { WidgetFontId } from '@/lib/widget-fonts'
export interface WidgetPageDesign {
  icon?: string; background?: string; textColor?: string; accentColor?: string; fieldBackground?: string; borderColor?: string; borderStyle?: 'none' | 'solid' | 'dashed' | 'double'; radius?: number; spacing?: number; fontSize?: number; buttonRadius?: number;
}

// User role types
export type UserRole = 'admin' | 'manager' | 'support' | 'viewer' | 'user';

// Bedrift (Business) - inneholder bedriftsinformasjon og chatWidget config
export interface Business {
  id: string;
  name: string;
  email: string;
  ownerId: string;
  chatWidgetKey: string;
  activeChatWidgetKey?: string;
  createdAt: Date;
  updatedAt: Date;
  
  // Chat Widget spesifikt
  chatWidgetConfig?: ChatWidgetConfig;
  chatWidgets?: ChatWidgetRecord[];
  chatAssistantConfig?: ChatAssistantConfig;
  manualPlan?: 'pro' | 'business';
  billing?: {
    subscriptionId: string;
    status: string;
    plan: 'free' | 'pro' | 'business';
    cycle: 'monthly' | 'yearly';
    currentPeriodEnd: number;
    cancelAtPeriodEnd: boolean;
  };
  chatAnalytics?: ChatAnalytics;
  supportTaskCategories?: SupportTaskCategory[];
  onboarding?: BusinessOnboardingState;
}

export interface BusinessOnboardingState {
  initialChoice?: 'none' | 'chat' | 'support' | 'tickets';
  choiceCompletedAt?: Date | null;
  widgetSetupCompletedAt?: Date | null;
  tutorialCompletedAt?: Date | null;
}

export type AssistantStrictness = 'sales' | 'balanced' | 'support';

export interface AssistantBusinessProfile {
  businessName: string;
  industry: string;
  shortDescription: string;
  toneOfVoice: string;
  language: string;
  multilingual: boolean;
  mainGoal: string;
  fallbackContact: string;
}

export interface AssistantKnowledgeDocument {
  name: string;
  type: string;
  status?: 'pending' | 'ready' | 'error';
  url?: string;
  text?: string;
}

export interface AssistantKnowledgeBase {
  offerings?: string;
  notOffered?: string;
  pricing?: string;
  trialInfo?: string;
  bookingInfo?: string;
  policies?: string;
  websiteUrls: string[];
  uploadedDocuments: AssistantKnowledgeDocument[];
  manualNotes: string;
  openingHours: string;
  contactInfo: string;
  addresses: string;
  keyFAQs: string[];
}

export interface AssistantConversationOption {
  label: string;
  prompt: string;
  description?: string;
}

export interface AssistantConversationCard {
  id: string;
  title: string;
  description: string;
  icon?: string;
  image?: string;
  options: AssistantConversationOption[];
}

export interface AssistantIntegrationSettings {
  replyToQuestions: boolean;
  collectLeads: boolean;
  bookMeetings: boolean;
  routeToPages: boolean;
  createSupportTickets: boolean;
  fetchOrderStatus: boolean;
  handoffToHuman: boolean;
}

export interface AssistantWidgetIcons {
  avatarIcon?: string;
  heroIcon?: string;
  aiIcon?: string;
  supportIcon?: string;
  userIcon?: string;
}

export interface ChatWidgetInterfaceIcons {
  launcherIcon?: string;
  avatarIcon?: string;
  heroIcon?: string;
  closeIcon?: string;
  backIcon?: string;
  sendIcon?: string;
  aiIcon?: string;
  supportIcon?: string;
  userIcon?: string;
}

export interface ChatWidgetVisibilityRules {
  showOnPaths?: string[];
  hideOnPaths?: string[];
}

export type WidgetLanguage = 'no' | 'en' | 'sv' | 'da' | 'de' | 'fi' | 'is';
export interface WidgetLocalization {
  enabled: boolean;
  defaultLanguage: WidgetLanguage;
  allowedLanguages: WidgetLanguage[];
}
export interface ChatAssistantConfig {
  studio?: { version: 1; added: string[]; configured: string[]; designReviewed: string[] };
  setupCompleted?: boolean;
  localization?: WidgetLocalization;
  startCard?: { enabled: boolean; text: string };
  contactSharing?: { enabled: boolean; allowOnUncertainty?: boolean };
  enabled: boolean;
  provider: 'cloudflare';
  model: string;
  strictContextOnly: boolean;
  strictness?: AssistantStrictness;
  systemPrompt: string;
  businessContext: string;
  businessProfile?: AssistantBusinessProfile;
  knowledgeBase?: AssistantKnowledgeBase;
  integrations?: AssistantIntegrationSettings;
  restrictions: string;
  supportTriggerKeywords: string[];
  humanSupportEnabled: boolean;
  handoffMessage: string;
  faqSuggestionsEnabled: boolean;
  faqSuggestions: string[];
  conversationCardsEnabled: boolean;
  conversationCardsLimit: number;
  conversationCards: AssistantConversationCard[];
  widgetIcons?: AssistantWidgetIcons;
  startLanguage: string;
  replyInUserLanguage: boolean;
  responseStyle: string;
  extraInstructions: string;
  forceSelectedModelOnly: boolean;
}

export interface ChatAnalytics {
  totalSessions: number;
  totalMessages: number;
  aiOnlySessions: number;
  supportRequests: number;
  savedSupportChats: number;
  dailyConversationCounts?: Record<string, number>;
  dailyStats?: Record<
    string,
    {
      totalMessages: number;
      totalSessions: number;
      supportRequests: number;
      savedSupportChats: number;
      countryCounts?: Record<string, number>;
      hours?: Record<string, number>;
    }
  >;
  countryCounts?: Record<string, number>;
  modelUsage?: Record<string, number>;
  timeline?: ChatAnalyticsEvent[];
  lastChatAt?: Date;
}

export type BubbleIconChoice = 'chat' | 'phone' | 'cpu' | 'message' | 'support' | 'orb';
export interface OrbStyleConfig {
  hoverEnabled: boolean;
  hoverGlyph: string;
  replyEnabled: boolean;
  replyGlyphs: string;
  inactiveEnabled: boolean;
  inactiveGlyphs: string;
  inactivityMinMinutes: number;
  inactivityMaxMinutes: number;
}

export interface ChatAnalyticsEvent {
  id: string;
  kind:
    | 'session-start'
    | 'visitor-message'
    | 'assistant-reply'
    | 'support-request'
    | 'support-message'
    | 'support-open'
    | 'support-returned';
  sessionId: string;
  widgetKey?: string;
  countryCode?: string;
  createdAt: Date;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: Date;
}

export interface AiChatLog {
  id: string;
  businessId: string;
  sessionId: string;
  widgetKey?: string;
  countryCode?: string;
  pageTitle?: string;
  pageUrl?: string;
  visitorName?: string;
  preview: string;
  messageCount: number;
  messages: AiChatMessage[];
  createdAt: Date;
  updatedAt: Date;
}

export interface SupportChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'support' | 'system';
  text: string;
  attachments?: SupportChatAttachment[];
  createdAt: Date;
}

export interface SupportChatAttachment {
  id: string;
  kind: 'image' | 'file';
  name: string;
  url: string;
  storagePath: string;
  contentType?: string;
  size?: number;
}

export interface SupportChatSession {
  id: string;
  businessId: string;
  widgetKey: string;
  sessionId: string;
  status: 'needs-human' | 'open' | 'ai-active' | 'closed';
  source: 'widget';
  preview: string;
  pageTitle?: string;
  pageUrl?: string;
  visitorName?: string;
  visitorEmail?: string;
  visitorPhone?: string;
  countryCode?: string;
  createdAt: Date;
  updatedAt: Date;
  supportRequestedAt?: Date;
  supportTypingAt?: Date;
  supportTypingBy?: string;
  visitorTypingAt?: Date;
  visitorTypingBy?: string;
  messageCount: number;
  messages: SupportChatMessage[];
}

export type SupportTaskPriority = 'low' | 'medium' | 'high' | 'critical';
export type SupportTaskStatus = 'backlog' | 'open' | 'in-progress' | 'review' | 'blocked' | 'done';

export interface SupportTaskComment {
  id: string;
  text: string;
  createdAt: Date;
  createdBy: string;
  createdByName?: string;
}

export interface SupportTaskCategory {
  id: string;
  name: string;
  default: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type WidgetTicket = {
  id: string
  title: string
  description: string
  status: string
  createdAt: string
  canReply: boolean
  replies: { id: string; text: string; role: 'visitor' | 'support'; createdAt: string }[]
}

export type WidgetTicketSubmission = { requestId: string; description: string } & (
  | { taskId: string }
  | { title: string; visitorName: string; visitorEmail: string; visitorPhone: string }
)

export interface SupportTask {
  id: string;
  businessId: string;
  widgetKey?: string;
  chatId?: string;
  sessionId?: string;
  visitorName?: string;
  visitorEmail?: string;
  visitorPhone?: string;
  title: string;
  description: string;
  categoryId: string;
  categoryName: string;
  priority: SupportTaskPriority;
  status: SupportTaskStatus;
  createdAt: Date;
  updatedAt: Date;
  createdBy?: string;
  chatMessages?: SupportChatMessage[];
  chatPreview?: string;
  chatPageTitle?: string;
  chatPageUrl?: string;
  chatCountryCode?: string;
  comments?: SupportTaskComment[];
  publicReplies?: { id: string; text: string; role: 'visitor' | 'support'; createdAt: Date }[];
}

export interface BusinessFeedback {
  seenAt?: Date;
  seenBy?: string;
  id: string;
  businessId: string;
  sessionId?: string;
  widgetKey?: string;
  visitorName?: string;
  rating: number;
  text: string;
  pageTitle?: string;
  pageUrl?: string;
  countryCode?: string;
  source: 'widget';
  createdAt: Date;
}

export type VintraFeedbackCategory = 'review' | 'comment' | 'bug' | 'feature' | 'irritation' | 'other';

export interface VintraFeedback {
  id: string;
  category: VintraFeedbackCategory;
  message: string;
  rating?: number;
  severity?: number;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  businessId?: string;
  source?: 'admin';
  seenAt?: string;
  seenBy?: string;
  userId: string;
  userName?: string;
  userEmail?: string;
  createdAt: string;
}

// Chat Widget config
export interface ChatWidgetConfig {
  // Plan and billing
  plan: 'free' | 'pro' | 'business';
  billingCycle: 'monthly' | 'yearly';
  
  // Color theme (only this affects colors)
  colorTheme:
    | 'modern'
    | 'chilling'
    | 'corporate'
    | 'luxury'
    | 'pink-blast'
    | 'red-velvet'
    | 'deep-blue'
    | 'banana-bonanza';

  // Visual effects layered on top of the selected theme
  appearance?: {
    openAnimation?: 'none' | 'fade' | 'slide' | 'pop' | 'bounce'
    sentAnimation?: 'none' | 'fade' | 'slide' | 'pop' | 'bounce'
    receivedAnimation?: 'none' | 'fade' | 'slide' | 'pop' | 'bounce'
    glassLookEnabled?: boolean;
  };
  
  // Position (affects widget placement)
  position: 'bottom-right' | 'bottom-left';

  // Interface icons (does not affect starter card icons)
  widgetIcons?: ChatWidgetInterfaceIcons;
  visibility?: ChatWidgetVisibilityRules;
  
  // Design options (affects shapes, shadows, borders, elements)
  bubbleStyle: {
    launcherPreset?: 'icon' | 'mascot';
    mascotUrl?: string;
    launcherLabel?: string;
    showStatus: boolean;
    iconChoice: BubbleIconChoice;
    borderType: 'none' | 'solid' | 'rounded' | 'shadow' | 'dashed' | 'double' | 'wavy'
    shape?: 'circle' | 'rounded-square' | 'square' | 'triangle' | 'diamond';
    shadowType: 'none' | 'light' | 'medium' | 'heavy';
    animationType: 'none' | 'bounce' | 'fade' | 'slide';
    sizeType: 'small' | 'medium' | 'large';
    orbStyle?: OrbStyleConfig;
  };
  
  headerStyle: {
    borderLine?: 'none' | 'solid' | 'dashed' | 'double' | 'wavy'
    showStatus: boolean;
    showCloseButton: boolean;
    borderType: 'none' | 'solid' | 'rounded' | 'shadow';
    cornerStyle?: 'rounded' | 'square';
    showBorder?: boolean;
    shadowType: 'none' | 'light' | 'medium' | 'heavy';
    showAvatar: boolean;
    showTitle: boolean;
  };
  
  bodyStyle: {
    fontFamily?: WidgetFontId
    messageCornerStyle?: 'rounded' | 'square'
    messageBorderLine?: 'none' | 'solid' | 'dashed' | 'double' | 'wavy'
    borderLine?: 'none' | 'solid' | 'dashed' | 'double' | 'wavy'
    cornerStyle?: 'rounded' | 'square'
    borderType: 'none' | 'solid' | 'rounded' | 'shadow';
    shadowType: 'none' | 'light' | 'medium' | 'heavy';
    messageStyle: 'bubble' | 'flat' | 'card';
    showTimestamps: boolean;
    showReadReceipts: boolean;
    showConversationCards: boolean;
    conversationCardsLayout: 'grid' | 'list' | 'stack';
    conversationCardsStyle: 'modern' | 'minimal' | 'bubble' | 'image' | 'chips';
  };
  
  footerStyle: {
    borderLine?: 'none' | 'solid' | 'dashed' | 'double' | 'wavy'
    showSendButton: boolean;
    borderType: 'none' | 'solid' | 'rounded' | 'shadow';
    cornerStyle?: 'rounded' | 'square';
    showBorder?: boolean;
    shadowType: 'none' | 'light' | 'medium' | 'heavy';
    inputStyle: 'flat' | 'rounded' | 'outlined';
    showPlaceholder: boolean;
  };
  
  // Custom branding
  customBranding: {
    title?: string;
    description?: string;
    logo?: string;
    logoStyle?: {
      zoom: number;
      focusX: number;
      focusY: number;
    };
  };
  
  // Advanced settings
  settings: {
    autoOpen: boolean;
    delayMs: number;
    channelPlacement?: 'top-tabs' | 'bottom-tabs' | 'menu';
    channelDisplay?: 'text' | 'icons';
    tasksEnabled?: boolean;
    reviewsEnabled?: boolean;
    contactForm?: {
      design?: WidgetPageDesign; submitLabel?: string; nameLabel?: string; emailLabel?: string; phoneLabel?: string; title?: string; description?: string; showEmail?: boolean; showPhone?: boolean;
      requireEmail?: boolean; requirePhone?: boolean; style?: 'comfortable' | 'compact';
    };
    reviewPage?: { design?: WidgetPageDesign; submitLabel?: string; placeholder?: string; title?: string; description?: string; autoAsk?: boolean; showHeaderButton?: boolean };
    ticket?: {
      mode?: 'off' | 'on-demand' | 'always'; allowVisitorCreation?: boolean; showTabAlways?: boolean;
      showTeamTasksToVisitors?: boolean;
      design?: WidgetPageDesign; chatsLabel?: string; ticketsLabel?: string; submitLabel?: string; title?: string; description?: string; layout?: 'cards' | 'compact';
    };
  };

  // Security settings
  allowedDomains: string[];
}

export interface ChatWidgetRecord {
  id: string;
  widgetKey: string;
  name: string;
  config: ChatWidgetConfig;
  assistantConfig?: ChatAssistantConfig;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}

// User - under businesses/{id}/users/{userId}
export interface BusinessUser {
  id: string; // Firebase UID
  email: string;
  displayName?: string;
  photoURL?: string;
  businessId: string; // 🔥 viktig for auth context
  role: UserRole;
  status: 'active' | 'inactive';
  createdAt: Date;
  updatedAt: Date;
  lastLogin?: Date;
  supportPresence?: {
    available: boolean;
    lastSeenAt?: Date;
  };
}

// Pending user - før accept invite
export interface PendingUser {
  id: string; // Firebase UID
  email: string;
  displayName?: string;
  createdAt: Date;
}

// Auth response type
export interface AuthResponse {
  success: boolean;
  message: string;
  user?: BusinessUser;
  redirectTo?: string;
}

// Invitation - under businesses/{id}/invitations/{id}
export interface Invitation {
  id: string;
  email: string;
  role: UserRole;
  createdBy: string;
  status: 'pending' | 'accepted' | 'expired';
  expiresAt: Date;
  createdAt: Date;
  usedAt?: Date;
}

export interface BusinessInvitation extends Invitation {
  businessId: string;
  businessName?: string;
}

// Pending auth - midlertidig token for email verification
export interface PendingAuth {
  id: string; // Firebase UID
  email: string;
  displayName?: string;
  token: string;
  createdAt: Date;
}
