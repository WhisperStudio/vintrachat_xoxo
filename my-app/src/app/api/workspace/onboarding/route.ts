import { NextRequest, NextResponse } from 'next/server'
import { getAdminDb } from '@/lib/firebase-admin'
import { verifyActiveUserToken } from '@/lib/verified-auth.server'
import { buildWorkspacePreset, WORKSPACE_PRESETS } from '@/lib/workspace-onboarding.mjs'
import { needsStudioSetup } from '@/lib/studio-onboarding.mjs'
import { BillingError } from '@/lib/billing/service.mjs'

export async function POST(req: NextRequest) {
  try {
    const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
    if (!token) throw new BillingError(401, 'Logg inn først.')
    let actor
    try { actor = await verifyActiveUserToken(token) } catch { throw new BillingError(401, 'Logg inn på nytt.') }
    const { businessId, preset } = await req.json()
    if (typeof businessId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(businessId) || !WORKSPACE_PRESETS.includes(preset)) throw new BillingError(400, 'Ugyldig valg.')
    const db = getAdminDb()
    const ref = db.collection('businesses').doc(businessId)
    const widgetKey = await db.runTransaction(async tx => {
      const snap = await tx.get(ref)
      const widgets = await tx.get(ref.collection('chatWidgets'))
      const data = snap.data()
      if (!data || data.ownerId !== actor.uid || !actor.email_verified) throw new BillingError(403, 'Bare eieren kan velge førstegangsoppsett.')
      if (data.onboarding?.initialChoice || !needsStudioSetup({ ...data, chatWidgets: widgets.docs.map(doc => doc.data()) }, actor.uid) || widgets.size > 1) throw new BillingError(409, 'Oppstarten er allerede lagret. Du kan endre funksjonene i Widget studio.')
      const widget = widgets.docs[0]
      const current = widget?.data()
      if (current?.assistantConfig?.setupCompleted === true || current?.assistantConfig?.studio?.configured?.length) throw new BillingError(409, 'The widget has already been configured.')
      if (preset === 'none' && widget) {
        const subcollections = await widget.ref.listCollections()
        if (subcollections.length) throw new BillingError(409, 'This widget already contains data. Manage it from Widget studio.')
        for (const name of ['supportChats', 'supportTasks', 'aiChatLogs', 'feedback']) {
          const activity = await tx.get(ref.collection(name).limit(1))
          if (!activity.empty) throw new BillingError(409, 'This workspace already contains customer activity.')
        }
      }

      const next = buildWorkspacePreset(preset, current?.assistantConfig || data.chatAssistantConfig, current?.config?.settings || data.chatWidgetConfig?.settings)
      const config = { ...(current?.config || data.chatWidgetConfig), settings: next.settings }
      if (preset !== 'none' && !widget) throw new BillingError(409, 'Ingen startwidget ble funnet. Opprett en widget fra studioet.')
      // Only the unused, automatically provisioned starter widget can be removed here.
      if (preset === 'none' && widget) tx.delete(widget.ref)
      if (preset !== 'none' && widget) tx.update(widget.ref, { assistantConfig: next.assistant, config, updatedAt: new Date() })
      tx.update(ref, {
        chatWidgetKey: preset === 'none' ? '' : widget!.id,
        activeChatWidgetKey: preset === 'none' ? '' : widget!.id,
        chatAssistantConfig: next.assistant, chatWidgetConfig: config,
        onboarding: { ...data.onboarding, initialChoice: preset, choiceCompletedAt: new Date(), ...(preset === 'none' ? { widgetSetupCompletedAt: new Date() } : {}) },
        updatedAt: new Date(),
      })
      return preset === 'none' ? '' : widget!.id
    })
    return NextResponse.json({ success: true, widgetKey })
  } catch (error) {
    return NextResponse.json({ error: error instanceof BillingError ? error.message : 'Kunne ikke lagre oppstarten. Prøv igjen.' }, { status: error instanceof BillingError ? error.status : 500 })
  }
}
