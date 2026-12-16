import type { Metadata } from 'next'
import { absoluteUrl, siteConfig } from './site-config'

// Always advertise the public domain, including on local and preview builds.
export function pageMetadata(path: string, title: string, description: string, index = true): Metadata {
  const url = absoluteUrl(path)
  const fullTitle = `${title} | ${siteConfig.name}`
  const images = [absoluteUrl('/opengraph-image')]
  return {
    title,
    description,
    alternates: { canonical: url },
    ...(!index && { robots: { index: false, follow: true } }),
    openGraph: {
      type: 'website',
      locale: siteConfig.locale,
      siteName: siteConfig.name,
      title: fullTitle,
      description,
      url,
      images,
    },
    twitter: { card: 'summary_large_image', title: fullTitle, description, images },
  }
}
