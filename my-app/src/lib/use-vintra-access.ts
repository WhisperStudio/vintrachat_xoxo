'use client'

import { useEffect, useState } from 'react'
import type { User } from 'firebase/auth'

// Navigation only. requireVintraAdmin rechecks the current user and claims on every request.
export function useVintraAccess(user: User | null) {
  const [checked, setChecked] = useState<{ uid: string; allowed: boolean } | null>(null)
  const primary = user?.emailVerified && user.email?.toLowerCase() === 'vintrastudio@gmail.com'
  useEffect(() => {
    if (!user?.emailVerified || primary) return
    let active = true
    void user.getIdTokenResult().then(result => result.claims.superAdmin === true).catch(() => false)
      .then(allowed => { if (active) setChecked({ uid: user.uid, allowed }) })
    return () => { active = false }
  }, [user, primary])
  if (!user?.emailVerified) return false
  if (primary) return true
  return user.uid === checked?.uid ? checked.allowed : null
}
