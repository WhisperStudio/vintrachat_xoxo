'use client'

import { useEffect, useState } from 'react'
import { FiShield } from 'react-icons/fi'
import { useAuth } from '@/context/AuthContext'

type Grant = { enabled: boolean; revision: string }

export default function VintraAccess({ businessId, no }: { businessId: string; no: boolean }) {
  const { firebaseUser, business } = useAuth()
  const [grant, setGrant] = useState<Grant | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const url = '/api/admin/vintra-access?businessId=' + encodeURIComponent(businessId)

  useEffect(() => {
    if (!firebaseUser) return
    let active = true
    setError('')
    void firebaseUser.getIdToken().then(token => fetch(url, { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' }))
      .then(async res => {
        const data = await res.json()
        if (!res.ok) throw new Error(data.error)
        if (active) setGrant(data)
      }).catch(e => { if (active) setError(e.message) })
    return () => { active = false }
  }, [firebaseUser, url, reload])

  async function toggle() {
    if (!firebaseUser || !grant || saving) return
    setSaving(true)
    setError('')
    try {
      const res = await fetch(url, { method: 'PUT', headers: { Authorization: 'Bearer ' + await firebaseUser.getIdToken(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !grant.enabled, revision: grant.revision }) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setGrant(data)
    } catch (e) { setError(e instanceof Error ? e.message : 'Prøv igjen') }
    finally { setSaving(false) }
  }

  return <section className="adminSettingsSection" id="vintra-access">
    <div className="adminSettingsSectionHeader">
      <div>
        <h2><FiShield aria-hidden /> {no ? 'Fullmakt til Vintra' : 'Vintra support access'}</h2>
        <strong>{business?.name}</strong>
        <p>{no ? 'Gi Vintra-teamet tilgang til å se, teste og publisere endringer i bedriftens chatboter, inkludert innhold, kontaktopplysninger og godkjente nettsider. Fullmakten gjelder til du slår den av. Lagrede endringer beholdes.' : 'Let the Vintra team view, test and publish changes to your chatbots, including content, contact details and approved sites. Access lasts until you turn it off. Saved changes remain.'}</p>
      </div>
    </div>
    <button type="button" className="adminSettingsLinkButton" role="switch" aria-checked={!!grant?.enabled}
      aria-label={no ? 'Fullmakt til Vintra' : 'Vintra support access'} disabled={saving || !grant || !!error} onClick={toggle}>
      <span aria-hidden style={{ display: 'inline-flex', width: 38, padding: 3, borderRadius: 20, background: grant?.enabled ? '#09866e' : '#798898', justifyContent: grant?.enabled ? 'flex-end' : 'flex-start' }}>
        <span style={{ borderRadius: '50%', background: 'white', width: 16, height: 16 }} />
      </span>
      {saving || !grant ? '…' : grant.enabled ? (no ? 'På · Trekk tilbake fullmakt' : 'On · Revoke access') : (no ? 'Av · Gi fullmakt' : 'Off · Grant access')}
    </button>
    {error && <p role="alert">{error} <button type="button" onClick={() => setReload(v => v + 1)}>{no ? 'Prøv igjen' : 'Retry'}</button></p>}
  </section>
}
