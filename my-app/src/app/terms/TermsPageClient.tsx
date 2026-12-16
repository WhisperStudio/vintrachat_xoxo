'use client'

import LegalDocument, { type LegalSection } from '@/components/legal/LegalDocument'
import { useVintraLanguage, type VintraLanguage } from '@/lib/i18n'

const content: Record<VintraLanguage, { lead: string; sections: LegalSection[] }> = {
  no: {
    lead: 'Her finner du vilkårene for å bruke Vintras nettsted, administrasjonspanel, chat og kundestøtte.',
    sections: [
      {
        id: 'service',
        title: 'Om tjenesten',
        body: 'Polyscope Secker driver Vintra. I administrasjonspanelet kan du sette opp et chatvindu og koble det til nettstedet ditt eller andre kanaler.',
      },
      {
        id: 'content',
        title: 'Ditt ansvar',
        body: 'Du har ansvar for opplysninger, dokumenter og tekster du legger inn eller gjør tilgjengelige i Vintra. Det gjelder også innstillingene du velger for tjenesten.',
        bullets: [
          'Bruk tjenesten i tråd med gjeldende lover og avtaler.',
          'Del bare sensitive personopplysninger i chatten når det er nødvendig, og begrens det du deler.',
          'Vær oppmerksom på at vi kan lagre innhold i forbindelse med drift og kundestøtte.',
        ],
      },
      {
        id: 'agreements',
        title: 'Egne avtaler',
        body: 'Hvis Vintra drifter en løsning for bedriften din eller har tilpasset den til dine behov, kan det gjelde egne avtaler eller vilkår.',
      },
      {
        id: 'changes',
        title: 'Endringer og tilgjengelighet',
        body: 'Vi kan endre funksjoner, grensesnitt og oppsett eller sette funksjoner på pause når det er nødvendig for drift, sikkerhet, kundestøtte eller forbedring av tjenesten. Vi oppdaterer vilkårene ved behov. Den nyeste versjonen gjelder.',
      },
      {
        id: 'contact',
        title: 'Kontakt og kundestøtte',
        body: 'Har du spørsmål om vilkårene, trenger du hjelp med tjenesten eller ønsker du en egen avtale? Ta kontakt på e-post eller telefon.',
      },
    ],
  },
  en: {
    lead: 'These terms cover the Vintra website, dashboard, chat widgets and customer support.',
    sections: [
      {
        id: 'service',
        title: 'About the service',
        body: 'Polyscope Secker operates Vintra. You can use the dashboard to set up a chat widget and connect it to your website or other channels.',
      },
      {
        id: 'content',
        title: 'Your responsibilities',
        body: 'You are responsible for the information, documents and text you add or make available through Vintra. This also applies to the settings you choose.',
        bullets: [
          'Use the service in accordance with applicable laws and agreements.',
          'Only share sensitive personal information in chat when necessary, and limit what you share.',
          'We may store content to operate the service and provide customer support.',
        ],
      },
      {
        id: 'agreements',
        title: 'Separate agreements',
        body: 'If Vintra operates a solution for your business or has tailored it to your needs, separate agreements or terms may apply.',
      },
      {
        id: 'changes',
        title: 'Changes and availability',
        body: 'We may change features, interfaces and settings or pause features when needed to operate, secure, support or improve the service. We update these terms as needed. The latest version applies.',
      },
      {
        id: 'contact',
        title: 'Contact and support',
        body: 'If you have questions about the terms, need help using Vintra or want to discuss a separate agreement, contact us by email or phone.',
      },
    ],
  },
}

export default function TermsPageClient() {
  const { language } = useVintraLanguage()
  return <LegalDocument language={language} documentType="terms" {...content[language]} />
}
