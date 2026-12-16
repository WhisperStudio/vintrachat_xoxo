import { FieldValue } from 'firebase-admin/firestore'
import { createHash, randomUUID } from 'node:crypto'
import { cloudflareSettings } from './cloudflare-models.mjs'
import { basePlan, effectivePlan, PLANS } from './billing/catalog.mjs'
import { applyTeamLimit } from './billing/service.mjs'
import { checkId, OperationError } from './vintra-operations.mjs'

export function canSupport(data, actor) {
  const grant = data.vintraSupport
  return Boolean(!data.deletionPending && data.ownerId && (actor?.uid === data.ownerId ||
    (grant?.enabled === true && grant.ownerId === data.ownerId)))
}

function event(tx, ref, actor, action, fields = [], widgetId = '') {
  tx.create(ref.collection('_adminActions').doc(), {
    actorId: actor.uid, action, fields, widgetId, createdAt: FieldValue.serverTimestamp(),
  })
}

export async function ownerAccess(db, actor, businessId, change) {
  checkId(businessId)
  if (!actor?.uid || !actor.email_verified) throw new OperationError(403, 'Bekreft e-postadressen først.')
  const ref = db.collection('businesses').doc(businessId)
  return db.runTransaction(async tx => {
    const [parent, member] = await tx.getAll(ref, ref.collection('users').doc(actor.uid))
    const data = parent.data()
    if (!data || data.deletionPending || data.ownerId !== actor.uid || member.data()?.status === 'disabled')
      throw new OperationError(403, 'Bare bedriftseieren kan endre fullmakten.')
    const current = data.vintraSupport
    const revision = current?.revision || ''
    if (change === undefined) return { enabled: current?.enabled === true && current.ownerId === actor.uid, revision }
    if (typeof change?.enabled !== 'boolean') invalid()
    if (change.revision !== revision) throw new OperationError(409, 'Tilgangen ble endret. Last inn på nytt.')
    const grant = { enabled: change.enabled, revision: randomUUID() }
    tx.update(ref, { vintraSupport: { ...grant, ownerId: actor.uid, changedAt: FieldValue.serverTimestamp() } })
    event(tx, ref, actor, grant.enabled ? 'support.granted' : 'support.revoked')
    return grant
  })
}

function planInfo(data) {
  const paid = data.billing?.subscriptionId ? basePlan(data) : 'free'
  const plan = effectivePlan(data)
  return { plan, paid, manual: data.manualPlan || (!data.billing?.subscriptionId && plan !== 'free' ? plan : null),
    planRevision: createHash('sha256').update(JSON.stringify([plan, paid, data.manualPlan, data.billing?.subscriptionId])).digest('hex') }
}

export async function changePlan(db, actor, businessId, body) {
  checkId(businessId)
  if (!['free', 'pro', 'business'].includes(body?.plan) || body.confirm !== true) invalid()
  const ref = db.collection('businesses').doc(businessId)
  return db.runTransaction(async tx => {
    const parent = await tx.get(ref)
    const data = parent.data()
    if (!data || data.deletionPending) throw new OperationError(409, 'Bedriften er utilgjengelig.')
    const { paid, planRevision, plan } = planInfo(data)
    if (body.planRevision !== planRevision) throw new OperationError(409, 'Planen er endret. Last inn på nytt.')
    if (PLANS[body.plan].members < PLANS[paid].members) throw new OperationError(409, 'Kunden har et betalt abonnement som må endres i Stripe.')
    const widgets = await tx.get(ref.collection('chatWidgets'))
    const members = await tx.get(ref.collection('users'))
    const manual = body.plan !== paid ? body.plan : null
    tx.update(ref, { manualPlan: manual || FieldValue.delete(), 'chatWidgetConfig.plan': body.plan, updatedAt: FieldValue.serverTimestamp() })
    for (const widget of widgets.docs) tx.update(widget.ref, { 'config.plan': body.plan })
    applyTeamLimit(tx, members.docs, data.ownerId, body.plan)
    event(tx, ref, actor, 'plan.changed', [plan, body.plan])
    return { success: true, plan: body.plan }
  })
}

function ensureAccess(data, actor) {
  if (!canSupport(data, actor)) throw new OperationError(403, 'Kunden må gi Vintra fullmakt i Innstillinger.')
}

const textFields = ['systemPrompt', 'businessContext', 'restrictions', 'handoffMessage', 'responseStyle', 'extraInstructions']
const facts = ['offerings', 'pricing', 'openingHours', 'contactInfo']
const switches = ['humanSupportEnabled', 'contactEnabled', 'enabled', 'replyInUserLanguage', 'forceSelectedModelOnly', 'faqSuggestionsEnabled']
const lists = ['supportTriggerKeywords', 'faqSuggestions']
const invalid = () => { throw new OperationError(400, 'Kontroller feltene i oppsettet.') }

