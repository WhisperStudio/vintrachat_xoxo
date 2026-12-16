import { pageMetadata } from '@/lib/page-metadata'
import PolicyPageClient from './PolicyPageClient'

export const metadata = pageMetadata(
  '/policy',
  'Personvern',
  'Slik behandler Vintra personopplysninger på nettstedet, i chatten og ved kundestøtte.',
)

export default function PolicyPage() {
  return <PolicyPageClient />
}
