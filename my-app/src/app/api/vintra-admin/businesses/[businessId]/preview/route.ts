import { NextRequest, NextResponse } from 'next/server'
import { getAdminDb } from '@/lib/firebase-admin'
import { requireVintraAdmin, VintraAdminAuthError } from '@/lib/vintra-admin.server'
import { previewSetup } from '@/lib/vintra-support.mjs'
import { OperationError } from '@/lib/vintra-operations.mjs'
import { consumeServerRateLimit } from '@/lib/server-rate-limit'
import { generateChatReply } from '@/lib/cloudflare-ai.server'
import { filterContactDisclosure } from '@/lib/assistant-answer-policy.mjs'
import { chatPrompt } from '@/lib/chat-prompt'
import { resolveWidgetFlow } from '@/lib/widget-flow.mjs'

export const maxDuration = 65

export async function POST(req: NextRequest, { params }: { params: Promise<{ businessId: string }> }) {
  try {
    const actor = await requireVintraAdmin(req)
    const raw = await req.text()
    if (raw.length > 180000) throw new OperationError(413, 'Utkastet er for stort.')
    const body = JSON.parse(raw)
    if (typeof body?.message !== 'string' || !body.message.trim() || body.message.length > 2000)
      throw new OperationError(400, 'Skriv et spørsmål på opptil 2000 tegn.')
    const history = Array.isArray(body.history) ? body.history.slice(-8).map((entry: { role: string; text: string }) => ({
      role: entry?.role === 'assistant' ? 'assistant' : 'user', text: String(entry?.text || '').slice(0, 2000),
    })) : []
    const { businessId } = await params
    const db = getAdminDb()
    const { name, assistant, settings } = await previewSetup(db, actor, businessId, body)
    const quota = await consumeServerRateLimit({ scope: 'admin-preview', key: actor.uid, limit: 30, windowMs: 60000 })
    if (!quota.allowed) throw new OperationError(429, 'Vent et minutt før du tester igjen.')
    const prompt = chatPrompt(name, assistant, resolveWidgetFlow(settings, assistant), history)
    const result = await generateChatReply(prompt, body.message, assistant.model, assistant.forceSelectedModelOnly)
    // A revoked grant or a stale draft must not return an in-flight answer.
    await previewSetup(db, actor, businessId, body)
    const reply = filterContactDisclosure(result.reply, { contactSharing: assistant.contactSharing, message: body.message,
      complex: result.complexUncertainty, language: assistant.startLanguage })
    return NextResponse.json({ reply }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    if (error instanceof VintraAdminAuthError || error instanceof OperationError)
      return NextResponse.json({ error: error.message }, { status: error.status })
    return NextResponse.json({ error: 'Kunne ikke hente et testsvar fra AI. Prøv igjen.' }, { status: 502 })
  }
}