function domainList(value) {
  if (!Array.isArray(value) || value.length > 50) invalid()
  const domains = value.map(item => {
    if (typeof item !== 'string' || item.length > 300) invalid()
    const input = item.trim().toLowerCase()
    if (/^app:\/\/[a-z0-9][a-z0-9._-]*[a-z0-9]$/.test(input)) return input
    let url
    try { url = new URL(/^https?:\/\//.test(input) ? input : 'https://' + input) }
    catch { invalid() }
    if (url.username || url.password || /[\s*]/.test(input) || !/^(?:[a-z0-9-]+\.)+[a-z0-9-]+$/.test(url.hostname)) invalid()
    const host = url.host.replace(/^www\./, '')
    if (!host.includes('.')) invalid()
    return host
  })
  return [...new Set(domains)]
}

function settings(data, widget) {
  const source = widget?.assistantConfig || data.chatAssistantConfig || {}
  const assistant = { ...cloudflareSettings(source.model) }
  for (const key of textFields) assistant[key] = typeof source[key] === 'string' ? source[key] : ''
  for (const key of switches) assistant[key] = Boolean(source[key] ?? ['replyInUserLanguage', 'faqSuggestionsEnabled'].includes(key))
  for (const key of lists) assistant[key] = Array.isArray(source[key]) ? source[key].filter(v => typeof v === 'string') : []
  assistant.enabled = source.enabled !== false
  assistant.welcome = source.startCard?.enabled ? String(source.startCard.text || '') : ''
  assistant.contactEnabled = source.contactSharing?.enabled === true
  assistant.humanSupportEnabled = source.humanSupportEnabled ?? source.studio?.version !== 1
  assistant.setupCompleted = source.setupCompleted !== false && !!(widget?.assistantConfig || data.chatAssistantConfig)
  assistant.knowledgeBase = Object.fromEntries(facts.map(key => [key, String(source.knowledgeBase?.[key] || '')]))
  const profile = { name: data.name || '', email: data.email || '', plan: effectivePlan(data) }
  const domains = (widget?.config || data.chatWidgetConfig)?.allowedDomains
  const allowedDomains = Array.isArray(domains) ? domains.filter(v => typeof v === 'string') : []
  const revision = createHash('sha256').update(JSON.stringify([data.vintraSupport?.revision, allowedDomains, profile, assistant, data.chatWidgetKey, data.activeChatWidgetKey])).digest('hex')
  return { ...profile, allowedDomains, revision, assistant }
}

export async function readSetup(db, businessId, actor) {
  checkId(businessId)
  const business = db.collection('businesses').doc(businessId)
  const snap = await business.get()
  if (!snap.exists) throw new OperationError(404, 'Fant ikke bedriften.')
  const data = snap.data()
  const access = { businessId, allowed: canSupport(data, actor), deleting: !!data.deletionPending, ...planInfo(data) }
  if (!access.allowed) return { ...access, widgets: [], activeId: '' }
  const docs = await business.collection('chatWidgets').get()
  const widgets = docs.docs.map(doc => ({
    id: doc.id, label: String(doc.data().name || doc.id), ...settings(data, doc.data()),
  }))
  if (!widgets.length || (data.chatWidgetKey && !widgets.some(w => w.id === data.chatWidgetKey))) {
    widgets.push({ id: data.chatWidgetKey || '', label: 'Hovedchat', ...settings(data) })
  }
  const activeId = widgets.find(w => w.id === data.activeChatWidgetKey)?.id || data.chatWidgetKey || widgets[0].id
  return { ...access, activeId, widgets }
}

function filterAssistant(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid()
  const changes = {}
  for (const [key, value] of Object.entries(input)) {
    if (key === 'model' && typeof value === 'string' && cloudflareSettings(value).model === value)
      Object.assign(changes, cloudflareSettings(value))
    else if (key === 'welcome' && typeof value === 'string' && value.length <= 350) changes.welcome = value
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

function mergeAssistant(previous, changes) {
  const next = {
    enabled: true, strictContextOnly: true, startLanguage: 'Norwegian', replyInUserLanguage: true,
    ...previous, ...cloudflareSettings(previous.model), ...changes,
  }
  if (changes.knowledgeBase || !previous.knowledgeBase) next.knowledgeBase = { websiteUrls: [], keyFAQs: [], uploadedDocuments: [], ...previous.knowledgeBase, ...changes.knowledgeBase }
  if ('contactEnabled' in changes) {
    next.contactSharing = { ...previous.contactSharing, enabled: changes.contactEnabled }
    delete next.contactEnabled
  }
  if ('welcome' in changes) {
    next.startCard = { ...previous.startCard, text: changes.welcome, enabled: Boolean(changes.welcome.trim()) }
    delete next.welcome
  }
  if ('humanSupportEnabled' in changes) next.integrations = { ...previous.integrations, handoffToHuman: changes.humanSupportEnabled }
  if (previous.studio?.version === 1) {
    const modules = new Set(previous.studio.added || [])
    const additions = { pricing: changes.knowledgeBase?.pricing, locations: changes.knowledgeBase?.openingHours,
      contact: changes.contactEnabled, support: changes.humanSupportEnabled, welcome: changes.welcome, suggestions: changes.faqSuggestionsEnabled }
    for (const [module, enabled] of Object.entries(additions)) if (enabled) modules.add(module)
    next.studio = { ...previous.studio, added: [...modules] }
  }
  return next
}

function resolveTarget(data, docs, body, actor) {
  ensureAccess(data, actor)
  if (body?.widgetId !== '') checkId(body?.widgetId)
  const target = docs.find(doc => doc.id === body.widgetId)
  if ((!target && (body.widgetId !== (data.chatWidgetKey || '') || (!body.widgetId && docs.length))) ||
      settings(data, target?.data()).revision !== body.revision)
    throw new OperationError(409, 'Oppsettet eller fullmakten er endret. Last inn på nytt.')
  const changes = filterAssistant(body.assistantConfig)
  const previous = target?.data().assistantConfig || data.chatAssistantConfig || {}
  return { target, changes, next: mergeAssistant(previous, changes) }
}

export async function previewSetup(db, actor, businessId, body) {
  checkId(businessId)
  const ref = db.collection('businesses').doc(businessId)
  return db.runTransaction(async tx => {
    const data = (await tx.get(ref)).data()
    if (!data) throw new OperationError(404, 'Fant ikke bedriften.')
    ensureAccess(data, actor)
    const docs = (await tx.get(ref.collection('chatWidgets'))).docs
    const { target, next } = resolveTarget(data, docs, body, actor)
    const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 180) : data.name
    return { name, assistant: next, settings: (target?.data().config || data.chatWidgetConfig)?.settings }
  })
}

export async function saveSetup(db, actor, businessId, body) {
  checkId(businessId)
  if (!body || 'plan' in body) invalid()
  const profile = {}
  const domains = 'allowedDomains' in body ? domainList(body.allowedDomains) : null
  if ('name' in body) {
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 180) invalid()
    profile.name = body.name.trim()
  }
  if ('email' in body) {
    if (typeof body.email !== 'string' || body.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) invalid()
    profile.email = body.email.trim().toLowerCase()
  }
  const business = db.collection('businesses').doc(businessId)
  return db.runTransaction(async tx => {
    const data = (await tx.get(business)).data()
    if (!data) throw new OperationError(404, 'Fant ikke bedriften.')
    ensureAccess(data, actor)
    const docs = (await tx.get(business.collection('chatWidgets'))).docs
    const { target, changes, next } = resolveTarget(data, docs, body, actor)
    const keys = Object.keys(changes)
    const fields = [...Object.keys(profile), ...keys]
    if (domains) fields.push('allowedDomains')
    if (!fields.length) invalid()
    if (changes.setupCompleted && !next.businessContext?.trim() && !facts.some(k => next.knowledgeBase?.[k]?.trim()))
      throw new OperationError(400, 'Beskriv bedriften eller legg inn tjenester før du fullfører oppsettet.')
    const updatedAt = FieldValue.serverTimestamp()
    const syncParent = !target || body.widgetId === (data.activeChatWidgetKey || data.chatWidgetKey)
    for (const doc of docs) {
      if (doc.id === body.widgetId && (keys.length || domains)) {
        const config = doc.data().config || data.chatWidgetConfig || { plan: effectivePlan(data) }
        tx.update(doc.ref, {
          ...(keys.length ? { assistantConfig: next } : {}),
          ...(domains ? { config: { ...config, allowedDomains: domains } } : {}), updatedAt,
        })
      }
      else if (keys.length && syncParent && !doc.data().assistantConfig) tx.update(doc.ref, { assistantConfig: data.chatAssistantConfig || {}, updatedAt })
    }
    if (domains && syncParent && body.widgetId) profile['chatWidgetConfig.allowedDomains'] = domains
    const widgetId = body.widgetId || randomUUID()
    if (!body.widgetId) {
      const config = { ...data.chatWidgetConfig, plan: effectivePlan(data), allowedDomains: domains || [] }
      tx.create(business.collection('chatWidgets').doc(widgetId), {
        widgetKey: widgetId, name: 'Hovedchat', assistantConfig: next, isDefault: true, config, createdAt: updatedAt, updatedAt,
      })
      Object.assign(profile, { chatWidgetKey: widgetId, activeChatWidgetKey: widgetId, chatWidgetConfig: config })
    }
    if (changes.setupCompleted) profile['onboarding.widgetSetupCompletedAt'] = updatedAt
    tx.update(business, { ...profile, ...(keys.length && syncParent ? { chatAssistantConfig: next } : {}), updatedAt })
    event(tx, business, actor, 'setup.updated', fields, widgetId)
    return { success: true, widgetId }
  })
}
