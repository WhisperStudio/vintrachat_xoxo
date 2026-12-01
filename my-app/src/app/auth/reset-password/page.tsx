import LoadingAnimation from '@/components/LoadingAnimation'
import { Suspense } from 'react'
import ResetPasswordClient from './ResetPasswordClient'

export const dynamic = 'force-dynamic'

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<LoadingAnimation placement="page" label="Laster..." />}>
      <ResetPasswordClient />
    </Suspense>
  )
}