'use client'

import LegalDocument, { type LegalSection } from '@/components/legal/LegalDocument'
import { useVintraLanguage, type VintraLanguage } from '@/lib/i18n'

const content: Record<VintraLanguage, { lead: string; sections: LegalSection[] }> = {
  no: {
    lead: 'Her kan du lese hvordan Vintra bruker personopplysningene dine og hvilke rettigheter du har.',
    sections: [
      {
        id: 'about',
        title: 'Hvem vi er',
        body: 'Polyscope Secker driver Vintra. Vi tilbyr nettsider, chatboter og verktøy for kundestøtte. Denne erklæringen gjelder når du besøker nettsidene våre, bruker chatten eller kontakter oss.',
      },
      {
        id: 'roles',
        title: 'Roller og ansvar',
        body: 'Vintra er ansvarlig for behandlingen av personopplysninger på vårt eget nettsted og i vår egen drift og kundestøtte. Når du bruker en chatbot hos en av kundene våre, kan Vintra være databehandler på vegne av kunden.',
        bullets: [
          'Kunden er normalt ansvarlig for personopplysninger som samles gjennom sin egen side eller løsning.',
          'Vintra bistår med drift, lagring og support i tråd med avtale og tilgjengelige funksjoner.',
          'Den konkrete ansvarsfordelingen avhenger av løsningen og avtalen med kunden.',
        ],
      },
      {
        id: 'data',
        title: 'Opplysninger vi behandler',
        body: 'Vi behandler bare opplysninger som er nødvendige for å levere tjenesten eller håndtere support og drift.',
        bullets: [
          'Navn, e-postadresse og telefonnummer når du kontakter oss.',
          'Tekniske opplysninger om nettleser, enhet og IP-adresse, samt logger for drift og sikkerhet.',
          'Meldinger, henvendelser til kundestøtte og innstillinger for chatvinduet.',
          'Språk, tema og andre innstillinger som nettleseren husker for deg.',
        ],
      },
      {
        id: 'purpose',
        title: 'Formål og behandlingsgrunnlag',
        body: 'Vi bruker opplysningene for å levere og forbedre tjenesten, gi kundestøtte og ivareta sikkerheten. Avhengig av formålet kan behandlingen være nødvendig for å levere en avtalt tjeneste, bygge på en berettiget interesse eller skje med ditt samtykke.',
        bullets: [
          'Drift av nettside, widget og administrasjon.',
          'Support, feilretting og kommunikasjon med brukere.',
          'Sikkerhet, overvåking og beskyttelse mot misbruk.',
        ],
      },
      {
        id: 'providers',
        title: 'Lagring og leverandører',
        body: 'Vi bruker Firebase Authentication til innlogging og Firestore til lagring. Cloudflare Workers AI behandler forespørsler til AI-funksjonene våre.',
        bullets: [
          'Vi bruker Google Analytics til å se hvordan besøkende bruker nettstedet. Du finner mer informasjon om lagring i nettleseren på siden om cookies.',
          'Vi kan bruke underleverandører til drift av nettstedet, lagring, kundestøtte og teknisk vedlikehold.',
          'Den konkrete regionen og leverandøren kan variere etter valgt løsning og avtale.',
        ],
      },
      {
        id: 'chat',
        title: 'AI og chat',
        body: 'Vi bruker AI til å svare på spørsmål i chatten. Vi kan lagre samtaler for å forstå sammenhengen og følge opp henvendelsen din. Unngå å dele sensitive opplysninger med mindre det er nødvendig.',
        bullets: [
          'Chatthistorikk kan lagres som en del av drift og support.',
          'AI-svar er veiledende og skal ikke erstatte juridisk, medisinsk eller annen profesjonell rådgivning.',
          'Sentrale sikkerhets- og personvernkrav gjelder for AI- og chatdata på samme måte som for annen behandling.',
        ],
      },
      {
        id: 'retention',
        title: 'Oppbevaring og sletting',
        body: 'Vi beholder opplysninger bare så lenge de er nødvendige for tjenestelevering, support, sikkerhet og eventuelle lovpålagte krav. Når de ikke lenger er nødvendige, slettes eller anonymiseres de innenfor rimelig tid.',
        bullets: [
          'Vi kan beholde driftsdata og opplysninger om supportsaker så lenge tjenesten eller avtalen er aktiv.',
          'Tekniske logger og midlertidige data slettes løpende.',
          'Du kan be om sletting eller korrigering innenfor det som er praktisk og lovlig.',
        ],
      },
      {
        id: 'rights',
        title: 'Dine rettigheter',
        body: 'Du kan be om innsyn, retting, begrensning og sletting i tråd med gjeldende regler. Hvis du mener vi har behandlet opplysningene dine feil, kan du klage til tilsynsmyndigheten.',
        bullets: [
          'Be om innsyn i data vi behandler om deg.',
          'Be om retting av uriktige opplysninger.',
          'Be om sletting der behandling ikke lenger er nødvendig.',
          'Stille spørsmål om hvordan vi bruker data i tjenesten.',
        ],
      },
      {
        id: 'contact',
        title: 'Endringer og kontakt',
        body: 'Vi oppdaterer denne siden når tjenesten, teknologien eller regelverket endres. Kontakt oss hvis du har spørsmål, ønsker innsyn eller vil be om retting eller sletting.',
      },
    ],
  },
  en: {
    lead: 'Learn how Vintra handles your personal data, what rights you have and how to contact us.',
    sections: [
      {
        id: 'about',
        title: 'Who we are',
        body: 'Polyscope Secker operates Vintra. We provide websites, chatbots and customer support tools. This policy applies when you visit our websites, use chat or contact us.',
      },
      {
        id: 'roles',
        title: 'Roles and responsibilities',
        body: 'Vintra is responsible for how we process personal data on our own website and in our operations and support services. When you use a chatbot on a customer website, Vintra may process data on behalf of that customer under an agreement.',
        bullets: [
          'The customer is usually responsible for personal data collected through its own site or solution.',
          'Vintra supports operations, storage, and support in line with the agreement and available functionality.',
          'The exact roles and responsibilities can vary by solution.',
        ],
      },
      {
        id: 'data',
        title: 'Information we process',
        body: 'We process only information that is necessary to provide the service or handle support and operations.',
        bullets: [
          'Contact details such as name, email, and phone number when you use contact or support features.',
          'Technical data such as browser, device, IP address, and logs that support security and operations.',
          'Chat, widget, and support data when a conversation or configuration is stored in the system.',
          'Preferences and browser storage used to remember language, theme, and other necessary settings.',
        ],
      },
      {
        id: 'purpose',
        title: 'Purposes and legal basis',
        body: 'The information is used to operate the service, provide support, maintain security, and improve functionality. The specific legal basis depends on the use case and may include contract, necessary processing for service delivery, legitimate interest, or consent where relevant.',
        bullets: [
          'Operation of the website, widget, and admin experience.',
          'Support, troubleshooting, and user communication.',
          'Security, monitoring, and protection against misuse.',
        ],
      },
      {
        id: 'providers',
        title: 'Storage and providers',
        body: 'We use Firebase Authentication for sign-in and Firestore for storage. Cloudflare Workers AI processes requests for our AI features.',
        bullets: [
          'We use Google Analytics to understand how visitors use the site. See our cookies page for details about browser storage.',
          'Sub-processors may be used for hosting, storage, support, and technical maintenance.',
          'The specific region and provider can vary by setup and agreement.',
        ],
      },
      {
        id: 'chat',
        title: 'AI and chat',
        body: 'We use AI to answer questions in chat. We may store conversations to keep track of the context and follow up on your request. Please avoid sharing sensitive information unless necessary.',
        bullets: [
          'Chat history may be stored as part of operations and support.',
          'AI responses are guidance only and should not replace legal, medical, or other professional advice.',
          'Core privacy and security requirements apply to AI and chat data the same way as to other processing.',
        ],
      },
      {
        id: 'retention',
        title: 'Retention and deletion',
        body: 'We retain information only as long as it is necessary for service delivery, support, security, and any legal requirements. When it is no longer needed, it is deleted or anonymized within a reasonable period.',
        bullets: [
          'Active operations and support data may be retained while the service or agreement is active.',
          'Temporary logs and technical data are removed on an ongoing basis.',
          'You can request deletion or correction where that is practical and lawful.',
        ],
      },
      {
        id: 'rights',
        title: 'Your rights',
        body: 'You have rights to access, correction, restriction, and deletion under applicable law. You may also file a complaint with relevant supervisory authorities if you believe the processing is incorrect.',
        bullets: [
          'Request access to the data we process about you.',
          'Request correction of inaccurate information.',
          'Request deletion where processing is no longer necessary.',
          'Ask questions about how we use your data.',
        ],
      },
      {
        id: 'contact',
        title: 'Changes and contact',
        body: 'We update this page when our service, technology or legal requirements change. Contact us if you have questions or want to request access, correction or deletion.',
      },
    ],
  },
}

export default function PolicyPageClient() {
  const { language } = useVintraLanguage()
  return <LegalDocument language={language} documentType="privacy" {...content[language]} />
}
