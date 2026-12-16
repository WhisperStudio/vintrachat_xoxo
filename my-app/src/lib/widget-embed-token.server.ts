import crypto from 'node:crypto'
import { adminDb } from '@/lib/firebase-admin'
import { getWidgetRequestOrigin, isRequestOriginAllowed } from '@/lib/widget-security'

const TOKEN_VERSION = 'v1'

export type WidgetEmbedTokenPayload = {
  v: typeof TOKEN_VERSION
  businessId: string
  widgetKey: string
  origin: string
  fingerprint: string
  exp: number
}

function base64UrlEncode(input: string) {
  return Buffer.from(input, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

function base64UrlDecode(input: string) {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  return Buffer.from(padded, 'base64').toString('utf8')
}

function sign(value: string, secret: string) {
  return crypto.createHmac('sha256', secret).update(value).digest('base64url')
}

export async function getOrCreateWidgetEmbedSecret(businessId: string) {
  // Legacy secrets lived in publicly readable business documents. Never reuse them.
  const ref = adminDb.collection('_widgetSecrets').doc(businessId)
  return adminDb.runTransaction(async tx => {
    const snap = await tx.get(ref)
    if (typeof snap.data()?.secret === 'string') return snap.data()!.secret as string
    const parent = await tx.get(adminDb.collection('businesses').doc(businessId))
    if (!parent.exists || parent.data()?.deletionPending) throw new Error('Business unavailable')
    const secret = crypto.randomBytes(32).toString('hex')
    tx.create(ref, { secret, createdAt: new Date() })
    return secret
  })
}

export function createWidgetEmbedToken(args: {
  businessId: string
  widgetKey: string
  origin: string
  fingerprint: string
  secret: string
  expiresInSeconds?: number
}) {
  const requestedExpires = Number(args.expiresInSeconds)
  const expiresInSeconds = Math.max(
    300,
    Number.isFinite(requestedExpires) && requestedExpires > 0 ? requestedExpires : 12 * 60 * 60
  )
  const payload: WidgetEmbedTokenPayload = {
    v: TOKEN_VERSION,
    businessId: args.businessId,
    widgetKey: args.widgetKey,
    origin: args.origin,
    fingerprint: args.fingerprint,
    exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
  }

  const encodedPayload = base64UrlEncode(JSON.stringify(payload))
  const signature = sign(encodedPayload, args.secret)
  return `${encodedPayload}.${signature}`
}

export function verifyWidgetEmbedToken(args: {
  token: string
  businessId: string
  widgetKey: string
  origin: string
  fingerprint: string
  secret: string
}) {
  const [encodedPayload, signature] = String(args.token || '').split('.')
  if (!encodedPayload || !signature) {
    return { valid: false as const, reason: 'Missing embed token.' }
  }

  const expectedSignature = sign(encodedPayload, args.secret)
  if (
    signature.length !== expectedSignature.length ||
    !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature))
  ) {
    return { valid: false as const, reason: 'Invalid embed token.' }
  }

  try {
    const payload = JSON.parse(base64UrlDecode(encodedPayload)) as WidgetEmbedTokenPayload
    const now = Math.floor(Date.now() / 1000)

    if (payload.v !== TOKEN_VERSION) {
      return { valid: false as const, reason: 'Invalid embed token version.' }
    }

    if (payload.businessId !== args.businessId || payload.widgetKey !== args.widgetKey) {
      return { valid: false as const, reason: 'Embed token mismatch.' }
    }

    if (payload.origin !== args.origin) {
      return { valid: false as const, reason: 'Embed token origin mismatch.' }
    }

    if (payload.fingerprint !== args.fingerprint) {
      return { valid: false as const, reason: 'Embed token fingerprint mismatch.' }
    }

    if (!Number.isFinite(payload.exp) || payload.exp < now) {
      return { valid: false as const, reason: 'Embed token expired.' }
    }

    return { valid: true as const, payload }
  } catch {
    return { valid: false as const, reason: 'Invalid embed token.' }
  }
}

export async function authorizeWidgetRequest(args: {
  req: import('next/server').NextRequest
  business: {
    id: string
    chatWidgetKey: string
    chatWidgetConfig?: {
      allowedDomains: unknown
    }
  }
}) {
  const originCheck = isRequestOriginAllowed(args.req, args.business.chatWidgetConfig?.allowedDomains)
  if (!originCheck.allowed) {
    return { allowed: false as const, reason: originCheck.reason }
  }

  const token = args.req.headers.get('x-vintra-embed-token')
  if (!token) {
    return {
      allowed: false as const,
      reason: 'Missing embed token.',
    }
  }

  const secret = await getOrCreateWidgetEmbedSecret(args.business.id)
  const requestOrigin = getWidgetRequestOrigin(args.req)
  const fingerprint = String(args.req.headers.get('x-vintra-fingerprint') || '').trim()
  if (!requestOrigin) {
    return {
      allowed: false as const,
      reason: 'This widget is restricted to approved domains or approved mobile apps.',
    }
  }

  if (!fingerprint) {
    return {
      allowed: false as const,
      reason: 'Missing widget fingerprint.',
    }
  }

  const verification = verifyWidgetEmbedToken({
    token,
    businessId: args.business.id,
    widgetKey: args.business.chatWidgetKey,
    origin: requestOrigin,
    fingerprint,
    secret,
  })

  return verification.valid
    ? { allowed: true as const, internal: false as const }
    : { allowed: false as const, reason: verification.reason }
}
