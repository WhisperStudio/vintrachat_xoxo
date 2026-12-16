import type { Metadata } from 'next'
import PolicyPageClient from './PolicyPageClient'

export const metadata: Metadata = {
  title: 'Personvern',
  description: 'Slik behandler Vintra personopplysninger på nettstedet, i chatten og ved kundestøtte.',
  alternates: {
    canonical: '/policy',
  },
}

export default function PolicyPage() {
  return <PolicyPageClient />
}
