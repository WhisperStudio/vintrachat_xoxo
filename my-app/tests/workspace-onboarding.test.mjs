import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { buildWorkspacePreset, getWorkspaceFeatures, needsWorkspaceWelcome, WORKSPACE_PRESETS } from '../src/lib/workspace-onboarding.mjs'
import { createFreshStudioAssistant, addStudioModule, enableStudioModule, removeStudioModule } from '../src/lib/studio-modules.mjs'
import { needsStudioSetup } from '../src/lib/studio-onboarding.mjs'
import { resolveWidgetFlow } from '../src/lib/widget-flow.mjs'

test('starting points enable only selected features, keeping reviews and copied modules off', () => {
  for (const preset of WORKSPACE_PRESETS) {
    const next = buildWorkspacePreset(preset, { humanSupportEnabled: true, faqSuggestionsEnabled: true, studio: { version: 1, added: ['reviews'] } }, { autoOpen: false, delayMs: 3000, reviewsEnabled: true })
    const features = getWorkspaceFeatures(preset === 'none' ? null : { assistantConfig: next.assistant, config: { settings: next.settings } })
    assert.equal(features.chat, preset !== 'none')
    assert.equal(features.support, preset === 'support' || preset === 'tickets')
    assert.equal(features.tickets, preset === 'tickets')
    assert.equal(features.reviews, false)
    assert.equal(next.settings.delayMs, 3000)
    assert.equal(next.assistant.faqSuggestionsEnabled, false)
    const flow = resolveWidgetFlow(next.settings, next.assistant)
    assert.equal(flow.supportEnabled, features.support)
    assert.equal(flow.ticketsEnabled, features.tickets)
  }
  assert.throws(() => buildWorkspacePreset('invalid'))
})

test('adding support later does not silently enable tickets, while tickets include support', () => {
  const fresh = createFreshStudioAssistant({})
  const support = enableStudioModule(addStudioModule(fresh, {}, 'support'), {}, 'support')
  assert.equal(resolveWidgetFlow(support.settings, support.assistant).supportEnabled, true)
  assert.equal(resolveWidgetFlow(support.settings, support.assistant).ticketsEnabled, false)
  const tickets = enableStudioModule(addStudioModule(fresh, {}, 'tickets'), {}, 'tickets')
  assert.equal(resolveWidgetFlow(tickets.settings, tickets.assistant).ticketsEnabled, true)
  assert.equal(getWorkspaceFeatures({ assistantConfig: tickets.assistant, config: { settings: tickets.settings } }).support, true)
  const removed = removeStudioModule(tickets.assistant, tickets.settings, 'tickets')
  assert.equal(resolveWidgetFlow(removed.settings, removed.assistant).ticketsEnabled, false)
  assert.equal(resolveWidgetFlow(removed.settings, removed.assistant).supportEnabled, true)
})

test('welcome only appears for an owner with an untouched starter, never over existing work', () => {
  const fresh = { ownerId: 'owner', chatAssistantConfig: createFreshStudioAssistant({}), chatWidgets: [] }
  assert.equal(needsWorkspaceWelcome(fresh, 'owner'), true)
  assert.equal(needsWorkspaceWelcome(fresh, 'member'), false)
  assert.equal(needsWorkspaceWelcome({ ...fresh, onboarding: { initialChoice: 'none' } }, 'owner'), false)
  assert.equal(needsWorkspaceWelcome({ ...fresh, chatAssistantConfig: { humanSupportEnabled: true } }, 'owner'), false)
  assert.equal(needsWorkspaceWelcome({ ...fresh, chatAssistantConfig: addStudioModule(fresh.chatAssistantConfig, {}, 'support') }, 'owner'), false)
  assert.equal(needsWorkspaceWelcome({ ...fresh, chatAssistantConfig: { ...fresh.chatAssistantConfig, businessContext: 'Saved company knowledge' } }, 'owner'), false)
})

