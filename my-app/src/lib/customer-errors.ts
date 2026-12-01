const messages: Record<string, [string, string]> = {
  'auth/email-already-in-use': ['Denne e-postadressen er allerede registrert. Logg inn eller tilbakestill passordet ditt.', 'This email address is already registered. Sign in or reset your password.'],
  'auth/invalid-email': ['Skriv inn en gyldig e-postadresse.', 'Enter a valid email address.'],
  'auth/weak-password': ['Velg et sterkere passord med minst 6 tegn.', 'Choose a stronger password with at least 6 characters.'],
  'auth/invalid-credential': ['E-postadressen eller passordet er feil. Prøv igjen eller tilbakestill passordet.', 'The email address or password is incorrect. Try again or reset your password.'],
  'auth/too-many-requests': ['For mange forsøk. Vent litt før du prøver igjen.', 'Too many attempts. Please wait before trying again.'],
  'auth/network-request-failed': ['Kunne ikke koble til. Sjekk internettilkoblingen og prøv igjen.', 'Could not connect. Check your internet connection and try again.'],
  'auth/user-disabled': ['Kontoen er deaktivert. Kontakt oss for hjelp.', 'This account has been disabled. Contact us for help.'],
  'permission-denied': ['Du har ikke tilgang til denne handlingen. Prøv å logge inn på nytt.', 'You do not have access to this action. Try signing in again.'],
  'unavailable': ['Tjenesten er midlertidig utilgjengelig. Prøv igjen om litt.', 'The service is temporarily unavailable. Please try again shortly.'],
  'auth/expired-action-code': ['Lenken har utløpt. Be om en ny lenke.', 'This link has expired. Request a new link.'],
  'auth/invalid-action-code': ['Lenken er ugyldig eller allerede brukt. Be om en ny lenke.', 'This link is invalid or has already been used. Request a new link.'],
  'verification-delivery': ['Kontoen er opprettet, men vi kunne ikke sende bekreftelsen. Logg inn og be om en ny e-post.', 'Your account was created, but we could not send verification. Sign in and request a new email.'],
}

export function customerErrorCode(error: unknown): string {
  const value = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined
  const raw = typeof value === 'string' ? value : typeof error === 'string' ? error : error instanceof Error ? error.message : ''
  return /^[a-z]+(?:\/[a-z]+)?(?:-[a-z]+)*$/.test(raw) ? raw.slice(0, 100) : raw.match(/(?:auth|firestore)\/[a-z-]+/)?.[0] || 'unknown'
}

export function customerErrorMessage(error: unknown, language: 'no' | 'en' = 'no') {
  let code = customerErrorCode(error).replace(/^firestore\//, '')
  if (['auth/wrong-password', 'auth/user-not-found', 'auth/invalid-login-credentials'].includes(code)) code = 'auth/invalid-credential'
  return (messages[code] || ['Noe gikk galt. Prøv igjen. Kontakt oss hvis problemet fortsetter.', 'Something went wrong. Please try again. Contact us if the problem continues.'])[language === 'no' ? 0 : 1]
}

// Send only a code and a fixed operation name. Never send passwords, tokens or raw messages.
export function reportCustomerError(error: unknown, source: string) {
  if (typeof window === 'undefined') return
  void fetch('/api/customer-errors', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: customerErrorCode(error), source }), keepalive: true,
  }).catch(() => {})
}
