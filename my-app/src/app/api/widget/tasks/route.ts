import { enforceWidgetRateLimit } from '@/lib/widget-rate-limit.server'
import { getClientIp } from '@/lib/widget-security'
import { resolveWidgetFlow, validateWidgetContact } from '@/lib/widget-flow.mjs'
import { NextRequest, NextResponse } from 'next/server'
import { FieldValue } from 'firebase-admin/firestore'
import { adminDb } from '@/lib/firebase-admin'
import { getBusinessByWidgetKey } from '@/lib/widget.server'
import { authorizeWidgetRequest } from '@/lib/widget-embed-token.server'

function corsHeaders(origin?: string | null) {
  return {
    'Access-Control-Allow-Origin': origin || '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, X-Vintra-Embed-Token, X-Vintra-Fingerprint, X-Vintra-App-Origin, X-Vintra-Debug',
    Vary: 'Origin',
  }
}

function toIsoDate(value: any) {
  if (typeof value?.toDate === 'function') return value.toDate().toISOString()
  return String(value || new Date().toISOString())
}

function mapTask(docId: string, task: any) {
  return {
    id: docId,
    title: String(task?.title || ''),
    description: String(task?.description || ''),
    status: String(task?.status || 'open'),
    canReply: task.createdBy === 'widget' && task.status !== 'done',
    // Internal comments and staff identities never belong in a visitor response.
    replies: Array.isArray(task.publicReplies) ? task.publicReplies.map((reply: any) => ({
      id: String(reply.id),
      role: reply.role === 'visitor' ? 'visitor' : 'support',
      text: String(reply.text),
      createdAt: toIsoDate(reply.createdAt),
    })) : [],
    priority: String(task?.priority || 'medium'),
    categoryName: String(task?.categoryName || 'General'),
    createdAt: toIsoDate(task?.createdAt),
    updatedAt: toIsoDate(task?.updatedAt),
  }
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: corsHeaders(req.headers.get('origin')),
  })
}

export async function GET(req: NextRequest) {
  const headers = corsHeaders(req.headers.get('origin'))

  try {
    const widgetKey = req.nextUrl.searchParams.get('key')
    const sessionId = req.nextUrl.searchParams.get('sessionId')

    if (!widgetKey || !sessionId || !/^[a-zA-Z0-9_-]{1,128}$/.test(sessionId)) {
      return NextResponse.json({ error: 'Missing widget key or sessionId' }, { status: 400, headers })
    }

    const business = await getBusinessByWidgetKey(widgetKey)
    if (!business?.id) {
      return NextResponse.json({ error: 'Widget not found' }, { status: 404, headers })
    }

    const access = await authorizeWidgetRequest({ req, business })
    if (!access.allowed) {
      return NextResponse.json({ error: access.reason }, { status: 403, headers })
    }

    const flow = resolveWidgetFlow(business.chatWidgetConfig?.settings, business.chatAssistantConfig)
    if (!flow.ticketsEnabled) return NextResponse.json({ tasks: [] }, { headers })
    const tasksSnap = await adminDb
      .collection('businesses')
      .doc(business.id)
      .collection('supportTasks')
      .where('sessionId', '==', sessionId)
      .get()

    return NextResponse.json(
      {
        tasks: tasksSnap.docs
          .filter((doc) => {
            const task = doc.data()
            return String(task?.widgetKey || '') === widgetKey &&
              (task?.createdBy === 'widget' || flow.showTeamTasksToVisitors)
          })
          .map((doc) => mapTask(doc.id, doc.data()))
          .sort((left, right) => new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime()),
      },
      { headers }
    )
  } catch (error) {
    console.error('Widget tasks GET error:', error)
    return NextResponse.json({ error: 'Failed to load tasks' }, { status: 500, headers })
  }
}

