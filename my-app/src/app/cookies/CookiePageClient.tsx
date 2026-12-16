'use client'

import LegalDocument, { type LegalSection } from '@/components/legal/LegalDocument'
import { useVintraLanguage, type VintraLanguage } from '@/lib/i18n'

const content: Record<VintraLanguage, { lead: string; sections: LegalSection[] }> = {
  no: {
    lead: 'Her ser du hva Vintra lagrer i nettleseren din, hvorfor vi gjør det og hvordan du kan slette det.',
    sections: [
      {
        id: 'storage',
        title: 'Hva lagrer vi?',
        body: 'Nettleseren kan lagre små mengder informasjon på enheten din. Vintra bruker blant annet lokal lagring (localStorage) for å huske valg du har gjort.',
        bullets: [
          'Språk og tema du har valgt på nettstedet.',
          'Utkast til meldinger du ennå ikke har sendt.',
          'Informasjon om chatvinduet og den pågående samtalen.',
        ],
      },
      {
        id: 'purpose',
        title: 'Hvorfor lagrer vi dette?',
        body: 'Når du kommer tilbake, kan du bruke samme språk og tema som sist. Hvis du bytter side mens du skriver, kan chatvinduet hente frem utkastet slik at du slipper å begynne på nytt.',
      },
      {
        id: 'categories',
        title: 'Typer lagring',
        body: 'Informasjonskapsler (cookies) og lokal lagring er to måter å lagre informasjon i nettleseren på.',
        bullets: [
          'Funksjonell lagring hjelper nettstedet og chatten med å huske innstillinger og holde oversikt over en samtale.',
          'Vi bruker Google Analytics for å forstå hvordan besøkende bruker nettstedet. Informasjonskapselen _ga skiller besøkende fra hverandre. _ga_130FHQ5Y4E holder oversikt over besøksøkten.',
        ],
      },
      {
        id: 'manage',
        title: 'Slik styrer du lagringen',
        body: 'Du kan slette lagrede data eller begrense hva nettstedet får lagre. Navnene på valgene varierer mellom nettlesere.',
        bullets: [
          'Åpne innstillingene for personvern i nettleseren.',
          'Finn oversikten over informasjonskapsler og nettstedsdata, og søk etter nettstedet du besøkte.',
          'Velg hvilke data du vil slette eller blokkere. Da kan du miste utkast og lagrede valg, og enkelte funksjoner kan virke dårligere.',
        ],
      },
      {
        id: 'contact',
        title: 'Kontakt oss',
        body: 'Har du spørsmål om informasjonskapsler eller lagring i nettleseren? Ta kontakt med oss på e-post eller telefon.',
      },
    ],
  },
  en: {
    lead: 'Find out what Vintra stores in your browser, why we use it and how to clear it.',
    sections: [
      {
        id: 'storage',
        title: 'What we store',
        body: 'Your browser can save small amounts of information on your device. Vintra uses browser storage, including localStorage, to remember your choices.',
        bullets: [
          'Your preferred language and theme.',
          'Draft messages you have not sent yet.',
          'Information about the chat window and your current conversation.',
        ],
      },
      {
        id: 'purpose',
        title: 'Why we store it',
        body: 'When you return, the site can use the same language and theme you chose last time. If you switch pages while writing, the chat window can restore your draft so you can carry on where you left off.',
      },
      {
        id: 'categories',
        title: 'Types of storage',
        body: 'Cookies and local storage are two ways to save information in your browser.',
        bullets: [
          'Functional storage helps the website and chat remember your settings and keep track of a conversation.',
          'We use Google Analytics to understand how visitors use the site. The _ga cookie distinguishes visitors. The _ga_130FHQ5Y4E cookie keeps track of the current session.',
        ],
      },
      {
        id: 'manage',
        title: 'Manage browser storage',
        body: 'You can clear saved data or limit what this site can store. The names of the settings vary by browser.',
        bullets: [
          'Open the privacy settings in your browser.',
          'Find the list of cookies and site data, then search for the site you visited.',
          'Choose which data to remove or block. You may lose saved preferences or drafts, and some features may stop working as expected.',
        ],
      },
      {
        id: 'contact',
        title: 'Contact us',
        body: 'If you have questions about cookies or browser storage, you can reach us by email or phone.',
      },
    ],
  },
}

export default function CookiePageClient() {
  const { language } = useVintraLanguage()
  return <LegalDocument language={language} documentType="cookies" {...content[language]} />
}
