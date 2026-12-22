import test from 'node:test'
import assert from 'node:assert/strict'
import { FieldValue } from 'firebase-admin/firestore'
import { memoryDb } from './notification-memory-db.mjs'
import { FeedbackAccessError, markFeedbackSeen, validateSeenRequest } from '../src/lib/feedback-seen.mjs'

const actor = { uid: 'owner', email_verified: true, email: 'owner@example.com' }
const admin = { uid: 'vintra', email_verified: true, superAdmin: true }
function fixture() {
  const db = memoryDb()
  db.store.set('businesses/ours', { ownerId: 'owner', chatWidgetConfig: { plan: 'pro' } })
  db.store.set('businesses/ours/users/colleague', { status: 'active', role: 'support' })
  db.store.set('businesses/ours/feedback/a', { rating: 5 })
  db.store.set('businesses/ours/feedback/b', { rating: 3 })
  db.store.set('platform_feedback/a', { category: 'bug', severity: 3 })
  return db
}
const stamp = () => FieldValue.serverTimestamp()

test('first team reader is preserved when two colleagues open the same review', async () => {
  const db = fixture()
  const input = { source: 'widget', businessId: 'ours', ids: ['a'] }
  const results = await Promise.all([
    markFeedbackSeen(db, actor, input, stamp()),
    markFeedbackSeen(db, { ...actor, uid: 'colleague' }, input, stamp()),
  ])
  assert.equal(results.reduce((sum, r) => sum + r.updated, 0), 1)
  assert.equal(db.store.get('businesses/ours/feedback/a').seenBy, 'owner')
  assert.ok(db.store.get('businesses/ours/feedback/a').seenAt)
  assert.equal(db.store.get('businesses/ours/feedback/b').seenAt, undefined)
})

test('only a verified Vintra administrator can read platform submissions', async () => {
  const db = fixture(), input = { source: 'platform', ids: ['a'] }
  await assert.rejects(markFeedbackSeen(db, actor, input, stamp()), { status: 403 })
  await assert.rejects(markFeedbackSeen(db, { ...admin, email_verified: false }, input, stamp()), { status: 401 })
  assert.equal((await markFeedbackSeen(db, admin, input, stamp())).updated, 1)
  assert.equal(db.store.get('platform_feedback/a').seenBy, 'vintra')
  assert.equal(db.store.get('businesses/ours/feedback/a').seenAt, undefined)
})

test('denies cross-business access, disabled accounts and expired team access', async () => {
  const db = fixture(), input = { source: 'widget', businessId: 'ours', ids: ['a'] }
  await assert.rejects(markFeedbackSeen(db, { ...actor, uid: 'outsider' }, input, stamp()), { status: 403 })
  db.store.set('businesses/ours/users/owner', { status: 'disabled' })
  await assert.rejects(markFeedbackSeen(db, actor, input, stamp()), { status: 403 })
  db.store.set('businesses/ours', { ownerId: 'owner', chatWidgetConfig: { plan: 'free' } })
  await assert.rejects(markFeedbackSeen(db, { ...actor, uid: 'colleague' }, input, stamp()), { status: 403 })
  db.store.set('businesses/ours', { ownerId: 'owner', deletionPending: true })
  await assert.rejects(markFeedbackSeen(db, { ...actor, uid: 'colleague' }, input, stamp()), { status: 403 })
  assert.equal(db.store.get('businesses/ours/feedback/a').seenAt, undefined)
})

test('receipts never create missing records or mark newer, unseen entries as read', async () => {
  const db = fixture()
  const input = { source: 'widget', businessId: 'ours', ids: ['a', 'a', 'missing'] }
  assert.equal((await markFeedbackSeen(db, actor, input, stamp())).updated, 1)
  assert.equal(db.store.has('businesses/ours/feedback/missing'), false)
  assert.equal(db.store.get('businesses/ours/feedback/b').seenAt, undefined)
  assert.equal((await markFeedbackSeen(db, actor, input, stamp())).updated, 0)
})

test('receipt requests reject unsafe paths, oversized batches and unsupported sources', () => {
  for (const input of [null, {}, { source: 'platform', ids: [] }, { source: 'platform', ids: ['a/b'] }, { source: 'platform', ids: Array(101).fill('a') }, { source: 'widget', businessId: 'a/b', ids: ['a'] }, { source: 'elsewhere', ids: ['a'] }]) assert.throws(() => validateSeenRequest(input), FeedbackAccessError)
})
