'use client'

import { useState } from 'react'
import { FiCode, FiCopy, FiDownload } from 'react-icons/fi'
import { siteConfig } from '@/lib/site-config'

const formats = ['HTML', 'JavaScript', 'TypeScript', 'React'] as const
type Format = typeof formats[number]

export default function WidgetInstallGuide({ widgetKey, no, busy, run, onCopied }: {
  widgetKey: string; no: boolean; busy: boolean
  run: (action: () => Promise<void>) => Promise<boolean>
  onCopied: () => void
}) {
  const [format, setFormat] = useState<Format>('HTML')
  const [developerOptions, setDeveloperOptions] = useState(false)
  const src = `https://chat.vintrastudio.com/widget/${encodeURIComponent(widgetKey)}.js`
  const loader = (typed: boolean) => `const script${typed ? ': HTMLScriptElement' : ''} = document.createElement('script');\nscript.src = '${src}';\nscript.async = true;\ndocument.body.appendChild(script);`
  const examples: Record<Format, string> = {
    HTML: `<script src="${src}" async></script>`,
    JavaScript: loader(false),
    TypeScript: loader(true),
    React: `'use client';\n\nimport { useEffect } from 'react';\n\nexport default function VintraChat() {\n  useEffect(() => {\n    ${loader(false).replaceAll('\n', '\n    ')}\n    return () => { script.remove(); };\n  }, []);\n\n  return null;\n}`,
  }
  const instructions: Record<Format, string> = no ? {
    HTML: 'Lim inn koden rett før </body> i HTML-filen, eller i nettsidebyggerens felt for egendefinert kode i bunnteksten. Legg den i en felles mal hvis chatten skal vises på alle sider.',
    JavaScript: 'Legg dette i JavaScript-filen som kjøres i nettleseren. Kjør koden etter at siden er lastet, slik at document.body finnes.',
    TypeScript: 'Legg dette i TypeScript-koden for nettsiden. Koden må kjøres i nettleseren etter at siden er lastet, ikke på serveren.',
    React: 'Lagre som VintraChat.jsx eller VintraChat.tsx og legg <VintraChat /> én gang i appens felles layout. I Next.js skal komponenten være en klientkomponent, som vist her.',
  } : {
    HTML: 'Paste this just before </body> in your HTML file, or in your website builder’s custom footer code field. Use a shared template to show the chat on every page.',
    JavaScript: 'Add this to the JavaScript file that runs in the browser. Run it after the page has loaded so document.body exists.',
    TypeScript: 'Add this to your website’s TypeScript code. Run it in the browser after the page has loaded, rather than on the server.',
    React: 'Save as VintraChat.jsx or VintraChat.tsx and render <VintraChat /> once in your shared app layout. In Next.js, use a client component as shown here.',
  }
  const selectedFormat = developerOptions ? format : 'HTML'
  const code = examples[selectedFormat]
  const installationEmail = `mailto:?subject=${encodeURIComponent(no ? 'Hjelp med å legge chatten på nettsiden' : 'Help adding chat to our website')}&body=${encodeURIComponent(no ? `Hei! Kan du hjelpe oss med å legge Vintra-chatten på nettsiden?\n\nLegg denne koden i nettsidens felles bunntekst, og publiser nettsiden:\n\n${examples.HTML}\n\nVi legger inn nettsideadressen i Vintra under Oversikt og publisering. Bruk bare én installasjon av chatten. Takk for hjelpen!` : `Hi! Could you help us add Vintra chat to our website?\n\nAdd this code to the shared website footer, then publish the website:\n\n${examples.HTML}\n\nWe will allow our website address in Vintra under Overview and publishing. Please install the chat only once. Thank you!`)}`
  return <section className="widgetStudioCard widgetInstallGuide">
    <div className="widgetStudioCardHeading"><span className="widgetStudioIcon"><FiCode aria-hidden="true" /></span><div><h2>{no ? 'Legg chatten på nettsiden din' : 'Add chat to your website'}</h2><p>{no ? 'Gjør dette selv, eller gi koden til den som hjelper deg med nettsiden. Du trenger bare å installere chatten én gang.' : 'Do this yourself, or give the code to the person who helps with your website. You only need to install chat once.'}</p></div></div>
    <aside className="widgetInstallDelegate"><div><h3>{no ? 'Har noen andre ansvar for nettsiden?' : 'Does someone else manage your website?'}</h3><p>{no ? 'Åpne en ferdig e-post med koden og en kort forklaring. Velg mottaker i e-postprogrammet ditt før du sender.' : 'Open a prepared email with the code and short instructions. Choose a recipient in your email app before sending.'}</p></div><a href={installationEmail}>{no ? 'Klargjør e-post til netthjelperen' : 'Prepare email for your website helper'}</a></aside>
    <ol className="widgetInstallSteps">
      <li><strong>{no ? 'Lagre assistenten' : 'Save your assistant'}</strong><p>{no ? 'Lagre innhold og design under Assistenten før du installerer.' : 'Save your content and design under Assistant before installing.'}</p></li>
      <li><strong>{no ? 'Legg til nettsideadressen' : 'Add your website address'}</strong><p>{no ? 'Skriv adressen, for eksempel din-bedrift.no, i feltet «Nettsideadresser som kan bruke chatten» lenger ned på denne siden. Husk å lagre.' : 'Enter your address, for example your-company.com, in the allowed website addresses field further down this page. Remember to save.'}</p></li>
      <li><strong>{no ? 'Legg inn koden og publiser' : 'Add the code and publish'}</strong><p>{no ? 'Bruk én av variantene under, publiser nettsiden og åpne den på nytt for å prøve chatten. Senere lagrede endringer vises uten at du må lime inn koden på nytt.' : 'Use one of the options below, publish your website and reload it to try the chat. Future saved changes appear without replacing the code.'}</p></li>
    </ol>
    <details className="widgetInstallDeveloper" open={developerOptions} onToggle={event => setDeveloperOptions(event.currentTarget.open)}><summary>{no ? 'For utviklere: andre kodevarianter' : 'For developers: other code formats'}</summary><div className="widgetInstallFormats" role="group" aria-label={no ? 'Velg kodeeksempel' : 'Choose code example'}>{formats.map(item => <button type="button" key={item} aria-pressed={format === item} onClick={() => setFormat(item)}>{item}</button>)}</div></details>
    <p className="widgetInstallInstruction">{developerOptions ? instructions[selectedFormat] : (no ? 'Kopier koden under. I verktøyet der du redigerer nettsiden, finner du vanligvis et felt for «Egendefinert kode» eller «Custom code». Legg koden i bunnteksten, slik at chatten kan vises på alle sider, og publiser nettsiden. Finner du ikke feltet? Bruk e-posten over eller kontakt oss under.' : 'Copy the code below. In your website editor, look for a field called “Custom code”. Add it to the footer so chat can appear on every page, then publish your website. Cannot find the field? Use the email above or contact us below.')}</p>
    <pre className="widgetStudioCode" tabIndex={0} aria-label={`${selectedFormat} ${no ? 'kodeeksempel' : 'code example'}`}><code>{code}</code></pre>
    <div className="widgetStudioActions"><button type="button" disabled={!widgetKey || busy} onClick={() => void run(async () => { await navigator.clipboard.writeText(code); onCopied() })}><FiCopy aria-hidden="true" />{no ? 'Kopier kode' : 'Copy code'}</button><button type="button" className="secondary" disabled={!widgetKey} onClick={() => {
      const extension = { HTML: 'html', JavaScript: 'js', TypeScript: 'ts', React: 'tsx' }[selectedFormat]
      const url = URL.createObjectURL(new Blob([code], { type: 'text/plain;charset=utf-8' }))
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = `vintra-chat-widget.${extension}`; anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    }}><FiDownload aria-hidden="true" />{no ? 'Last ned' : 'Download'}</button></div>
    <aside className="widgetInstallHelp"><h3>{no ? 'Trenger du hjelp med oppsettet?' : 'Need help getting set up?'}</h3><p>{no ? 'Bare kontakt oss, så hjelper vi deg med å få chatten på plass. Fortell gjerne hvilken nettside eller plattform du bruker.' : 'Just contact us and we’ll help you get the chat running. Let us know which website or platform you use.'}</p><a href={`mailto:${siteConfig.contact.email}`}>{no ? 'Kontakt oss' : 'Contact us'} · {siteConfig.contact.email}</a><p>{no ? 'Du kan også spørre chatbotten vår om hjelp med oppsettet.' : 'You can also ask our chatbot for help with setup.'}</p><p>{no ? 'Vises ikke chatten? Sjekk at riktig domene er tillatt under Synlighet, at koden er publisert, og at du ikke har installert flere varianter samtidig.' : 'Chat not showing? Check that your domain is allowed under Visibility, that the code is published, and that you have installed only one option.'}</p></aside>
  </section>
}
