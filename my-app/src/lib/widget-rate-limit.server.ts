import { createHash } from 'node:crypto'
import { adminDb } from '@/lib/firebase-admin'

export type WidgetRateLimitRule = {
  windowMs: number
  maxRequests: number
}

export type WidgetRateLimitResult =
  | {
      allowed: true
      remaining: number
    }
  | {
      allowed: false
      retryAfterSeconds: number
      limit: number
      captchaRequired?: boolean
    }

type Counter = { count: number; resetAt: number }

export async function enforceWidgetRateLimit(args: {
  businessId?: string; widgetKey: string; clientId: string; sessionId?: string;
  fingerprint?: string; action: string; rules: WidgetRateLimitRule[];
  captchaRules?: WidgetRateLimitRule[]; captchaTokenValid?: boolean;
}): Promise<WidgetRateLimitResult> {
  const now = Date.now()
  const hash = (value: string) => createHash('sha256').update(value).digest('hex')
  const ipScope = [args.businessId, args.widgetKey, args.clientId, args.action].join(':')
  // Both sets of windows share one document per scope, instead of one per window.
  const sessionRef = adminDb.collection('widgetRateLimits').doc(hash(ipScope + ':' + (args.sessionId || 'anonymous')))
  const ipRef = adminDb.collection('widgetRateLimits').doc(hash('ip:' + ipScope))
  const rules = args.rules.filter(rule => rule.windowMs > 0 && rule.maxRequests > 0)
  const captchaRules = (args.captchaRules || []).filter(rule => rule.windowMs > 0 && rule.maxRequests > 0)
  if (!args.widgetKey || !rules.length) return { allowed: true, remaining: Infinity }
  return adminDb.runTransaction(async transaction => {
    const [sessionSnap, ipSnap] = await transaction.getAll(sessionRef, ipRef)
    const session: Record<string, Counter> = sessionSnap.get('counters') || {}
    const ip: Record<string, Counter> = ipSnap.get('counters') || {}
    const read = (counters: Record<string, Counter>, rule: WidgetRateLimitRule): Counter => {
      const counter = counters[String(rule.windowMs)]
      return counter && counter.resetAt > now ? counter : { count: 0, resetAt: now + rule.windowMs }
    }
    const denied = (counter: Counter, limit: number, captchaRequired = false): WidgetRateLimitResult => ({
      allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((counter.resetAt - now) / 1000)), limit, captchaRequired,
    })
    for (const rule of rules) {
      const counter = read(session, rule)
      if (counter.count >= rule.maxRequests) return denied(counter, rule.maxRequests)
    }
    for (const rule of captchaRules) {
      const counter = read(ip, rule)
      // CAPTCHA never grants unlimited paid AI calls; hard IP caps survive session rotation.
      if (counter.count >= rule.maxRequests * 2) return denied(counter, rule.maxRequests * 2)
      if (!args.captchaTokenValid && counter.count >= rule.maxRequests) return denied(counter, rule.maxRequests, true)
    }
    const advance = (counters: Record<string, Counter>, limits: WidgetRateLimitRule[]) => Object.fromEntries(limits.map(rule => {
      const counter = read(counters, rule)
      return [String(rule.windowMs), { ...counter, count: counter.count + 1 }]
    }))
    const longestWindow = Math.max(...rules.map(rule => rule.windowMs), ...captchaRules.map(rule => rule.windowMs), 60_000)
    const expiresAt = new Date(now + longestWindow + 60_000)
    transaction.set(sessionRef, { counters: advance(session, rules), expiresAt })
    if (captchaRules.length) transaction.set(ipRef, { counters: advance(ip, captchaRules), expiresAt })
    return { allowed: true, remaining: Math.max(0, rules[0].maxRequests - read(session, rules[0]).count - 1) }
  })
}
