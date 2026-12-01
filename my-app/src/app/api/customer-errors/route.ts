import { NextRequest, NextResponse } from 'next/server'
import { adminDb } from '@/lib/firebase-admin'
import { consumeServerRateLimit } from '@/lib/server-rate-limit'
import { createHash } from 'node:crypto'

export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin) return new NextResponse(null, { status: 403 })
  if (Number(req.headers.get('content-length') || 0) > 1024) return new NextResponse(null, { status: 413 })
  try {
    const raw = await req.text()
    if (raw.length > 1024) return new NextResponse(null, { status: 413 })
    const { code, source } = JSON.parse(raw)
    if (typeof code !== 'string' || !/^[a-z][a-z/-]{0,99}$/.test(code) || typeof source !== 'string' || !/^[a-z][a-z/-]{0,79}$/.test(source)) return new NextResponse(null, { status: 400 })
    const key = createHash('sha256').update(req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown').digest('hex')
    const rate = await consumeServerRateLimit({ scope: 'customer-errors', key, limit: 30, windowMs: 60_000 })
    if (!rate.allowed) return new NextResponse(null, { status: 429 })
    await adminDb.collection('customer_errors').add({ code, source, createdAt: new Date(), expiresAt: new Date(Date.now() + 30 * 86400_000), reportedBy: 'browser' })
    return new NextResponse(null, { status: 204 })
  } catch {
    return new NextResponse(null, { status: 400 })
  }
}
