'use client'

import VintraGuide from './VintraGuide'

export default function AccountStudioGuide({ step, no, busy, editing, onStep, onSkip, onSave }: { step: number; no: boolean; busy: boolean; editing: boolean; onStep: (step: number) => void; onSkip: () => void; onSave: () => void }) {
  const copy = no ? [
    ['Din assistent, steg for steg', 'Valget ditt er lagt inn som et utgangspunkt. Vi går gjennom bedriften, svarstil, moduler og design. Du kan stoppe omvisningen og fortsette på egen hånd.'],
    ['Fortell om bedriften', 'Åpne Min bedrift, fyll ut navn, bransje og hva dere tilbyr. Du kan hente et forslag fra nettsiden. Se over innholdet og lagre modulen før du går videre.'],
    ['Velg hvordan assistenten svarer', 'Åpne Svarstil og regler. Gode standarder er lagt inn. Se over tonen, instruksjonene og grensene, og lagre modulen.'],
    ['Bare funksjonene dere trenger', 'Her ligger chat og modulene du valgte. Åpne dem for å se over innstillingene. Bruk Legg til for support, tickets, anmeldelser eller mer. Nye moduler må konfigureres og lagres.'],
    ['Gi chatten deres uttrykk', 'Tilpass chatknappen, fargene og meldingene. Forhåndsvisningen viser hvordan kunden møter dere. Lagre designet når du er fornøyd.'],
    ['Se over og lagre', 'Lagre oppsettet når de obligatoriske delene er klare. Mangler noe, viser vi deg hvilket felt som trenger innhold. Deretter finner du installasjonskode, sikkerhet og alle chatbottene dine.'],
  ] : [
    ['Your assistant, step by step', 'Your starting point is ready. We will walk through your business, response style, modules and design. You can stop the guide and continue on your own.'],
    ['Tell us about your business', 'Open My business and add your name, industry and what you offer. Import a suggestion from your website if you like. Review and save the module before continuing.'],
    ['Choose how your assistant replies', 'Open Response style and rules. Review the supplied tone, instructions and boundaries, then save the module.'],
    ['Only the features you need', 'Chat and your chosen modules are here. Open them to review settings. Use Add module for support, tickets, reviews or more. Configure and save new modules before use.'],
    ['Make the chat your own', 'Adjust the chat button, colours and messages. The preview shows what customers will see. Save your design when you are happy with it.'],
    ['Review and save', 'Save once the required sections are ready. If something is missing, we will show you where. Next come installation code, security and your chatbot list.'],
  ]
  return <VintraGuide no={no} step={step} total={copy.length} title={copy[step][0]} description={copy[step][1]} busy={busy} navigationLocked={editing} onSkip={onSkip} onBack={step > 0 ? () => onStep(step - 1) : undefined} onNext={() => step === copy.length - 1 ? onSave() : onStep(step + 1)} nextLabel={step === copy.length - 1 ? (no ? 'Lagre og fortsett' : 'Save and continue') : undefined} />
}
