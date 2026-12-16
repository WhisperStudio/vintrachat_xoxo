import { FieldValue } from 'firebase-admin/firestore'
import { createHash } from 'node:crypto'
import { cloudflareSettings } from './cloudflare-models.mjs'
import { audit, checkId, checkInstruction, OperationError } from './vintra-operations.mjs'

const textFields = ['systemPrompt', 'businessContext', 'restrictions', 'handoffMessage', 'responseStyle', 'extraInstructions']
const facts = ['offerings', 'pricing', 'openingHours', 'contactInfo']
const switches = ['enabled', 'replyInUserLanguage', 'forceSelectedModelOnly', 'faqSuggestionsEnabled']
const lists = ['supportTriggerKeywords', 'faqSuggestions']
const invalid = () => { throw new OperationError(400, 'Kontroller feltene i oppsettet.') }

function settings(data, widget) {
  const source = widget?.assistantConfig || data.chatAssistantConfig || {}
  const assistant = { ...cloudflareSettings(source.model) }
  for (const key of textFields) assistant[key] = typeof source[key] === 'string' ? source[key] : ''
  for (const key of switches) assistant[key] = Boolean(source[key] ?? ['replyInUserLanguage', 'faqSuggestionsEnabled'].includes(key))
  for (const key of lists) assistant[key] = Array.isArray(source[key]) ? source[key].filter(v => typeof v === 'string') : []
  assistant.setupCompleted = source.setupCompleted !== false
  assistant.knowledgeBase = Object.fromEntries(facts.map(key => [key, String(source.knowledgeBase?.[key] || '')]))
  const profile = { name: data.name || '', email: data.email || '', plan: data.chatWidgetConfig?.plan || 'free' }
  const revision = createHash('sha256').update(JSON.stringify([profile, assistant, data.chatWidgetKey, data.activeChatWidgetKey])).digest('hex')
  return { ...profile, revision, assistant }
}

export async function readSetup(db, businessId) {
  checkId(businessId)
  const business = db.collection('businesses').doc(businessId)
  const snap = await business.get()
  if (!snap.exists) throw new OperationError(404, 'Fant ikke bedriften.')
  const data = snap.data()
  const docs = await business.collection('chatWidgets').get()
  const widgets = docs.docs.map(doc => ({
    id: doc.id, label: String(doc.data().name || doc.id), ...settings(data, doc.data()),
  }))
  if (!widgets.length || (data.chatWidgetKey && !widgets.some(w => w.id === data.chatWidgetKey))) {
    widgets.push({ id: data.chatWidgetKey || '', label: 'Hovedchat', ...settings(data) })
  }
  const activeId = widgets.find(w => w.id === data.activeChatWidgetKey)?.id || data.chatWidgetKey || widgets[0].id
  return { businessId, activeId, widgets, deleting: !!data.deletionPending, billed: !!data.billing?.subscriptionId }
}

function filterAssistant(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid()
  const changes = {}
  for (const [key, value] of Object.entries(input)) {
    if (key === 'model' && typeof value === 'string' && cloudflareSettings(value).model === value)
      Object.assign(changes, cloudflareSettings(value))
    else if (key === 'setupCompleted' && value === true) changes.setupCompleted = true
    else if (key === 'knowledgeBase' && value && typeof value === 'object' && !Array.isArray(value)) {
      const items = Object.entries(value)
      if (!items.length || items.some(([name, text]) => !facts.includes(name) || typeof text !== 'string' || text.length > 12000)) invalid()
      changes.knowledgeBase = value
    }
    else if (textFields.includes(key) && typeof value === 'string' && value.length <= 30000) changes[key] = value
    else if (switches.includes(key) && typeof value === 'boolean') changes[key] = value
    else if (lists.includes(key) && Array.isArray(value) && value.length <= 100 && value.every(v => typeof v === 'string' && v.length <= 1000))
      changes[key] = value.map(v => v.trim()).filter(Boolean)
    else invalid()
  }
  return changes
}

export async function saveSetup(db, actor, businessId, body) {
  checkId(businessId)
  checkInstruction(body)
  if (body.widgetId !== '') checkId(body.widgetId)
  const changes = filterAssistant(body.assistantConfig)
  const profile = {}
  if ('name' in body) {
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 180) invalid()
    profile.name = body.name.trim()
  }
  if ('email' in body) {
    if (typeof body.email !== 'string' || body.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) invalid()
    profile.email = body.email.trim().toLowerCase()
  }
  if ('plan' in body) {
    if (!['free', 'pro', 'business'].includes(body.plan)) invalid()
    profile['chatWidgetConfig.plan'] = body.plan
  }
  const keys = Object.keys(changes)
  const fields = [...Object.keys(profile), ...keys]
  if (!fields.length) invalid()
  const business = db.collection('businesses').doc(businessId)
  await db.runTransaction(async tx => {
    const parent = await tx.get(business)
    if (!parent.exists) throw new OperationError(404, 'Fant ikke bedriften.')
    const data = parent.data()
    if (data.deletionPending) throw new OperationError(409, 'Sletting pågår.')
    if (body.plan && data.billing?.subscriptionId) throw new OperationError(409, 'Planen administreres i Stripe.')
    const docs = (await tx.get(business.collection('chatWidgets'))).docs
    const target = docs.find(doc => doc.id === body.widgetId)
    if ((!target && body.widgetId !== (data.chatWidgetKey || '')) ||
        settings(data, target?.data()).revision !== body.revision)
      throw new OperationError(409, 'Oppsettet er endret. Last inn på nytt før du lagrer.')
    const updatedAt = FieldValue.serverTimestamp()
    const syncParent = !target || body.widgetId === (data.activeChatWidgetKey || data.chatWidgetKey)
    const previous = target?.data().assistantConfig || data.chatAssistantConfig || {}
    const next = { ...previous, ...changes }
    if (changes.knowledgeBase) {
      next.knowledgeBase = { websiteUrls: [], keyFAQs: [], uploadedDocuments: [], ...previous.knowledgeBase, ...changes.knowledgeBase }
    }
    if (changes.setupCompleted && !next.businessContext?.trim() && !facts.some(k => next.knowledgeBase?.[k]?.trim()))
      throw new OperationError(400, 'Legg inn godkjent bedriftsinformasjon før du fullfører oppsettet.')
    for (const doc of docs) {
      const update = {}
      if (body.plan) update['config.plan'] = body.plan
      if (keys.length && doc.id === body.widgetId) update.assistantConfig = next
      // Preserve the old fallback for siblings that inherited the parent config.
      else if (keys.length && syncParent && !doc.data().assistantConfig) update.assistantConfig = data.chatAssistantConfig || {}
      if (Object.keys(update).length) tx.update(doc.ref, { ...update, updatedAt })
    }
    tx.update(business, { ...profile, ...(keys.length && syncParent ? { chatAssistantConfig: next } : {}), updatedAt })
    audit(tx, business, actor, body, 'setup.updated', fields)
  })
  return { success: true }
}
