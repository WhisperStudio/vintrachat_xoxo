import { NextRequest, NextResponse } from 'next/server'
import { adminDb } from '@/lib/firebase-admin'
import { requireVintraAdmin, VintraAdminAuthError } from '@/lib/vintra-admin.server'

function toIso(value: unknown): string {
  if (value && typeof (value as { toDate?: unknown }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString()
  }
  if (value instanceof Date) return value.toISOString()
  return ''
}

export async function GET(req: NextRequest) {
  try {
    await requireVintraAdmin(req)
    const snapshot = await adminDb
      .collection('platform_feedback')
      .orderBy('createdAt', 'desc')
      .limit(200)
      .get()

    const feedback = snapshot.docs.map((entry) => {
      const data = entry.data()
      return {
        id: entry.id,
        category: data.category,
        message: data.message,
        rating: data.rating,
        userId: data.userId,
        userName: data.userName || '',
        userEmail: data.userEmail || '',
        createdAt: toIso(data.createdAt),
      }
    })

    return NextResponse.json({ feedback }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    if (error instanceof VintraAdminAuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Vintra feedback list error:', error)
    return NextResponse.json({ error: 'Kunne ikke hente tilbakemeldingene.' }, { status: 500 })
  }
}
