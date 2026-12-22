import type { MetadataRoute } from 'next'
import { siteConfig } from '@/lib/site-config'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: siteConfig.name,
    short_name: siteConfig.name,
    description: siteConfig.description,
    start_url: '/',
    display: 'standalone',
    background_color: '#F4F8FA',
    theme_color: '#087F70',
    icons: [
      {
        src: '/image/favicon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
      {
        src: '/image/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/image/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  }
}
