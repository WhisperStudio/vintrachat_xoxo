import { NextRequest, NextResponse } from 'next/server'
import { FieldValue } from 'firebase-admin/firestore'
import { adminDb } from '@/lib/firebase-admin'
import { verifyActiveUserToken } from '@/lib/verified-auth.server'
import { consumeServerRateLimit } from '@/lib/server-rate-limit'
import {
  VintraFeedbackValidationError,
  validateVintraFeedbackSubmission,
} from '@/lib/vintra-feedback.mjs'

export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin) {
    return NextResponse.json({ error: 'Ugyldig forespørsel.' }, { status: 403 })
  }

  const contentLength = Number(req.headers.get('content-length') || 0)
  if (contentLength > 12_000) {
    return NextResponse.json({ error: 'Tilbakemeldingen er for stor.' }, { status: 413 })
  }

  const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  if (!token) {
    return NextResponse.json({ error: 'Logg inn på nytt.' }, { status: 401 })
  }

  let actor
  try {
    actor = await verifyActiveUserToken(token)
  } catch {
    return NextResponse.json({ error: 'Logg inn på nytt.' }, { status: 401 })
  }
  if (!actor.email_verified) return NextResponse.json({ error: 'Bekreft e-postadressen din først.' }, { status: 403 })

  let raw: string
  try {
    raw = await req.text()
  } catch (error) {
    console.error('Vintra feedback request body error:', error)
    return NextResponse.json({ error: 'Kunne ikke lese tilbakemeldingen.' }, { status: 400 })
  }
  if (raw.length > 12_000) {
    return NextResponse.json({ error: 'Tilbakemeldingen er for stor.' }, { status: 413 })
  }

  let submission
  try {
    submission = validateVintraFeedbackSubmission(JSON.parse(raw))
  } catch (error) {
    const message = error instanceof VintraFeedbackValidationError
      ? error.message
      : 'Ugyldig tilbakemelding.'
    return NextResponse.json({ error: message }, { status: 400 })
  }

  try {
    const rate = await consumeServerRateLimit({
      scope: 'vintra-feedback',
      key: actor.uid,
      limit: 5,
      windowMs: 60 * 60 * 1000,
    })
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Du har sendt mange tilbakemeldinger. Prøv igjen om ${rate.retryAfterSeconds} sekunder.` },
        { status: 429 }
      )
    }

    const entry = await adminDb.collection('platform_feedback').add({
      ...submission,
      userId: actor.uid,
      userName: actor.name || null,
      userEmail: actor.email || null,
      source: 'admin',
      contactName: submission.contactName || actor.name || '',
      contactEmail: submission.contactEmail || actor.email || '',
      seenAt: null,
      createdAt: FieldValue.serverTimestamp(),
    })

    return NextResponse.json({ id: entry.id }, { status: 201, headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('Vintra feedback submission error:', error)
    return NextResponse.json({ error: 'Kunne ikke sende tilbakemeldingen. Prøv igjen.' }, { status: 500 })
  }
}
