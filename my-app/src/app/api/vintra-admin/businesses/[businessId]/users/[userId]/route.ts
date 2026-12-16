import { NextRequest } from 'next/server'
import { deleteFromAdmin } from '@/lib/vintra-delete.server'

export const maxDuration = 300

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ businessId: string; userId: string }> }) {
  return deleteFromAdmin(req, params)
}
