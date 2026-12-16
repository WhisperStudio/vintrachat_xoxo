'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { FiArrowLeft, FiArrowUp, FiArrowUpRight, FiCalendar, FiChevronDown, FiList, FiMail, FiPhone, FiPrinter } from 'react-icons/fi'
import { siteConfig } from '@/lib/site-config'
import type { VintraLanguage } from '@/lib/i18n'
import Coast from './Coast'
import styles from './LegalDocument.module.css'

export type LegalSection = {
  id: string
  title: string
  body: string
  bullets?: string[]
}

const documents = {
  privacy: { href: '/policy', no: 'Personvern', en: 'Privacy policy', scene: 'lighthouse' },
  cookies: { href: '/cookies', no: 'Cookies', en: 'Cookies', scene: 'cabin' },
  terms: { href: '/terms', no: 'Vilkår', en: 'Terms of use', scene: 'sailboat' },
} as const

type Props = {
  language: VintraLanguage
  documentType: keyof typeof documents
  lead: string
  sections: LegalSection[]
}

export default function LegalDocument({ language, documentType, lead, sections }: Props) {
  const no = language === 'no'
  const current = documents[documentType]
  const title = current[language]
  const contents = no ? 'På denne siden' : 'On this page'
  const [active, setActive] = useState(sections[0].id)
  const article = useRef<HTMLElement>(null)
  const menu = useRef<HTMLDetailsElement>(null)

  useEffect(() => {
    const headings = Array.from(article.current!.querySelectorAll('h2'))
    function trackSection() {
      const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2
      const passed = headings.filter(heading => heading.getBoundingClientRect().top <= 170)
      setActive((atEnd ? headings.at(-1) : passed.at(-1) || headings[0])!.id)
    }
    trackSection()
    window.addEventListener('scroll', trackSection, { passive: true })
    window.addEventListener('resize', trackSection)
    return () => {
      window.removeEventListener('scroll', trackSection)
      window.removeEventListener('resize', trackSection)
    }
  }, [sections])

  const links = (
    <ol className={styles.links}>
      {sections.map(section => (
        <li key={section.id}>
          <a href={`#${section.id}`} aria-current={active === section.id ? 'location' : undefined}
            onClick={() => { if (menu.current) menu.current.open = false }}>
            {section.title}
          </a>
        </li>
      ))}
    </ol>
  )

  return (
    <main id="top" className={styles.document} lang={language}>
      <div className={styles.hero}>
        <Coast scene={current.scene} />
        <div className={styles.wrap}>
          <Link className={styles.back} href="/"><FiArrowLeft />{no ? 'Til forsiden' : 'Back to home'}</Link>
          <h1>{title}</h1>
          <p>{lead}</p>
          <div className={styles.meta}>
            <span><FiCalendar />{no ? 'Sist oppdatert' : 'Last updated'} <time dateTime="2026-12-16">{no ? '16. desember 2026' : '16 December 2026'}</time></span>
            <button type="button" onClick={() => window.print()}><FiPrinter />{no ? 'Skriv ut' : 'Print'}</button>
          </div>
        </div>
      </div>
      <div className={`${styles.wrap} ${styles.body}`}>
        <nav className={styles.toc} aria-label={contents}>
          <div className={styles.desktop}>
            <div className={styles.caption}><FiList />{contents}</div>
            {links}
          </div>
          <details ref={menu} className={styles.mobile}>
            <summary><FiList />{contents}<FiChevronDown /></summary>
            {links}
          </details>
        </nav>

        <article ref={article} className={styles.article} aria-label={title}>
          {sections.map(({ id, title, body, bullets }, index) => (
            <section key={id} aria-labelledby={id}>
              <h2 id={id} tabIndex={-1}>
                <span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>{title}
              </h2>
              <p>{body}</p>
              {bullets && <ul>{bullets.map(item => <li key={item}>{item}</li>)}</ul>}
              {documentType === 'terms' && id === 'content' && (
                <Link className={styles.reference} href="/policy">
                  {no ? 'Slik behandler vi personopplysninger' : 'How we handle personal data'} <FiArrowUpRight />
                </Link>
              )}
              {id === 'providers' && (
                <Link className={styles.reference} href="/cookies">
                  {no ? 'Les om cookies' : 'Read about cookies'} <FiArrowUpRight />
                </Link>
              )}
              {id === 'categories' && (
                <a className={styles.reference} href={`https://support.google.com/analytics/answer/11397207?hl=${no ? 'no' : 'en'}`}>
                  {no ? 'Slik bruker Google Analytics cookies' : 'How Google Analytics uses cookies'} <FiArrowUpRight />
                </a>
              )}
              {id === 'contact' && (
                <address className={styles.contact}>
                  <a href={`mailto:${siteConfig.contact.email}`}><FiMail />{siteConfig.contact.email}</a>
                  <a href={`tel:${siteConfig.contact.phone}`}><FiPhone />{siteConfig.contact.phoneDisplay}</a>
                  <span>Polyscope Secker ({no ? 'enkeltmannsforetak' : 'sole proprietorship'})</span>
                  <span>{no ? 'Vi svarer på norsk og engelsk.' : 'We respond in Norwegian and English.'}</span>
                </address>
              )}
            </section>
          ))}
          <footer className={styles.footer}>
            {Object.values(documents).filter(doc => doc !== current).map(doc => (
              <Link key={doc.href} href={doc.href}>{doc[language]}<FiArrowUpRight /></Link>
            ))}
            <a href="#top">{no ? 'Til toppen' : 'Back to top'}<FiArrowUp /></a>
          </footer>
        </article>
      </div>
    </main>
  )
}