export async function POST(req: NextRequest) {
  const headers = corsHeaders(req.headers.get('origin'))

  try {
    const body = await req.json()
    const widgetKey = String(body.widgetKey || '')
    const sessionId = String(body.sessionId || '')
    const taskId = String(body.taskId || '')
    const requestId = String(body.requestId || '')
    if (taskId && (!requestId || !/^[a-zA-Z0-9_-]{1,128}$/.test(taskId))) {
      return NextResponse.json({ error: 'Invalid request ID' }, { status: 400, headers })
    }
    if (requestId && !/^[a-f0-9-]{36}$/i.test(requestId)) return NextResponse.json({ error: 'Invalid request ID' }, { status: 400, headers })
    const title = typeof body.title === 'string' ? body.title.trim() : ''
    const description = typeof body.description === 'string' ? body.description.trim() : ''
    const visitorName = body.visitorName ? String(body.visitorName).trim() : ''

    if (!widgetKey || !sessionId || (!taskId && !title) || !description) {
      return NextResponse.json({ error: 'Missing widget key, sessionId, title or description' }, { status: 400, headers })
    }

    const business = await getBusinessByWidgetKey(widgetKey)
    if (!business?.id) {
      return NextResponse.json({ error: 'Widget not found' }, { status: 404, headers })
    }

    const flow = resolveWidgetFlow(business.chatWidgetConfig?.settings, business.chatAssistantConfig)
    if (!flow.allowVisitorCreation) return NextResponse.json({ error: 'Visitor tickets are disabled' }, { status: 403, headers })
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(sessionId) || title.length > 150 || description.length > 5000) return NextResponse.json({ error: 'Invalid ticket' }, { status: 400, headers })
    const contactError = validateWidgetContact(flow, { name: visitorName, email: body.visitorEmail, phone: body.visitorPhone })
    if (!taskId && contactError) return NextResponse.json({ error: contactError }, { status: 400, headers })

    const access = await authorizeWidgetRequest({ req, business })
    if (!access.allowed) {
      return NextResponse.json({ error: access.reason }, { status: 403, headers })
    }

    const rate = await enforceWidgetRateLimit({ businessId: business.id, widgetKey, sessionId, clientId: getClientIp(req), action: taskId ? 'widget-task-reply' : 'widget-task', rules: [{ windowMs: 60_000, maxRequests: taskId ? 10 : 3 }] })
    if (!rate.allowed) return NextResponse.json({ error: 'Please wait before submitting another ticket.' }, { status: 429, headers })
    const tasks = adminDb.collection('businesses').doc(business.id).collection('supportTasks')
    const taskRef = taskId ? tasks.doc(taskId) : requestId ? tasks.doc('widget-' + requestId) : tasks.doc()
    const parent = adminDb.collection('businesses').doc(business.id)
    const failure = await adminDb.runTransaction(async tx => {
      const current = await tx.get(parent)
      if (!current.exists || current.data()?.deletionPending) throw new Error('Business unavailable')
      if (taskId) {
        const task = (await tx.get(taskRef)).data()
        if (!task || task.createdBy !== 'widget' || task.sessionId !== sessionId || task.widgetKey !== widgetKey) {
          return 'Request unavailable.'
        }
        const replies = Array.isArray(task.publicReplies) ? task.publicReplies : []
        const previous = replies.find(reply => reply.id === requestId)
        if (previous) return previous.role === 'visitor' && previous.text === description ? null : 'Invalid request ID'
        if (task.status === 'done' || replies.length >= 100) return 'Request unavailable.'
        tx.update(taskRef, {
          publicReplies: FieldValue.arrayUnion({ id: requestId, role: 'visitor', text: description, createdAt: new Date() }),
          updatedAt: FieldValue.serverTimestamp(),
        })
        return null
      }
      if (requestId) {
        const previous = (await tx.get(taskRef)).data()
        if (previous) {
          return previous.widgetKey !== widgetKey || previous.sessionId !== sessionId ||
            previous.title !== title || previous.description !== description ? 'Invalid request ID' : null
        }
      }
      tx.create(taskRef, {
        businessId: business.id,
        widgetKey,
        chatId: sessionId,
        sessionId,
        visitorName: visitorName || null,
        visitorEmail: flow.showEmail ? String(body.visitorEmail || '').trim() || null : null,
        visitorPhone: flow.showPhone ? String(body.visitorPhone || '').trim() || null : null,
        title,
        description,
        categoryId: 'general',
        categoryName: 'General',
        priority: 'medium',
        status: 'open',
        createdBy: 'widget',
        visitorVisible: true,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      })
      tx.update(parent, { updatedAt: FieldValue.serverTimestamp() })
    })

    if (failure) return NextResponse.json({ error: failure }, { status: 409, headers })
    const createdTask = await taskRef.get()

    return NextResponse.json(
      {
        success: true,
        task: mapTask(createdTask.id, createdTask.data() || {}),
      },
      { headers }
    )
  } catch (error) {
    console.error('Widget tasks POST error:', error)
    return NextResponse.json({ error: 'Failed to create task' }, { status: 500, headers })
  }
}
