import type { MetadataRoute } from 'next'
import { absoluteUrl } from '@/lib/site-config'

export default function sitemap(): MetadataRoute.Sitemap {
  // Keep only public, indexable URLs. Never stamp unchanged pages with the build date.
  return ['/', '/priser', '/landings/auth/chatWidget', '/policy', '/terms'].map(path => ({
    url: absoluteUrl(path),
  }))
}
