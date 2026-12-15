/** One rounded arrow shape for navigation and calls to action. */
export default function LandingArrow({ direction = 'right', className = '' }: {
  direction?: 'right' | 'down' | 'up' | 'diagonal'; className?: string
}) {
  return <svg className={'landingArrow ' + className} data-direction={direction} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
}
