import { isMember, isSuperAdmin } from './notifications/core.mjs'
import { effectivePlan } from './billing/catalog.mjs'

export class FeedbackAccessError extends Error {
  constructor(status, message) { super(message); this.status = status }
}

export function validateSeenRequest(input) {
  if (!input || !['widget', 'platform'].includes(input.source) || !Array.isArray(input.ids)
    || !input.ids.length || input.ids.length > 100 || input.ids.some(id => typeof id !== 'string' || !/^[^\s/]{1,128}$/.test(id))) {
    throw new FeedbackAccessError(400, 'Ugyldig forespørsel.')
  }
  if (input.source === 'widget' && (typeof input.businessId !== 'string' || !/^[^\s/]{1,128}$/.test(input.businessId))) {
    throw new FeedbackAccessError(400, 'Velg en bedrift.')
  }
  return { source: input.source, businessId: input.businessId, ids: [...new Set(input.ids)] }
}

// A shared receipt: the first authorized reader clears the unread state for the team.
export async function markFeedbackSeen(db, actor, input, timestamp) {
  if (!actor?.uid || actor.email_verified !== true) throw new FeedbackAccessError(401, 'Logg inn på nytt.')
  const { source, businessId, ids } = validateSeenRequest(input)
  if (source === 'platform' && !isSuperAdmin(actor)) throw new FeedbackAccessError(403, 'Ingen tilgang.')
  const collection = source === 'platform' ? 'platform_feedback' : `businesses/${businessId}/feedback`
  return db.runTransaction(async tx => {
    if (source === 'widget') {
      const business = await tx.get(db.doc(`businesses/${businessId}`))
      const member = await tx.get(db.doc(`businesses/${businessId}/users/${actor.uid}`))
      const data = business.data()
      if (!business.exists || !isMember(data, member.data(), actor.uid)
        || (data.ownerId !== actor.uid && effectivePlan(data) === 'free')) throw new FeedbackAccessError(403, 'Ingen tilgang.')
    }
    const entries = await Promise.all(ids.map(id => tx.get(db.doc(`${collection}/${id}`))))
    let updated = 0
    for (const entry of entries) {
      if (entry.exists && !entry.data().seenAt) {
        tx.update(entry.ref, { seenAt: timestamp, seenBy: actor.uid })
        updated++
      }
    }
    return { updated }
  })
}
