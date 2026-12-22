import type { Metadata } from 'next'
import './globals.css'
import './fonts.css'
import { AuthProvider } from '@/context/AuthContext'
import { LanguageProvider } from '@/context/LanguageContext'
import AppShell from '@/components/AppShell'
import ThemePreferenceSync from '@/components/ThemePreferenceSync'
import { absoluteUrl, siteConfig } from '@/lib/site-config'
import StyledComponentsRegistry from '@/lib/styled-components-registry'

const homeTitle = `${siteConfig.name} – ${siteConfig.tagline}`

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.publicUrl),
  icons: {
    icon: { url: '/image/favicon.svg', type: 'image/svg+xml', sizes: 'any' },
    shortcut: '/image/favicon.svg',
    apple: { url: '/image/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
  },
  title: {
    default: homeTitle,
    template: `%s | ${siteConfig.name}`,
  },
  description: siteConfig.description,
  applicationName: siteConfig.name,
  publisher: siteConfig.name,
  creator: siteConfig.name,
  category: 'technology',
  referrer: 'origin-when-cross-origin',
  keywords: [
    siteConfig.name,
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
    url: siteConfig.publicUrl,
    siteName: siteConfig.name,
    title: homeTitle,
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
    title: homeTitle,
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