test('an empty workspace stays empty after both business loading and widget-list loading', async () => {
  const file = readFileSync(new URL('../src/lib/auth.service.ts', import.meta.url), 'utf8')
  const ast = ts.createSourceFile('auth.service.ts', file, ts.ScriptTarget.Latest, true)
  const functions = ast.statements.filter(node => ts.isFunctionDeclaration(node) && ['getBusinessInfo', 'listChatWidgets'].includes(node.name?.text))
  const data = { name: 'Test', ownerId: 'owner', chatWidgetKey: '', activeChatWidgetKey: '', chatWidgetConfig: { settings: {} }, onboarding: { initialChoice: 'none' } }
  const context = { exports: {}, db: {}, doc: () => ({}), collection: () => ({}), getDoc: async () => ({ id: 'business', exists: () => true, data: () => data }), getDocs: async () => ({ docs: [] }), sortChatWidgetsByCreation: value => value, mapWidgetRecord: value => value, mergeWidgetConfig: value => value, mergeAssistantConfig: () => ({}) }
  vm.runInNewContext(ts.transpileModule(functions.map(fn => fn.getText(ast)).join('\n'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, context)
  const business = await context.exports.getBusinessInfo('business')
  assert.equal(business.chatWidgets.length, 0)
  assert.equal(business.chatWidgetKey, '')
  assert.equal(business.onboarding.initialChoice, 'none')
  assert.equal((await context.exports.listChatWidgets('business')).length, 0)
})

function endpoint({ owner = true, chosen = false, configured = false, activity = false, nested = false, verified = true } = {}) {
  const writes = []
  const assistant = createFreshStudioAssistant({ businessProfile: { businessName: 'Test' }, enabled: true })
  if (configured) assistant.setupCompleted = true
  const business = { ownerId: 'owner', chatWidgetKey: 'starter', chatAssistantConfig: assistant, chatWidgetConfig: { plan: 'free', settings: {} }, onboarding: chosen ? { initialChoice: 'chat' } : {} }
  const widget = { id: 'starter', data: () => ({ assistantConfig: assistant, config: business.chatWidgetConfig }), ref: { kind: 'widget', listCollections: async () => nested ? [{}] : [] } }
  const ref = { kind: 'business', collection: name => ({ name, limit: () => ({ name }) }) }
  const db = { collection: () => ({ doc: () => ref }), runTransaction: async callback => callback({
    get: async target => target === ref ? { data: () => business } : target.name === 'chatWidgets' ? { size: 1, docs: [widget] } : { empty: !activity },
    update: (target, data) => writes.push({ type: 'update', target: target.kind, data }),
    delete: target => writes.push({ type: 'delete', target: target.kind }),
  }) }
  class BillingError extends Error { constructor(status, message) { super(message); this.status = status } }
  const source = ts.transpileModule(readFileSync(new URL('../src/app/api/workspace/onboarding/route.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const dependencies = {
    'next/server': { NextResponse: Response }, '@/lib/firebase-admin': { getAdminDb: () => db },
    '@/lib/verified-auth.server': { verifyActiveUserToken: async () => ({ uid: owner ? 'owner' : 'other', email_verified: verified }) },
    '@/lib/workspace-onboarding.mjs': { buildWorkspacePreset, WORKSPACE_PRESETS },
    '@/lib/studio-onboarding.mjs': { needsStudioSetup }, '@/lib/billing/service.mjs': { BillingError },
  }
  const context = { exports: {}, Date, require: name => { if (!(name in dependencies)) throw new Error(name); return dependencies[name] } }
  vm.runInNewContext(source, context)
  return { writes, save: (preset, token = true) => context.exports.POST(new Request('https://example.test/api/workspace/onboarding', { method: 'POST', headers: token ? { authorization: 'Bearer test' } : {}, body: JSON.stringify({ businessId: 'business', preset }) })) }
}

test('no-bot choice removes only the unused starter and persists an empty workspace', async () => {
  const fixture = endpoint()
  const response = await fixture.save('none')
  assert.equal(response.status, 200)
  assert.equal((await response.json()).widgetKey, '')
  assert.equal(fixture.writes[0].type, 'delete')
  const updated = fixture.writes.find(write => write.target === 'business').data
  assert.equal(updated.chatWidgetKey, '')
  assert.equal(updated.activeChatWidgetKey, '')
  assert.equal(updated.onboarding.initialChoice, 'none')
  assert.ok(updated.onboarding.widgetSetupCompletedAt)
})

test('bot choices configure the existing starter and retain the subscription plan', async () => {
  for (const preset of ['chat', 'support', 'tickets']) {
    const fixture = endpoint()
    assert.equal((await fixture.save(preset)).status, 200)
    assert.ok(fixture.writes.every(write => write.type === 'update'))
    const widget = fixture.writes.find(write => write.target === 'widget').data
    assert.equal(widget.config.plan, 'free')
    assert.equal(getWorkspaceFeatures({ assistantConfig: widget.assistantConfig, config: widget.config }).tickets, preset === 'tickets')
  }
})

test('unauthorized, repeated, configured or active workspaces cannot be reset', async () => {
  for (const [options, status] of [[{ owner: false }, 403], [{ verified: false }, 403], [{ chosen: true }, 409], [{ configured: true }, 409], [{ activity: true }, 409], [{ nested: true }, 409]]) {
    const fixture = endpoint(options)
    assert.equal((await fixture.save('none')).status, status)
    assert.deepEqual(fixture.writes, [])
  }
  const fixture = endpoint()
  assert.equal((await fixture.save('chat', false)).status, 401)
  assert.deepEqual(fixture.writes, [])
})
