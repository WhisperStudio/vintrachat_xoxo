import { NextRequest, NextResponse } from 'next/server'
import { getAdminAuth, getAdminDb, getAdminBucket } from '@/lib/firebase-admin'
import { stripeClient } from '@/lib/billing.server'
import { requireVintraAdmin, VintraAdminAuthError } from '@/lib/vintra-admin.server'
import { deleteTarget, OperationError } from '@/lib/vintra-operations.mjs'

export async function deleteFromAdmin(req: NextRequest, params: Promise<{ businessId: string; userId?: string }>) {
  try {
    const actor = await requireVintraAdmin(req)
    const body = await req.json().catch(() => null)
    return NextResponse.json(await deleteTarget({
      db: getAdminDb(), auth: getAdminAuth(), stripeClient,
      removeFiles: async (prefix: string) => {
        const bucket = getAdminBucket()
        // A project without a provisioned Storage bucket has no attachments.
        const [exists] = await bucket.exists()
        if (exists) await bucket.deleteFiles({ prefix })
      },
    }, actor, await params, body))
  } catch (error) {
    if (error instanceof VintraAdminAuthError || error instanceof OperationError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Admin deletion incomplete', (error as { code?: string })?.code)
    return NextResponse.json({ error: 'Slettingen ble ikke fullført. Sjekk tilganger og prøv på nytt.' }, { status: 500 })
  }
}
