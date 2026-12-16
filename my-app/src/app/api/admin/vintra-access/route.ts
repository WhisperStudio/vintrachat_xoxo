import { NextRequest, NextResponse } from 'next/server'
import { getAdminDb } from '@/lib/firebase-admin'
import { verifyActiveUserToken } from '@/lib/verified-auth.server'
import { OperationError } from '@/lib/vintra-operations.mjs'
import { ownerAccess } from '@/lib/vintra-support.mjs'

async function handle(req: NextRequest) {
  try {
    const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
    const actor = token && await verifyActiveUserToken(token).catch(() => null)
    if (!actor) return NextResponse.json({ error: 'Logg inn på nytt.' }, { status: 401 })
    const businessId = req.nextUrl.searchParams.get('businessId')
    const update = req.method === 'PUT' ? await req.json().catch(() => null) : undefined
    return NextResponse.json(await ownerAccess(getAdminDb(), actor, businessId, update), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (e) {
    if (e instanceof OperationError) return NextResponse.json({ error: e.message }, { status: e.status })
    return NextResponse.json({ error: 'Kunne ikke behandle fullmakten. Prøv igjen.' }, { status: 500 })
  }
}
export { handle as GET, handle as PUT }
