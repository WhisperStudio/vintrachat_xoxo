import { cloudflareSettings } from '@/lib/cloudflare-models.mjs'
import { NextRequest, NextResponse } from 'next/server'
import { FieldValue } from 'firebase-admin/firestore'
import { adminDb } from '@/lib/firebase-admin'
import { requireVintraAdmin, VintraAdminAuthError } from '@/lib/vintra-admin.server'

const VALID_PLANS = new Set(['free', 'pro', 'business'])

function toIso(value: any) {
  if (!value) return null
  if (typeof value?.toDate === 'function') return value.toDate().toISOString()
  if (value instanceof Date) return value.toISOString()
  return new Date(value).toISOString()
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ businessId: string }> }
) {
  try {
    await requireVintraAdmin(req)
    const { businessId } = await params
    const businessRef = adminDb.collection('businesses').doc(businessId)
    const snap = await businessRef.get()

    if (!snap.exists) {
      return NextResponse.json({ error: 'Business not found' }, { status: 404 })
    }

    const data = snap.data() || {}
    const [usersSnap, chatsSnap] = await Promise.all([
      businessRef.collection('users').get(),
      businessRef.collection('supportChats').orderBy('updatedAt', 'desc').limit(10).get(),
    ])
    const widgetsSnap = await businessRef.collection('chatWidgets').orderBy('updatedAt', 'desc').get()

    return NextResponse.json({
      business: {
        id: snap.id,
        name: String(data.name || ''),
        email: String(data.email || ''),
        ownerId: String(data.ownerId || ''),
        widgetKey: String(data.chatWidgetKey || ''),
        widgetConfig: data.chatWidgetConfig || null,
        assistantConfig: data.chatAssistantConfig ? { ...data.chatAssistantConfig, ...cloudflareSettings(data.chatAssistantConfig.model) } : null,
        analytics: data.chatAnalytics || null,
        categories: Array.isArray(data.supportTaskCategories) ? data.supportTaskCategories : [],
        widgets: widgetsSnap.docs.map((docSnap) => {
          const widget = docSnap.data()
          return {
            id: docSnap.id,
            widgetKey: String(widget.widgetKey || docSnap.id),
            name: String(widget.name || 'Chat Widget'),
            isDefault: Boolean(widget.isDefault),
            assistantConfig: widget.assistantConfig ? { ...widget.assistantConfig, ...cloudflareSettings(widget.assistantConfig.model) } : null,
            updatedAt: toIso(widget.updatedAt),
            createdAt: toIso(widget.createdAt),
          }
        }),
        updatedAt: toIso(data.updatedAt),
        createdAt: toIso(data.createdAt),
      },
      users: usersSnap.docs.map((docSnap) => {
        const user = docSnap.data()
        return {
          id: docSnap.id,
          email: String(user.email || ''),
          displayName: user.displayName || null,
          role: user.role || 'user',
          status: user.status || 'active',
          createdAt: toIso(user.createdAt),
          updatedAt: toIso(user.updatedAt),
          lastLogin: toIso(user.lastLogin),
        }
      }),
      chats: chatsSnap.docs.map((docSnap) => {
        const chat = docSnap.data()
        return {
          id: docSnap.id,
          sessionId: String(chat.sessionId || docSnap.id),
          status: String(chat.status || 'needs-human'),
          preview: String(chat.preview || ''),
          visitorName: chat.visitorName || null,
          countryCode: chat.countryCode || null,
          updatedAt: toIso(chat.updatedAt),
          createdAt: toIso(chat.createdAt),
        }
      }),
    })
  } catch (error) {
    if (error instanceof VintraAdminAuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }

    console.error('Vintra admin business GET error:', error)
    return NextResponse.json({ error: 'Failed to load business' }, { status: 500 })
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ businessId: string }> }
) {
  try {
    await requireVintraAdmin(req)
    const { businessId } = await params
    const body = await req.json()
    const businessRef = adminDb.collection('businesses').doc(businessId)
    const snap = await businessRef.get()

    if (!snap.exists) {
      return NextResponse.json({ error: 'Business not found' }, { status: 404 })
    }

    const updates: Record<string, unknown> = {}

    if (typeof body.name === 'string') updates.name = body.name.trim()
    if (typeof body.email === 'string') updates.email = body.email.trim().toLowerCase()
    const nextPlan = typeof body.plan === 'string' ? body.plan.trim().toLowerCase() : ''
    if (nextPlan) {
      if (!VALID_PLANS.has(nextPlan)) {
        return NextResponse.json(
          { error: 'Invalid plan. Use free, pro, or business.' },
          { status: 400 }
        )
      }

      updates['chatWidgetConfig.plan'] = nextPlan
    }
    if (body.assistantConfig) {
      const assistant = body.assistantConfig
      if (typeof assistant.enabled === 'boolean') {
        updates['chatAssistantConfig.enabled'] = assistant.enabled
      }
      if (typeof assistant.model === 'string') {
        updates['chatAssistantConfig.model'] = cloudflareSettings(assistant.model).model
        updates['chatAssistantConfig.provider'] = 'cloudflare'
      }
      if (typeof assistant.systemPrompt === 'string') {
        updates['chatAssistantConfig.systemPrompt'] = assistant.systemPrompt
      }
      if (typeof assistant.businessContext === 'string') {
        updates['chatAssistantConfig.businessContext'] = assistant.businessContext
      }
      if (typeof assistant.restrictions === 'string') {
        updates['chatAssistantConfig.restrictions'] = assistant.restrictions
      }
      if (Array.isArray(assistant.supportTriggerKeywords)) {
        updates['chatAssistantConfig.supportTriggerKeywords'] = assistant.supportTriggerKeywords
          .map((value: string) => String(value).trim())
          .filter(Boolean)
      }
      if (typeof assistant.handoffMessage === 'string') {
        updates['chatAssistantConfig.handoffMessage'] = assistant.handoffMessage
      }
      if (typeof assistant.faqSuggestionsEnabled === 'boolean') {
        updates['chatAssistantConfig.faqSuggestionsEnabled'] = assistant.faqSuggestionsEnabled
      }
      if (Array.isArray(assistant.faqSuggestions)) {
        updates['chatAssistantConfig.faqSuggestions'] = assistant.faqSuggestions
          .map((value: string) => String(value).trim())
          .filter(Boolean)
      }
      if (typeof assistant.conversationCardsEnabled === 'boolean') {
        updates['chatAssistantConfig.conversationCardsEnabled'] = assistant.conversationCardsEnabled
      }
      if (typeof assistant.conversationCardsLimit === 'number' && Number.isFinite(assistant.conversationCardsLimit)) {
        updates['chatAssistantConfig.conversationCardsLimit'] = Math.max(1, Math.min(12, Math.floor(assistant.conversationCardsLimit)))
      }
      if (Array.isArray(assistant.conversationCards)) {
        updates['chatAssistantConfig.conversationCards'] = assistant.conversationCards
          .map((card: any) => ({
            id: String(card?.id || '').trim(),
            title: String(card?.title || '').trim(),
            description: String(card?.description || '').trim(),
            options: Array.isArray(card?.options)
              ? card.options
                  .map((option: any) => ({
                    label: String(option?.label || '').trim(),
                    prompt: String(option?.prompt || '').trim(),
                    description: String(option?.description || '').trim(),
                  }))
                  .filter((option: { label: string; prompt: string }) => option.label || option.prompt)
              : [],
          }))
          .filter((card: { title: string; description: string; options: unknown[] }) => card.title || card.description || card.options.length > 0)
      }
      if (typeof assistant.startLanguage === 'string') {
        updates['chatAssistantConfig.startLanguage'] = assistant.startLanguage.trim()
      }
      if (typeof assistant.replyInUserLanguage === 'boolean') {
        updates['chatAssistantConfig.replyInUserLanguage'] = assistant.replyInUserLanguage
      }
      if (typeof assistant.responseStyle === 'string') {
        updates['chatAssistantConfig.responseStyle'] = assistant.responseStyle
      }
      if (typeof assistant.extraInstructions === 'string') {
        updates['chatAssistantConfig.extraInstructions'] = assistant.extraInstructions
      }
      if (typeof assistant.forceSelectedModelOnly === 'boolean') {
        updates['chatAssistantConfig.forceSelectedModelOnly'] = assistant.forceSelectedModelOnly
      }
      if (assistant.widgetIcons && typeof assistant.widgetIcons === 'object') {
        updates['chatAssistantConfig.widgetIcons'] = {
          avatarIcon: typeof assistant.widgetIcons.avatarIcon === 'string' ? assistant.widgetIcons.avatarIcon.trim() : '',
          heroIcon: typeof assistant.widgetIcons.heroIcon === 'string' ? assistant.widgetIcons.heroIcon.trim() : '',
          aiIcon: typeof assistant.widgetIcons.aiIcon === 'string' ? assistant.widgetIcons.aiIcon.trim() : '',
          supportIcon: typeof assistant.widgetIcons.supportIcon === 'string' ? assistant.widgetIcons.supportIcon.trim() : '',
          userIcon: typeof assistant.widgetIcons.userIcon === 'string' ? assistant.widgetIcons.userIcon.trim() : '',
        }
      }
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: 'No updates provided' }, { status: 400 })
    }

    updates.updatedAt = FieldValue.serverTimestamp()

    const batch = adminDb.batch()
    batch.update(businessRef, updates)

    const modelUpdates: Record<string, unknown> = {}
    for (const field of ['provider', 'model', 'forceSelectedModelOnly']) {
      const key = `chatAssistantConfig.${field}`
      if (key in updates) modelUpdates[`assistantConfig.${field}`] = updates[key]
    }
    if (nextPlan || Object.keys(modelUpdates).length) {
      const widgetsSnap = await businessRef.collection('chatWidgets').get()
      widgetsSnap.docs.forEach((widgetDoc) => {
        batch.update(widgetDoc.ref, {
          ...(nextPlan ? { 'config.plan': nextPlan } : {}),
          ...(widgetDoc.data().assistantConfig ? modelUpdates : {}),
          updatedAt: FieldValue.serverTimestamp(),
        })
      })
    }

    await batch.commit()

    return NextResponse.json({ success: true })
  } catch (error) {
    if (error instanceof VintraAdminAuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }

    console.error('Vintra admin business PATCH error:', error)
    return NextResponse.json({ error: 'Failed to update business' }, { status: 500 })
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ businessId: string }> }
) {
  try {
    await requireVintraAdmin(req)
    const { businessId } = await params
    const body = await req.json().catch(() => ({}))

    if (body.confirm !== true) {
      return NextResponse.json({ error: 'Business deletion requires confirmation' }, { status: 400 })
    }

    const businessRef = adminDb.collection('businesses').doc(businessId)
    const snap = await businessRef.get()

    if (!snap.exists) {
      return NextResponse.json({ error: 'Business not found' }, { status: 404 })
    }

    // Delete every subcollection, including nested documents, without a single
    // write batch's size limit. Keep the parent until cleanup succeeds so a
    // failed operation can be retried from the admin page.
    const collections = await businessRef.listCollections()
    for (const collection of collections) {
      await adminDb.recursiveDelete(collection)
    }
    await businessRef.delete()

    return NextResponse.json({ success: true })
  } catch (error) {
    if (error instanceof VintraAdminAuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }

    console.error('Vintra admin business DELETE error:', error)
    return NextResponse.json({ error: 'Failed to delete business' }, { status: 500 })
  }
}
