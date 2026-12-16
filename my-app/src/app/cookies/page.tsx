import { pageMetadata } from '@/lib/page-metadata'
import CookiePageClient from './CookiePageClient'

export const metadata = pageMetadata(
  '/cookies',
  'Cookies',
  'Se hva Vintra lagrer i nettleseren, hvorfor vi gjør det og hvordan du kan slette data.',
  false,
)

export default function CookiePage() {
  return <CookiePageClient />
}
