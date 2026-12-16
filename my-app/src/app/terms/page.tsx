import type { Metadata } from 'next'
import TermsPageClient from './TermsPageClient'

export const metadata: Metadata = {
  title: 'Bruksvilkår',
  description: 'Les om vilkårene for å bruke Vintra, ansvaret for eget innhold og hvordan du får hjelp.',
  alternates: {
    canonical: '/terms',
  },
}

export default function TermsPage() {
  return <TermsPageClient />
}
