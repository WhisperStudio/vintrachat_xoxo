import { FieldValue } from 'firebase-admin/firestore'
import { isSuperAdmin } from './notifications/core.mjs'

export class OperationError extends Error {
  constructor(status, message) { super(message); this.status = status }
}
const reject = (status, message) => { throw new OperationError(status, message) }
export function checkId(id) {
  if (typeof id !== 'string' || !/^[\w-]{1,128}$/.test(id)) reject(400, 'Ugyldig ID.')
}
export function checkInstruction(body) {
  if (body?.authorized !== true || typeof body.caseId !== 'string' || !/^[a-zA-Z0-9_-]{3,48}$/.test(body.caseId))
    reject(400, 'Bekreft oppdraget og oppgi en gyldig saksreferanse.')
}
export function audit(batch, business, actor, body, action, fields = []) {
  checkInstruction(body)
  batch.create(business.collection('_adminActions').doc(), {
    actorId: actor.uid, caseId: body.caseId, action, fields, createdAt: FieldValue.serverTimestamp(),
  })
}

const ended = status => ['canceled', 'incomplete_expired'].includes(status)
async function checkBilling(account, billing, stripeClient) {
  const conflict = () => reject(409, 'Avslutt abonnementet og vent til eventuelle betalinger er ferdige før sletting.')
  if (account.lockUntil > Date.now() || account.checkoutRequest?.createdAt > Date.now() - 3600000) conflict()
  if (account.subscriptionId && !ended(account.status) || billing?.subscriptionId && !ended(billing.status)) conflict()
  if (account.customerId || account.checkoutId) {
    const stripe = stripeClient()
    if (account.checkoutId && (await stripe.checkout.sessions.retrieve(account.checkoutId)).status === 'open') conflict()
    if (account.customerId) {
      const result = await stripe.subscriptions.list({ customer: account.customerId, status: 'all', limit: 100 })
      if (result.has_more || result.data.some(s => !ended(s.status))) conflict()
    }
  }
}

async function removeMatching(db, query, beforeRemove = async () => {}) {
  for (;;) {
    const page = await query.limit(100).get()
    if (page.empty) return
    for (const doc of page.docs) {
      await beforeRemove(doc)
      await db.recursiveDelete(doc.ref)
    }
  }
}

async function detachDevices(db, query, businessId, uid, eraseAccount) {
  for (const doc of (await query.get()).docs) {
    const device = doc.data()
    if (uid && device.userId !== uid) continue
    const ids = (device.businessIds || []).filter(id => id !== businessId)
    if (!eraseAccount && ids.length) {
      if (ids.length !== device.businessIds.length) await doc.ref.update({ businessIds: ids }, { lastUpdateTime: doc.updateTime })
      continue
    }
    await removeMatching(db, db.collection('notificationReceipts').where('deviceId', '==', doc.id))
    await doc.ref.delete({ lastUpdateTime: doc.updateTime })
  }
}

async function scrubMember(business, uid, email) {
  const invitations = await business.collection('invitations').get()
  for (const doc of invitations.docs) {
    const data = doc.data()
    const target = String(data.email || data.normalizedEmail || '').trim().toLowerCase()
    if (data.usedBy === uid || data.createdBy === uid || (email && target === email)) {
      await doc.ref.delete({ lastUpdateTime: doc.updateTime })
    }
  }
  const typing = await business.collection('supportChats').where('supportTypingBy', '==', uid).get()
  for (const doc of typing.docs) {
    await doc.ref.update({ supportTypingAt: FieldValue.delete(), supportTypingBy: FieldValue.delete() }, { lastUpdateTime: doc.updateTime })
  }
  const tasks = await business.collection('supportTasks').select('createdBy', 'comments').get()
  for (const doc of tasks.docs) {
    const task = doc.data()
    const changes = {}
    if (task.createdBy === uid) changes.createdBy = FieldValue.delete()
    if (Array.isArray(task.comments) && task.comments.some(c => c?.createdBy === uid)) {
      changes.comments = task.comments.map(c => c?.createdBy === uid
        ? { ...c, createdBy: '', createdByName: 'Slettet bruker' } : c)
    }
    if (Object.keys(changes).length) await doc.ref.update(changes, { lastUpdateTime: doc.updateTime })
  }
}

async function getIdentity(auth, uid) {
  try { return await auth.getUser(uid) }
  catch (error) { if (error.code !== 'auth/user-not-found') throw error }
}

