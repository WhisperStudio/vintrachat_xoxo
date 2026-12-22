'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { FiArrowUpRight, FiChevronRight, FiLogOut, FiMenu, FiMessageSquare, FiMoon, FiSun, FiX } from 'react-icons/fi'
import { useAuth } from '@/context/AuthContext'
import { useActiveWidgetSelection } from '@/lib/active-widget'
import { headerI18n, useVintraLanguage } from '@/lib/i18n'
import { resolveMainLandingThemePreference, writeMainLandingThemePreference } from '@/lib/main-landing-theme'
import { isVintraAdminEmail } from '@/lib/vintra-admin'
import CompactLanguageSwitch from './CompactLanguageSwitch'
import styles from './header.module.css'

export default function Header() {
  const { firebaseUser, dbUser, business, logout, loading, error } = useAuth()
  const { language } = useVintraLanguage()
  const text = headerI18n[language]
  const router = useRouter()
  const pathname = usePathname()
  const isAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/')
  const isHome = pathname === '/' || pathname === '/landings/main'
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const headerRef = useRef<HTMLElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)

  const widgetList = business?.chatWidgets || []
  const { selectedWidgetKey, setSelectedWidgetKey } = useActiveWidgetSelection(
    dbUser?.businessId,
    widgetList,
    business?.activeChatWidgetKey || business?.chatWidgetKey || ''
  )
  const showWidgetScope = isAdminRoute && firebaseUser && dbUser?.businessId && widgetList.length > 0
  const showInvitationCenter = firebaseUser?.emailVerified && !loading && !error && !dbUser
    && !isVintraAdminEmail(firebaseUser.email)

  const links = firebaseUser
    ? [
        { href: '/admin', label: language === 'no' ? 'Gå til adminpanelet' : 'Go to admin panel' },
        ...(showInvitationCenter ? [{ href: '/invite', label: text.nav.invitations }] : []),
      ]
    : [
        { href: '/landings/auth/chatWidget', label: text.nav.chatWidget },
        { href: '/priser', label: language === 'no' ? 'Priser' : 'Pricing' },
        { href: '/landings/guest/websites', label: text.nav.websites },
      ]

  useEffect(() => {
    setIsMenuOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!isMenuOpen) return

    function closeOutside(event: Event) {
      if (!headerRef.current?.contains(event.target as Node)) setIsMenuOpen(false)
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsMenuOpen(false)
        menuButton.current?.focus()
      }
    }

    function closeOnResize() {
      if (!menuButton.current?.offsetWidth) setIsMenuOpen(false)
    }

    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('focusin', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    window.addEventListener('resize', closeOnResize)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('focusin', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
      window.removeEventListener('resize', closeOnResize)
    }
  }, [isMenuOpen])

  async function handleLogout() {
    setIsMenuOpen(false)
    await logout()
    router.push('/')
  }

  function toggleTheme() {
    writeMainLandingThemePreference(resolveMainLandingThemePreference() === 'night' ? 'day' : 'night')
  }

  return (
    <header className={styles.header} ref={headerRef}>
      <div className={styles.bar}>
        {showWidgetScope ? (
          <label className={styles.widget}>
            <FiMessageSquare aria-hidden />
            <select
              aria-label={language === 'no' ? 'Velg aktiv chatwidget' : 'Select active chat widget'}
              value={selectedWidgetKey}
              onChange={event => setSelectedWidgetKey(event.target.value)}
            >
              {widgetList.map(widget => (
                <option key={widget.widgetKey} value={widget.widgetKey}>{widget.name}</option>
              ))}
            </select>
          </label>
        ) : (
          <Link className={styles.brand} href="/" aria-label={`Vintra · ${text.brandAria}`} onClick={() => setIsMenuOpen(false)}>
            <img src="/image/logo.svg" width="42" height="42" alt="" />
            Vintra
          </Link>
        )}

        <button
          type="button"
          className={styles.toggle}
          ref={menuButton}
          aria-label={isMenuOpen ? text.closeMenu : text.openMenu}
          aria-expanded={isMenuOpen}
          aria-controls="site-navigation"
          onClick={() => setIsMenuOpen(open => !open)}
        >
          {isMenuOpen ? <FiX aria-hidden /> : <FiMenu aria-hidden />}
        </button>

        <div id="site-navigation" className={styles.panel} data-open={isMenuOpen}>
          <nav className={styles.nav} aria-label={text.primaryNav} data-vintra-main-nav>
            {links.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                aria-current={pathname === href || pathname.startsWith(href + '/') ? 'page' : undefined}
                onClick={() => setIsMenuOpen(false)}
              >
                {label}
                <FiChevronRight aria-hidden />
              </Link>
            ))}
          </nav>

          {!isAdminRoute && (
            <div className={styles.preferences}>
              <CompactLanguageSwitch />
              {isHome && (
                <button type="button" className={styles.theme} onClick={toggleTheme}>
                  <span className={styles.night}>
                    <FiMoon aria-hidden />
                    <span>{language === 'no' ? 'Mørk modus' : 'Dark mode'}</span>
                  </span>
                  <span className={styles.day}>
                    <FiSun aria-hidden />
                    <span>{language === 'no' ? 'Lys modus' : 'Light mode'}</span>
                  </span>
                </button>
              )}
            </div>
          )}

          {firebaseUser ? (
            <button type="button" className={styles.account} onClick={handleLogout}>
              <FiLogOut aria-hidden /> {text.actions.logout}
            </button>
          ) : (
            <Link className={styles.account} href="/auth/login" onClick={() => setIsMenuOpen(false)}>
              {text.actions.login}
            </Link>
          )}
        </div>

        {(!firebaseUser || showInvitationCenter) && (
          <Link className={styles.signup} href="/auth/signup" onClick={() => setIsMenuOpen(false)}>
            {firebaseUser ? text.actions.createBusiness : text.actions.createAccount}
            <FiArrowUpRight aria-hidden />
          </Link>
        )}
      </div>
    </header>
  )
}
