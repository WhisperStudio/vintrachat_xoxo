import { pageMetadata } from '@/lib/page-metadata'
import ChatWidgetBuilder from './ChatWidgetBuilder'

export const metadata = pageMetadata(
  '/landings/auth/chatWidget',
  'Lag din egen AI-chatbot',
  'Tilpass chatboten til bedriften din. Legg inn informasjon, velg utseende og prøv hvordan chatboten svarer på spørsmål.',
)

export default function Page() { return <ChatWidgetBuilder /> }