// Keep the membership as a retry point until external cleanup has succeeded.
// Serialize deletions for the same UID, including deletions in different businesses.
async function removeMember({ db, auth }, business, uid, actor, body, wholeBusiness) {
  checkId(uid)
  const member = business.collection('users').doc(uid)
  const lock = db.collection('_accountDeletions').doc(uid)
  const identity = await getIdentity(auth, uid)
  const protectedUser = uid === actor.uid || isSuperAdmin({
    email_verified: true, email: identity?.email, superAdmin: identity?.customClaims?.superAdmin,
  })
  if (!wholeBusiness && protectedUser) reject(403, 'En Vintra-administrator kan ikke slettes her.')
  const { eraseAccount, email, memberExists, owner } = await db.runTransaction(async tx => {
    const [parent, current, pending] = await tx.getAll(business, member, lock)
    const owner = parent.data()?.ownerId === uid
    if (!parent.exists || (!current.exists && !owner)) reject(404, 'Brukeren finnes ikke i bedriften.')
    if (!wholeBusiness) {
      if (owner) reject(409, 'Eieren kan bare slettes sammen med bedriften.')
      if (parent.data().deletionPending) reject(409, 'Fullfør slettingen av bedriften først.')
      if (body.target !== (current.data().email || uid)) reject(400, 'Bekreft riktig bruker.')
    }
    if (pending.exists && pending.data().businessId !== business.id) reject(409, 'En annen sletting pågår for brukeren.')
    // Include disabled memberships and owners without a membership document.
    const others = (await tx.get(db.collection('businesses').select('ownerId'))).docs.filter(d => d.id !== business.id)
    let shared = others.some(d => d.data().ownerId === uid)
    for (let i = 0; !shared && i < others.length; i += 100) {
      const refs = others.slice(i, i + 100).map(d => d.ref.collection('users').doc(uid))
      shared = (await tx.getAll(...refs)).some(d => d.exists)
    }
    tx.set(lock, { businessId: business.id })
    if (current.exists) tx.update(member, { status: 'disabled', deletionPending: true })
    return { eraseAccount: !protectedUser && !shared, memberExists: current.exists, owner,
      email: String(current.data()?.email || identity?.email || '').trim().toLowerCase() }
  })

  if (!wholeBusiness) await scrubMember(business, uid, email)
  await detachDevices(db, db.collection('notificationDevices').where('userId', '==', uid), business.id, uid, eraseAccount)
  for (const child of await member.listCollections()) await db.recursiveDelete(child)
  if (eraseAccount) {
    try { await auth.deleteUser(uid) }
    catch (error) { if (error.code !== 'auth/user-not-found') throw error }
    for (const root of ['pending_auth', 'pending_users', 'pending_password_resets', 'users']) {
      await db.recursiveDelete(db.collection(root).doc(uid))
    }
    await removeMatching(db, db.collection('_widget_translations').where('userId', '==', uid))
  }
  const batch = db.batch()
  if (memberExists) batch.delete(member)
  if (wholeBusiness && owner) {
    batch.update(business, { ownerId: FieldValue.delete() })
  }
  batch.delete(lock)
  if (!wholeBusiness) {
    batch.update(business, { updatedAt: FieldValue.serverTimestamp() })
    audit(batch, business, actor, body, eraseAccount ? 'account.deleted' : 'membership.deleted')
  }
  await batch.commit()
  return eraseAccount
}

export async function deleteTarget(services, actor, params, body) {
  const { db, stripeClient, removeFiles } = services
  const { businessId, userId } = params
  checkId(businessId)
  checkInstruction(body)
  if (body.confirm !== true || !body.target) reject(400, 'Bekreft sletting først.')
  const business = db.collection('businesses').doc(businessId)
  if ('userId' in params) {
    const accountDeleted = await removeMember(services, business, userId, actor, body, false)
    return { success: true, accountDeleted }
  }
  const billing = db.collection('billingAccounts').doc(businessId)
  const [parent, account] = await db.getAll(business, billing)
  if (!parent.exists) reject(404, 'Fant ikke bedriften.')
  if (body.target !== (parent.data().name || businessId)) reject(400, 'Bekreft riktig bedrift.')
  await checkBilling(account.data() || {}, parent.data().billing, stripeClient)
  const users = await business.collection('users').get()
  const ids = new Set(users.docs.map(d => d.id))
  if (parent.data().ownerId) ids.add(parent.data().ownerId)
  const start = db.batch()
  // Existing client rules already deny disabled users, including the owner.
  // Disable the entire team in the same commit as the deletion marker.
  for (const uid of ids) {
    checkId(uid)
    start.set(business.collection('users').doc(uid), { status: 'disabled', deletionPending: true }, { merge: true })
  }
  start.update(business, { deletionPending: true }, { lastUpdateTime: parent.updateTime })
  if (account.exists) start.update(billing, { deletionPending: true }, { lastUpdateTime: account.updateTime })
  else start.create(billing, { deletionPending: true })
  await start.commit()

  await removeFiles('businesses/' + businessId + '/')
  let retainedAccounts = 0
  for (const uid of ids) {
    if (!await removeMember(services, business, uid, actor, body, true)) retainedAccounts++
  }
  await detachDevices(db, db.collection('notificationDevices').where('businessIds', 'array-contains', businessId), businessId)
  await removeMatching(db, db.collection('notificationJobs').where('targetBusinessId', '==', businessId),
    async job => {
      await removeMatching(db, db.collection('notificationReceipts').where('jobId', '==', job.id))
      if (job.data().kind === 'announcement') await db.collection('notificationAnnouncements').doc(job.id).delete()
    })
  await removeMatching(db, db.collection('notificationAnnouncements').where('targetBusinessId', '==', businessId))
  await removeMatching(db, db.collection('_widget_translations').where('businessId', '==', businessId))
  await db.recursiveDelete(db.collection('_widgetSecrets').doc(businessId))
  if (!(await business.collection('users').limit(1).get()).empty) reject(409, 'Medlemslisten ble endret. Gjenta slettingen.')
  for (const collection of await business.listCollections()) await db.recursiveDelete(collection)
  const finish = db.batch()
  finish.create(db.collection('_adminActions').doc(), {
    action: 'business.deleted', actorId: actor.uid, caseId: body.caseId, createdAt: FieldValue.serverTimestamp(),
  })
  finish.delete(billing)
  finish.delete(business)
  await finish.commit()
  return { success: true, retainedAccounts }
}
