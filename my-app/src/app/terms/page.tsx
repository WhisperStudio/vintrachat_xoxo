import { pageMetadata } from '@/lib/page-metadata'
import TermsPageClient from './TermsPageClient'

export const metadata = pageMetadata(
  '/terms',
  'Bruksvilkår',
  'Les om vilkårene for å bruke Vintra, ansvaret for eget innhold og hvordan du får hjelp.',
)

export default function TermsPage() {
  return <TermsPageClient />
}
