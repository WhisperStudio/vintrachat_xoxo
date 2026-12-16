import test from 'node:test'
import assert from 'node:assert/strict'
import { initializeApp, deleteApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { deleteTarget, OperationError } from '../src/lib/vintra-operations.mjs'
import { readSetup, saveSetup, ownerAccess, previewSetup, changePlan } from '../src/lib/vintra-support.mjs'

const actor = { uid: 'vintra' }
const body = { confirm: true, authorized: true, caseId: 'V-201', target: 'One' }
const projectId = 'demo-vintra-notifications'
let app, db, accounts, services, files
const record = async path => (await db.doc(path).get()).data()
const put = (path, data = { test: true }) => db.doc(path).set(data)
const erase = (userId, overrides = {}) => deleteTarget(services, actor, { businessId: 'one', ...(userId ? { userId } : {}) },
  { ...body, ...(userId ? { target: userId + '@example.test' } : {}), ...overrides })

// Exercise both route handlers without an authenticated session. No SDK should be initialized.
test('both endpoints enforce server authorization before reading data', async () => {
  class Denied extends Error { status = 403 }
  const load = (file, dependencies) => {
    const source = ts.transpileModule(readFileSync(new URL('../src/' + file + '.ts', import.meta.url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText
    const context = { exports: {}, console, require: name => ({
      'next/server': { NextResponse: Response },
      '@/lib/vintra-admin.server': { VintraAdminAuthError: Denied, requireVintraAdmin: async () => { throw new Denied('Denied') } },
      '@/lib/vintra-operations.mjs': { OperationError },
      ...dependencies,
    }[name] || {}) }
    vm.runInNewContext(source, context)
    return context.exports
  }
  const handler = load('lib/vintra-delete.server')
  for (const path of ['route', 'users/[userId]/route', 'preview/route']) {
    const route = load('app/api/vintra-admin/businesses/[businessId]/' + path, { '@/lib/vintra-delete.server': handler })
    for (const method of Object.values(route).filter(v => typeof v === 'function'))
      assert.equal((await method({}, { params: Promise.resolve({ businessId: 'one' }) })).status, 403)
  }
})

test('Firestore cleanup and support', { skip: !process.env.FIRESTORE_EMULATOR_HOST }, async t => {
  assert.match(process.env.FIRESTORE_EMULATOR_HOST, /^(127\.0\.0\.1|localhost):8089$/)
  app = initializeApp({ projectId }, 'admin-tests')
  db = getFirestore(app)
  t.after(() => deleteApp(app))
  t.beforeEach(async () => {
    const clear = await fetch('http://127.0.0.1:8089/emulator/v1/projects/' + projectId + '/databases/(default)/documents', { method: 'DELETE' })
    assert.ok(clear.ok)
    accounts = new Set(['owner', 'staff', 'shared', 'protected', 'vintra'])
    files = []
    services = {
      db, removeFiles: async prefix => files.push(prefix),
      auth: {
        getUser: async uid => {
          if (!accounts.has(uid)) throw Object.assign(new Error(), { code: 'auth/user-not-found' })
          return { email: uid + '@example.test', customClaims: { superAdmin: uid === 'protected' } }
        },
        deleteUser: async uid => {
          if (!accounts.delete(uid)) throw Object.assign(new Error(), { code: 'auth/user-not-found' })
        },
      },
    }
    await put('businesses/one', { name: 'One', ownerId: 'owner', chatWidgetKey: 'main', chatAssistantConfig: { enabled: false } })
    await put('businesses/two', { name: 'Two', ownerId: 'other' })
    for (const uid of ['staff', 'shared', 'protected', 'vintra'])
      await put('businesses/one/users/' + uid, { email: uid + '@example.test', status: 'active' })
    await put('businesses/two/users/shared', { status: 'disabled' })
    await put('businesses/one/users/staff/prefs/p')
    await put('businesses/one/supportTasks/t', { createdBy: 'staff', comments: [{ createdBy: 'staff', createdByName: 'Person', text: 'Shared' }] })
    await put('businesses/one/invitations/i', { usedBy: 'staff' })
    await put('businesses/one/supportChats/c', { supportTypingBy: 'staff', messages: [] })
    await put('notificationDevices/d', { businessIds: ['one', 'two'], userId: 'shared' })
    await put('notificationDevices/s', { businessIds: ['one'], userId: 'staff' })
    for (const root of ['users', 'pending_auth', 'pending_users', 'pending_password_resets']) await put(root + '/staff')
  })

  await t.test('requires a case, correct typed confirmation and real membership, protects owners and administrators', async () => {
    for (const patch of [{ confirm: false }, { authorized: false }, { caseId: 'a@b' }, { target: 'wrong' }])
      for (const uid of [undefined, 'staff']) await assert.rejects(erase(uid, patch), { status: 400 })
    for (const uid of ['owner', 'vintra', 'protected', 'unknown', 'bad/path']) await assert.rejects(erase(uid), OperationError)
    assert.equal(accounts.size, 5)
    assert.deepEqual(files, [])
    assert.equal((await record('businesses/one/users/staff')).status, 'active')
  })
  await t.test('last membership deletes auth, private data, nested data and staff references', async () => {
    assert.equal((await erase('staff')).accountDeleted, true)
    assert.ok(!accounts.has('staff'))
    for (const path of ['users/staff', 'pending_auth/staff', 'pending_users/staff', 'pending_password_resets/staff',
      'businesses/one/users/staff', 'businesses/one/users/staff/prefs/p', 'businesses/one/invitations/i', 'notificationDevices/s', '_accountDeletions/staff'])
      assert.equal(await record(path), undefined, path)
    assert.deepEqual(await record('businesses/one/supportChats/c'), { messages: [] })
    assert.deepEqual(await record('businesses/one/supportTasks/t'), { comments: [{ createdBy: '', createdByName: 'Slettet bruker', text: 'Shared' }] })
    const logs = await db.collection('businesses/one/_adminActions').get()
    assert.equal(logs.size, 1)
    assert.doesNotMatch(JSON.stringify(logs.docs[0].data()), /staff/)
  })
  await t.test('shared accounts retain other memberships and devices', async () => {
    assert.equal((await erase('shared')).accountDeleted, false)
    assert.ok(accounts.has('shared'))
    assert.ok(await record('businesses/two/users/shared'))
    assert.deepEqual((await record('notificationDevices/d')).businessIds, ['two'])
  })
  await t.test('recursive business removal includes owner without membership, external roots and future subcollections', async () => {
    const paths = ['businesses/one/future/a/deep/b', 'businesses/one/chatWidgets/main', '_widgetSecrets/one', 'billingAccounts/one',
      'businesses/one/aiChatLogs/c', 'businesses/one/feedback/c', 'businesses/one/billingUsage/a/sessions/b']
    for (const path of paths) await put(path)
    await put('notificationJobs/j', { targetBusinessId: 'one' })
    await put('notificationJobs/j/attempts/a')
    await put('notificationReceipts/r', { jobId: 'j' })
    await put('_widget_translations/k', { businessId: 'one' })
    assert.equal((await erase()).retainedAccounts, 3)
    assert.deepEqual(files, ['businesses/one/'])
    assert.deepEqual([...accounts], ['shared', 'protected', 'vintra'])
    for (const path of [...paths, 'businesses/one', 'notificationJobs/j', 'notificationJobs/j/attempts/a', 'notificationReceipts/r', '_widget_translations/k'])
      assert.equal(await record(path), undefined, path)
    assert.ok(await record('businesses/two/users/shared'))
  })
  await t.test('billing blocks before mutation, storage and auth errors allow retry', async () => {
    await put('billingAccounts/one', { subscriptionId: 's', status: 'active' })
    await assert.rejects(erase(), { status: 409 })
    assert.equal((await record('businesses/one')).deletionPending, undefined)
    await put('billingAccounts/one', { checkoutId: 'open' })
    services.stripeClient = () => ({ checkout: { sessions: { retrieve: async () => ({ status: 'open' }) } } })
    await assert.rejects(erase(), { status: 409 })
    await put('billingAccounts/one', { subscriptionId: 's', status: 'canceled' })
    await assert.rejects(deleteTarget({ ...services, removeFiles: async () => { throw Error('Storage') } }, actor, { businessId: 'one' }, body))
    assert.equal((await record('businesses/one')).deletionPending, true)
    assert.equal((await record('businesses/one/users/owner')).status, 'disabled')
    assert.equal((await record('businesses/one/users/shared')).status, 'disabled')
    assert.equal(accounts.size, 5)
    const original = services.auth.deleteUser
    services.auth.deleteUser = async () => { throw Error('Auth') }
    await assert.rejects(erase(), /Auth/)
    assert.ok(await record('businesses/one/users/staff'))
    services.auth.deleteUser = original
    await erase()
    assert.equal(await record('businesses/one'), undefined)
  })
  const owner = { uid: 'owner', email_verified: true }
  const grant = (enabled, revision = '') => ownerAccess(db, owner, 'one', { enabled, revision })
  await t.test('only the verified owner can grant access, revocation blocks reads, drafts and stale saves', async () => {
    for (const uid of ['staff', 'other', 'vintra']) {
      await assert.rejects(ownerAccess(db, { uid, email_verified: true }, 'one', { enabled: true, revision: '' }), { status: 403 })
    }
    await assert.rejects(ownerAccess(db, { uid: 'owner' }, 'one', { enabled: true, revision: '' }), { status: 403 })
    assert.deepEqual((await readSetup(db, 'one', actor)).widgets, [])
    const granted = await grant(true)
    const view = await readSetup(db, 'one', actor)
    const draft = { name: 'Fjord AS', widgetId: 'main', revision: view.widgets[0].revision, assistantConfig: { businessContext: 'Draft', welcome: 'Hei', contactEnabled: true } }
    const test = await previewSetup(db, actor, 'one', draft)
    assert.equal(test.name, 'Fjord AS')
    assert.equal(test.assistant.businessContext, 'Draft')
    assert.equal(test.assistant.startCard.text, 'Hei')
    assert.equal(test.assistant.contactSharing.enabled, true)
    assert.equal((await record('businesses/one')).chatAssistantConfig.businessContext, undefined)
    assert.equal((await readSetup(db, 'two', actor)).allowed, false)
    const revoked = await grant(false, granted.revision)
    assert.deepEqual((await readSetup(db, 'one', actor)).widgets, [])
    await assert.rejects(saveSetup(db, actor, 'one', { ...draft, ...body }), { status: 403 })
    await assert.rejects(previewSetup(db, actor, 'one', draft), { status: 403 })
    await assert.rejects(grant(true, granted.revision), { status: 409 })
    await grant(true, revoked.revision)
    await assert.rejects(saveSetup(db, actor, 'one', draft), { status: 409 })
  })
  await t.test('manual upgrades update team seats, limits and widgets without charging or reducing paid access', async () => {
    await put('businesses/one/chatWidgets/main', { config: { plan: 'free' } })
    const plan = async value => changePlan(db, actor, 'one', { plan: value, confirm: true, planRevision: (await readSetup(db, 'one', actor)).planRevision })
    await assert.rejects(changePlan(db, actor, 'one', { plan: 'pro' }), { status: 400 })
    await plan('pro')
    assert.equal((await record('businesses/one/chatWidgets/main')).config.plan, 'pro')
    assert.equal((await readSetup(db, 'one', actor)).plan, 'pro')
    await plan('free')
    assert.equal((await record('businesses/one/users/staff')).status, 'disabled')
    await plan('business')
    assert.equal((await record('businesses/one/users/staff')).status, 'active')
    const billing = { subscriptionId: 'sub', status: 'active', plan: 'pro', currentPeriodEnd: Date.now() / 1000 + 600 }
    await db.doc('businesses/one').update({ billing })
    await assert.rejects(plan('free'), { status: 409 })
    await plan('pro')
    assert.equal((await record('businesses/one')).manualPlan, undefined)
    await plan('business')
    assert.equal((await readSetup(db, 'one', actor)).plan, 'business')
    assert.deepEqual((await record('businesses/one')).billing, billing)
    assert.equal(await record('billingAccounts/one'), undefined)
  })
  await t.test('first setup creates a usable widget when the account has none', async () => {
    await put('businesses/one', { ownerId: 'owner', name: 'New' })
    await grant(true)
    const view = await readSetup(db, 'one', actor)
    const first = { widgetId: '', revision: view.widgets[0].revision }
    await assert.rejects(saveSetup(db, actor, 'one', { ...first, allowedDomains: ['*.example'] }), { status: 400 })
    const result = await saveSetup(db, actor, 'one', { ...first, allowedDomains: ['https://www.fjord.example/'], assistantConfig: {
      enabled: true, setupCompleted: true, businessContext: 'Studio', knowledgeBase: { pricing: '100' } } })
    assert.ok(result.widgetId)
    const saved = await readSetup(db, 'one', actor)
    assert.equal(saved.activeId, result.widgetId)
    assert.deepEqual(saved.widgets[0].allowedDomains, ['fjord.example'])
    assert.equal(saved.widgets[0].assistant.setupCompleted, true)
    assert.equal(saved.widgets[0].assistant.knowledgeBase.pricing, '100')
  })
  await t.test('only selected widget changes, with conflict checks and a minimal audit', async () => {
    await put('businesses/one/chatWidgets/main', { assistantConfig: { enabled: false, custom: 7, setupCompleted: false, knowledgeBase: { manualNotes: 'Keep', uploadedDocuments: [{ text: 'Hidden' }] } } })
    await put('businesses/one/chatWidgets/other', { assistantConfig: { enabled: false } })
    await grant(true)
    const view = await readSetup(db, 'one', actor)
    const input = { widgetId: 'main', revision: view.widgets.find(w => w.id === 'main').revision, assistantConfig: { enabled: true, businessContext: 'Private context', setupCompleted: true, knowledgeBase: { pricing: '100 kr' } } }
    assert.doesNotMatch(JSON.stringify(view), /Hidden|Keep/)
    await assert.rejects(saveSetup(db, actor, 'one', { ...input, assistantConfig: { setupCompleted: true } }), { status: 400 })
    for (const patch of [{ assistantConfig: { knowledgeBase: { uploadedDocuments: [] } } }, { plan: 'pro' }, { widgetId: 'other/id' }, { widgetId: 'absent' }, { assistantConfig: { ownerId: 'bad' } }])
      await assert.rejects(saveSetup(db, actor, 'one', { ...input, ...patch }), OperationError)
    await saveSetup(db, actor, 'one', input)
    await assert.rejects(saveSetup(db, actor, 'one', input), { status: 409 })
    const config = (await record('businesses/one/chatWidgets/main')).assistantConfig
    assert.equal(config.custom, 7)
    assert.equal(config.knowledgeBase.pricing, '100 kr')
    assert.equal(config.knowledgeBase.manualNotes, 'Keep')
    assert.equal(config.setupCompleted, true)
    assert.equal((await record('businesses/one')).chatAssistantConfig.enabled, true)
    assert.equal((await record('businesses/one/chatWidgets/other')).assistantConfig.enabled, false)
    const log = (await db.collection('businesses/one/_adminActions').where('action', '==', 'setup.updated').get()).docs[0].data()
    assert.equal(log.actorId, actor.uid)
    assert.doesNotMatch(JSON.stringify(log), /Private context/)
  })
})
