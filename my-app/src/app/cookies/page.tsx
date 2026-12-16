import type { Metadata } from 'next'
import CookiePageClient from './CookiePageClient'
import { siteConfig } from '@/lib/site-config'

export const metadata: Metadata = {
  title: 'Cookies',
  description: 'Se hva Vintra lagrer i nettleseren, hvorfor vi gjør det og hvordan du kan slette data.',
  alternates: {
    canonical: '/cookies',
  },
  openGraph: {
    title: 'Cookies',
    description: 'Se hva Vintra lagrer i nettleseren, hvorfor vi gjør det og hvordan du kan slette data.',
    url: `${siteConfig.url}/cookies`,
  },
}

export default function CookiePage() {
  return <CookiePageClient />
}
