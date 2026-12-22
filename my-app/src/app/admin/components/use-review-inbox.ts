'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '@/context/AuthContext'
import { subscribeBusinessFeedback } from '@/lib/chat.service'
import type { BusinessFeedback, VintraFeedback } from '@/types/database'

export type ReviewSource = 'widget' | 'platform'

export function useReviewInbox({ businessId, widgetKey, reviewsEnabled, vintraAccess }: { businessId?: string; widgetKey: string; reviewsEnabled: boolean; vintraAccess: boolean }) {
  const { firebaseUser } = useAuth()
  const uid = firebaseUser?.uid || ''
  const scope = `${uid}:${businessId || ''}`
  const [widget, setWidget] = useState<{ scope: string; entries: BusinessFeedback[]; loading: boolean; error: string }>({ scope: '', entries: [], loading: true, error: '' })
  const [platform, setPlatform] = useState<{ uid: string; entries: VintraFeedback[]; loading: boolean; error: string }>({ uid: '', entries: [], loading: true, error: '' })
  const pending = useRef(new Set<string>())

  useEffect(() => {
    setWidget({ scope, entries: [], loading: reviewsEnabled, error: '' })
    if (!uid || !businessId || !reviewsEnabled) return
    return subscribeBusinessFeedback(businessId,
      entries => setWidget({ scope, entries, loading: false, error: '' }),
      () => setWidget({ scope, entries: [], loading: false, error: 'Kunne ikke hente anmeldelser. / Could not load reviews.' }))
  }, [scope, uid, businessId, reviewsEnabled])

  useEffect(() => {
    setPlatform({ uid, entries: [], loading: vintraAccess, error: '' })
    if (!firebaseUser || !vintraAccess) return
    let active = true, busy = false
    const controller = new AbortController()
    const load = async () => {
      if (busy || document.hidden) return
      busy = true
      try {
        const response = await fetch('/api/vintra-admin/feedback', { headers: { Authorization: `Bearer ${await firebaseUser.getIdToken()}` }, cache: 'no-store', signal: controller.signal })
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Kunne ikke hente tilbakemeldinger.')
        if (active) setPlatform(previous => {
          const read = new Map(previous.uid === uid ? previous.entries.filter(entry => entry.seenAt).map(entry => [entry.id, entry.seenAt]) : [])
          const entries = (data.feedback || []).map((entry: VintraFeedback) => ({ ...entry, seenAt: entry.seenAt || read.get(entry.id) }))
          return { uid, entries, loading: false, error: '' }
        })
      } catch (error) {
        if (active) setPlatform(previous => ({ ...previous, uid, loading: false, error: error instanceof Error ? error.message : 'Kunne ikke hente tilbakemeldinger.' }))
      } finally { busy = false }
    }
    void load()
    const timer = window.setInterval(() => void load(), 15000)
    const refresh = () => { void load() }
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    return () => { active = false; controller.abort(); window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); window.removeEventListener('focus', refresh) }
  }, [firebaseUser, uid, vintraAccess])

  const widgetEntries = useMemo(() => !reviewsEnabled || widget.scope !== scope ? [] : widget.entries.filter(entry => !widgetKey || entry.widgetKey === widgetKey), [reviewsEnabled, widget, scope, widgetKey])
  const platformEntries = vintraAccess && platform.uid === uid ? platform.entries : []

  const markSeen = useCallback(async (source: ReviewSource, ids: string[]) => {
    if (!firebaseUser || !ids.length) return
    const key = `${uid}:${source}:${businessId}:${ids.join(',')}`
    if (pending.current.has(key)) return
    pending.current.add(key)
    try {
      const response = await fetch('/api/feedback/seen', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await firebaseUser.getIdToken()}` }, body: JSON.stringify({ source, businessId, ids }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Kunne ikke markere som lest.')
      const selected = new Set(ids)
      if (source === 'platform') setPlatform(previous => previous.uid !== uid ? previous : ({ ...previous, entries: previous.entries.map(entry => selected.has(entry.id) ? { ...entry, seenAt: entry.seenAt || new Date().toISOString(), seenBy: entry.seenBy || uid } : entry) }))
      else setWidget(previous => previous.scope !== scope ? previous : ({ ...previous, entries: previous.entries.map(entry => selected.has(entry.id) ? { ...entry, seenAt: entry.seenAt || new Date(), seenBy: entry.seenBy || uid } : entry) }))
    } finally { pending.current.delete(key) }
  }, [firebaseUser, uid, businessId, scope])

  return { widgetEntries, platformEntries, markSeen,
    widgetLoading: reviewsEnabled && (widget.scope !== scope || widget.loading), platformLoading: vintraAccess && (platform.uid !== uid || platform.loading),
    widgetError: widget.scope === scope ? widget.error : '', platformError: platform.uid === uid ? platform.error : '',
    widgetUnread: widgetEntries.filter(entry => !entry.seenAt).length, platformUnread: platformEntries.filter(entry => !entry.seenAt).length }
}
