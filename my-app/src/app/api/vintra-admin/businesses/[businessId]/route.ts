import { NextRequest, NextResponse } from 'next/server'
import { getAdminDb } from '@/lib/firebase-admin'
import { requireVintraAdmin, VintraAdminAuthError } from '@/lib/vintra-admin.server'
import { deleteFromAdmin } from '@/lib/vintra-delete.server'
import { OperationError } from '@/lib/vintra-operations.mjs'
import { changePlan, readSetup, saveSetup } from '@/lib/vintra-support.mjs'

export const maxDuration = 300
type Context = { params: Promise<{ businessId: string }> }

function failure(error: unknown) {
  if (error instanceof VintraAdminAuthError || error instanceof OperationError) {
    return NextResponse.json({ error: error.message }, { status: error.status })
  }
  console.error('Admin setup failed', (error as { code?: string })?.code)
  return NextResponse.json({ error: 'Kunne ikke behandle oppsettet.' }, { status: 500 })
}

export async function GET(req: NextRequest, { params }: Context) {
  try {
    const actor = await requireVintraAdmin(req)
    return NextResponse.json(await readSetup(getAdminDb(), (await params).businessId, actor), {
      headers: { 'Cache-Control': 'private, no-store' },
    })
  } catch (error) { return failure(error) }
}

export async function PATCH(req: NextRequest, { params }: Context) {
  try {
    const actor = await requireVintraAdmin(req)
    const body = await req.json().catch(() => null)
    if (body?.action === 'plan') return NextResponse.json(await changePlan(getAdminDb(), actor, (await params).businessId, body))
    return NextResponse.json(await saveSetup(getAdminDb(), actor, (await params).businessId, body))
  } catch (error) { return failure(error) }
}

export async function DELETE(req: NextRequest, { params }: Context) {
  return deleteFromAdmin(req, params)
}
