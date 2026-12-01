import { authEmailSender } from '@/lib/auth-email'
import { authLinkOrigin } from '@/lib/auth-link-origin'
import { signRecord, validRecord } from '@/lib/auth-records.server'
import crypto from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { Resend } from 'resend'
import { adminAuth, adminDb } from '@/lib/firebase-admin'
import { buildVerificationEmail } from '@/lib/auth-email'
import { hashOpaqueToken } from '@/lib/pending-auth.server'
import { consumeServerRateLimit } from '@/lib/server-rate-limit'
import { normalizeEmail } from '@/lib/vintra-admin'

export async function POST(req: NextRequest) {
  try {
    const authorization = req.headers.get('authorization') || ''
    const idToken = authorization.toLowerCase().startsWith('bearer ')
      ? authorization.slice(7).trim()
      : ''

    if (!idToken) {
      return NextResponse.json(
        { success: false, message: 'Missing authorization token.' },
        { status: 401 }
      )
    }

    const decoded = await adminAuth.verifyIdToken(idToken, true)
    const account = await adminAuth.getUser(decoded.uid)
    if (account.disabled) return NextResponse.json({ success: false }, { status: 403 })
    if (account.emailVerified) return NextResponse.json({ success: true, alreadyVerified: true })
    const { language } = await req.json().catch(() => ({}))
    const normalizedEmail = normalizeEmail(decoded.email || '')

    if (!decoded.uid || !normalizedEmail) {
      return NextResponse.json(
        { success: false, message: 'No pending verification was found for this account.' },
        { status: 404 }
      )
    }

    const rateLimit = await consumeServerRateLimit({
      scope: 'verification-email:resend',
      key: `${decoded.uid}:${normalizedEmail}`,
      limit: 3,
      windowMs: 60 * 60 * 1000,
    })

    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, message: 'Please wait before requesting another verification email.' },
        { status: 429 }
      )
    }

    const pendingDoc = await adminDb.collection('pending_auth').doc(decoded.uid).get()

    const pendingUser = pendingDoc.data() || {}
    // Legacy unsigned records may have been forged under the old public rules.
    const trusted = validRecord('verify', decoded.uid, pendingUser)
    const token = crypto.randomBytes(32).toString('hex')
    const tokenHash = hashOpaqueToken(token)
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000)

    const record = {
      language: language === 'no' ? 'no' as const : 'en' as const,
      tokenHash, email: normalizedEmail, normalizedEmail, expiresAt, updatedAt: new Date(),
      displayName: typeof pendingUser.displayName === 'string' ? pendingUser.displayName : '',
      accountType: trusted ? pendingUser.accountType : 'user',
      businessName: trusted ? pendingUser.businessName || '' : '',
    }
    await pendingDoc.ref.set({ ...record, signature: signRecord('verify', decoded.uid, record) });

    const resend = new Resend(process.env.RESEND_API_KEY!);
    const link = `${authLinkOrigin(req.url)}/auth/verify-email?token=${token}`;
    const message = buildVerificationEmail({
      verificationLink: link,
      language: record.language,
      recipientName: pendingUser.displayName,
    });

    const delivery = await resend.emails.send({
      from: authEmailSender(),
      to: normalizedEmail,
      subject: message.subject,
      html: message.html,
      text: message.text,
    });

    if (delivery.error) throw new Error('Verification email delivery failed')

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("Resend verification error:", err?.code || err?.name || 'UnknownError');
    return NextResponse.json(
      {
        success: false,
        message: "Could not resend verification email.",
      },
      { status: 500 }
    );
  }
}
