import type { Metadata } from 'next'
import './globals.css'
import { AuthProvider } from '@/context/AuthContext'
import { LanguageProvider } from '@/context/LanguageContext'
import AppShell from '@/components/AppShell'
import ThemePreferenceSync from '@/components/ThemePreferenceSync'
import { absoluteUrl, siteConfig } from '@/lib/site-config'
import StyledComponentsRegistry from '@/lib/styled-components-registry'

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  icons: {
    icon: '/image/logo.png',
    shortcut: '/image/logo.png',
    apple: '/image/logo.png',
  },
  title: {
    default: `${siteConfig.tagline} | Vintra`,
    template: '%s | Vintra',
  },
  description: siteConfig.description,
  applicationName: siteConfig.name,
  publisher: siteConfig.legalName,
  creator: siteConfig.legalName,
  category: 'technology',
  referrer: 'origin-when-cross-origin',
  keywords: [
    'Vintra',
    'Vintra Studio',
    'Vintra chatbot',
    'chatbot for bedrifter',
    'chatbot til nettside',
    'kundeservice',
    'AI chatbot',
  ],
  openGraph: {
    type: 'website',
    locale: siteConfig.locale,
    url: siteConfig.url,
    siteName: siteConfig.name,
    title: `${siteConfig.tagline} | Vintra`,
    description: siteConfig.description,
    images: [
      {
        url: absoluteUrl('/opengraph-image'),
        width: 1200,
        height: 630,
        alt: siteConfig.tagline,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${siteConfig.tagline} | Vintra`,
    description: siteConfig.description,
    images: [absoluteUrl('/opengraph-image')],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="no">
      <body>
        <ThemePreferenceSync />
        <StyledComponentsRegistry>
          <AuthProvider>
            <LanguageProvider>
              <AppShell>{children}</AppShell>
            </LanguageProvider>
          </AuthProvider>
        </StyledComponentsRegistry>
      </body>
    </html>
  )
}
