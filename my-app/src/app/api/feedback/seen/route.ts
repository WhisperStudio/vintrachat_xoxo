import { NextRequest, NextResponse } from 'next/server'
import { FieldValue } from 'firebase-admin/firestore'
import { adminDb } from '@/lib/firebase-admin'
import { verifyActiveUserToken } from '@/lib/verified-auth.server'
import { FeedbackAccessError, markFeedbackSeen } from '@/lib/feedback-seen.mjs'

export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin) return NextResponse.json({ error: 'Ugyldig forespørsel.' }, { status: 403 })
  const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  if (!token) return NextResponse.json({ error: 'Logg inn på nytt.' }, { status: 401 })
  const actor = await verifyActiveUserToken(token).catch(() => null)
  if (!actor) return NextResponse.json({ error: 'Logg inn på nytt.' }, { status: 401 })
  try {
    const raw = await req.text()
    if (raw.length > 16000) throw new FeedbackAccessError(413, 'Forespørselen er for stor.')
    let input
    try { input = JSON.parse(raw) } catch { throw new FeedbackAccessError(400, 'Ugyldig forespørsel.') }
    const result = await markFeedbackSeen(adminDb, actor, input, FieldValue.serverTimestamp())
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    if (error instanceof FeedbackAccessError) return NextResponse.json({ error: error.message }, { status: error.status })
    console.error('Feedback receipt error:', error)
    return NextResponse.json({ error: 'Kunne ikke markere som lest.' }, { status: 500 })
  }
}
