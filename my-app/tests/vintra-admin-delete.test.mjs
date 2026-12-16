import { cloudflareSettings } from '../src/lib/cloudflare-models.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

function endpoint({ denied = false, failCollection = '', user = false } = {}) {
  const events = []
  const collections = ['users', 'supportChats', 'supportTasks', 'chatWidgets', 'aiChatLogs', 'feedback', 'futureData']
  const ref = {
    get: async () => ({ exists: true }),
    listCollections: async () => collections.map(id => ({ id })),
    delete: async () => events.push('parent'),
    collection: () => ({ doc: () => ({ get: async () => ({ exists: true }) }) }),
  }
  const batch = {
    delete: () => events.push('queue-user'),
    update: () => events.push('queue-parent-update'),
    commit: async () => events.push('commit'),
  }
  class AuthError extends Error { status = 403 }
  const db = {
    collection: () => ({ doc: () => ref }),
    recursiveDelete: async collection => {
      if (collection.id === failCollection) throw new Error('Deletion failed')
      events.push(collection.id)
    },
    batch: () => batch,
  }
  const path = user ? '../src/app/api/vintra-admin/businesses/[businessId]/users/[userId]/route.ts' : '../src/app/api/vintra-admin/businesses/[businessId]/route.ts'
  const source = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText
  const context = { exports: {}, console: { error() {} }, require: name => {
    if (name === '@/lib/cloudflare-models.mjs') return { cloudflareSettings }
    if (name === 'next/server') return { NextResponse: Response }
    if (name === 'firebase-admin/firestore') return { FieldValue: { serverTimestamp: () => 'now' } }
    if (name === '@/lib/firebase-admin') return { adminDb: db }
    if (name === '@/lib/vintra-admin.server') return { VintraAdminAuthError: AuthError, requireVintraAdmin: async () => { if (denied) throw new AuthError('Denied') } }
    throw new Error(name)
  } }
  vm.runInNewContext(source, context)
  return {
    events, collections,
    remove: confirm => context.exports.DELETE(new Request('https://example.test', { method: 'DELETE', body: JSON.stringify({ confirm }) }), { params: Promise.resolve({ businessId: 'business', userId: 'member' }) }),
  }
}

test('business deletion requires authorization and explicit confirmation before any writes', async () => {
  for (const denied of [true, false]) {
    const fixture = endpoint({ denied })
    assert.equal((await fixture.remove(denied ? true : false)).status, denied ? 403 : 400)
    assert.deepEqual(fixture.events, [])
  }
})

test('business deletion recursively clears every collection before deleting the parent', async () => {
  const fixture = endpoint()
  const response = await fixture.remove(true)
  assert.equal(response.status, 200)
  assert.equal((await response.json()).success, true)
  assert.deepEqual(fixture.events, [...fixture.collections, 'parent'])
})

test('failed cleanup never reports success or removes the parent, allowing retry', async () => {
  const fixture = endpoint({ failCollection: 'aiChatLogs' })
  assert.equal((await fixture.remove(true)).status, 500)
  assert.ok(!fixture.events.includes('parent'))
})

test('membership removal commits the deletion and parent update together', async () => {
  const fixture = endpoint({ user: true })
  assert.equal((await fixture.remove(false)).status, 400)
  assert.deepEqual(fixture.events, [])
  assert.equal((await fixture.remove(true)).status, 200)
  assert.deepEqual(fixture.events, ['queue-user', 'queue-parent-update', 'commit'])
})
