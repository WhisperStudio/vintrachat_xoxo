'use client'

import { useEffect, useRef, useState } from 'react'
import VintraHost, { type HostExpression, type HostPose } from '@/svgs/VintraHost'
import StoryMountain from '@/svgs/StoryMountain'
import StoryWidget from './StoryWidget'
import StoryAdminPreview from './StoryAdminPreview'
import LandingArrow from './LandingArrow'

type Language = 'no' | 'en'
const chapters = {
  no: [
    {
      label: 'Din chatbot',
      title: 'En chatbot på nettsiden du har.',
      body: 'Kunden åpner chatten med ett trykk. Du velger hvordan chatboten ser ut og hva den sier når den ønsker kunden velkommen.',
      points: ['Dine farger og din logo', 'En personlig velkomst', 'Fungerer på mobil og PC'],
      host: 'Se etter snakkeboblen hos Fjord Studio. Her starter samtalen.',
    },
    {
      label: 'Spørsmålet',
      title: '«Kan dere hjelpe oss med å innrede et lite kontor?»',
      body: 'En kunde vil vite om Fjord Studio tar små oppdrag. Det er sent på kvelden, men kunden kan spørre chatboten med en gang.',
      points: ['Kunden spør med egne ord', 'Chatten er åpen etter stengetid', 'Kunden slipper å vente på e-post'],
      host: 'Fjord Studio har stengt for dagen. La oss se hva chatboten svarer.',
    },
    {
      label: 'Svaret',
      title: 'Chatboten kjenner tjenestene dine.',
      body: 'Fjord Studio har lagt inn hvilke oppdrag de tar. Derfor kan chatboten fortelle at de hjelper små kontorer med både planløsning og interiør.',
      points: ['Bruker informasjon du gir den', 'Forklarer hva du tilbyr', 'Spør om kunden vil bli kontaktet'],
      host: 'Nå vet kunden at Fjord Studio kan hjelpe med akkurat dette kontoret.',
    },
    {
      label: 'Oppfølging',
      title: 'Du tar over når det trengs.',
      body: 'Kunden vil gjerne snakke med noen om kontoret. Chatboten merker samtalen for oppfølging, så du kan lese hva kunden trenger før du svarer.',
      points: ['Kunden ber om kontakt i chatten', 'Du ser hele samtalen', 'Kunden slipper å gjenta seg'],
      host: 'Når teamet tar kontakt, kan de gå rett til planene for kontoret.',
    },
    {
      label: 'Oversikt',
      title: 'Se hvem som venter på svar.',
      body: 'I Vintra finner du samtalene og oppgavene dine på ett sted. Her kan Fjord Studio følge opp kunden og forberede det første møtet.',
      points: ['Les tidligere samtaler', 'Lag oppgaver fra chatten', 'Se hvilke saker som fortsatt er åpne'],
      host: 'Her kan du bytte mellom samtaler, oppgaver og oversikt.',
    },
  ],
  en: [
    {
      label: 'Your chatbot',
      title: 'A chatbot for the site you already have.',
      body: 'Customers can open the chat with a tap. You choose how the chatbot looks and how it greets them.',
      points: ['Your colours and logo', 'A personal welcome', 'Works on mobile and desktop'],
      host: 'Look for the chat bubble on Fjord Studio’s site. That’s where the conversation starts.',
    },
    {
      label: 'The question',
      title: '“Can you help us design a small office?”',
      body: 'A customer wants to know if Fjord Studio takes on small projects. It’s late in the evening, but they can ask the chatbot right away.',
      points: ['Customers ask in their own words', 'Chat stays open after hours', 'No waiting for an email'],
      host: 'Fjord Studio has closed for the day. Let’s see how the chatbot replies.',
    },
    {
      label: 'The answer',
      title: 'Your chatbot knows your services.',
      body: 'Fjord Studio has told the chatbot which projects it takes on. Now it can explain that the studio handles both layouts and interiors for small offices.',
      points: ['Uses information you provide', 'Explains what you offer', 'Asks if the customer wants a follow-up'],
      host: 'Now the customer knows Fjord Studio can help with their office.',
    },
    {
      label: 'Follow-up',
      title: 'Step in when you’re needed.',
      body: 'The customer wants to talk to someone about the office. The chatbot flags the conversation for follow-up so you can read what they need before you reply.',
      points: ['Customers request a call or message in chat', 'You see the full conversation', 'Customers only need to explain once'],
      host: 'When the team gets in touch, they can go straight to the office plans.',
    },
    {
      label: 'Overview',
      title: 'See who’s waiting for a reply.',
      body: 'Vintra keeps your conversations and tasks together. Here, Fjord Studio can follow up with the customer and prepare for their first meeting.',
      points: ['Read past conversations', 'Create tasks from chats', 'See which requests are still open'],
      host: 'Switch between conversations, tasks and the overview here.',
    },
  ],
}

function WebsitePreview({ language, onOpen }: { language: Language; onOpen: () => void }) {
  const no = language === 'no'
  return <div className="exampleWebsite">
    <div className="exampleSiteNav"><strong>fjord<span>studio</span></strong><span>{no ? 'Design med omtanke.' : 'Thoughtful design.'}</span></div>
    <div className="exampleSiteHero"><span className="exampleSiteEyebrow">ARKITEKTUR & INTERIØR</span><h3>{no ? 'Rom for det som betyr noe.' : 'Room for what matters.'}</h3><p>{no ? 'Vi skaper gjennomtenkte rom for mennesker og hverdagen deres.' : 'Considered spaces for people and their everyday lives.'}</p><a href="#contact">{no ? 'La oss snakke om prosjektet ditt' : 'Let’s talk about your project'} <LandingArrow direction="diagonal"/></a><div className="exampleArchitecture" aria-hidden="true"><div className="exampleArchitectureSun"/><div className="exampleArchitectureBack"/><div className="exampleArchitectureBuilding"><i/><i/><i/></div><div className="exampleArchitectureFloor"/></div></div>
    <div className="exampleServices">{(no ? ['Fra første idé', 'Til et sted å høre til', 'Med deg hele veien'] : ['From the first idea', 'To a place to belong', 'With you all the way']).map((item,i)=><span key={item}><small>0{i+1}</small>{item}</span>)}</div>

  </div>
}

function ChatPreview({ language, step }: { language: Language; step: number }) {
 return <StoryWidget language={language} step={step} />
}

export default function ProductStory({ language }: { language: Language }) {
  const no = language === 'no'
  const steps = chapters[language]
  const expressions: HostExpression[] = ['guiding', 'curious', 'explaining', 'attentive', 'celebrating']
  const poses: HostPose[] = ['present', 'rest', 'rest', 'rest', 'present']
  const [active, setActive] = useState(0)
  const [guideVisible, setGuideVisible] = useState(false)
  const rootRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const sections = [...root.querySelectorAll<HTMLElement>('[data-chapter]')]
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0, target = 0, current = 0, last = 0
    let positions: number[] = []
    const measure = () => { positions = sections.map(el => el.getBoundingClientRect().top + window.scrollY); update() }
    const animate = (time: number) => {
      const delta = Math.min((time - last) / 1000 || .016, .05)
      last = time
      current += (target - current) * (1 - Math.exp(-5 * delta))
      root.style.setProperty('--story-drift', String(current))
      if (Math.abs(target-current) > .001) frame = requestAnimationFrame(animate)
      else frame = 0
    }
    const update = () => {
      const marker = window.scrollY + Math.min(window.innerHeight * .5, 650)
      let index = 0
      positions.forEach((top,i) => { if (marker >= top) index = i })
      setActive(previous => previous === index ? previous : index)
      target = Math.min(Math.max((marker - (positions[0] || 0)) / Math.max((positions.at(-1) || 1) - (positions[0] || 0),1),0),1)
      if (reduced.matches) { current = target; root.style.setProperty('--story-drift',String(current)) }
      else if (!frame) { last = performance.now(); frame = requestAnimationFrame(animate) }
    }
    measure()
    window.addEventListener('scroll',update,{passive:true})
    window.addEventListener('resize',measure)
    const resize = new ResizeObserver(measure)
    resize.observe(root)
    return () => { cancelAnimationFrame(frame); resize.disconnect(); window.removeEventListener('scroll',update); window.removeEventListener('resize',measure) }
  }, [language])
  useEffect(() => {
    const layout = rootRef.current?.querySelector('.storyLayout')
    if (!layout) return
    const observer = new IntersectionObserver(([entry]) => setGuideVisible(entry.isIntersecting), { rootMargin: '0px 0px -12% 0px', threshold: 0 })
    observer.observe(layout)
    return () => observer.disconnect()
  }, [])
  const goTo = (step: number) => {
    setActive(step)
    document.getElementById('story-step-'+step)?.scrollIntoView({block:'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'})
  }
  return <section ref={rootRef} className="productStory" id="solutions" aria-label={no ? 'Slik fungerer chatboten' : 'How the chatbot works'}>
    <div className="storyMountainIntro" id="story-mountain">
      <div className="storyMountainArt" aria-hidden="true"><StoryMountain /></div>
      <div className="storyIntro">
        <h2>{no ? 'Se chatboten i aksjon.' : 'See the chatbot in action.'}</h2>
        <p>{no ? 'Følg en kunde som spør om hjelp til et lite kontor. Se hva chatboten svarer, og hvordan teamet følger opp.' : 'Follow a customer looking for help with a small office. See how the chatbot answers and how the team follows up.'}</p>
      </div>
    </div>
    <div className="storyLayout"><div className="storyChapters">{steps.map((step,i)=><article id={'story-step-'+i} data-chapter={i} data-active={active===i} className="storyChapter" key={step.label}><span className="storyChapterNumber">0{i+1} / 05 <span>{step.label}</span></span><h2>{step.title}</h2><p>{step.body}</p><ul>{step.points.map(point=><li key={point}><span aria-hidden="true">✓</span>{point}</li>)}</ul><div className="storyChapterGuide"><div className="storyGuideFigure"><VintraHost pose={active === i ? poses[i] : "rest"} expression={active === i ? expressions[i] : "attentive"}/></div><div className="storyHostWords"><small>{no ? "VERTEN DIN" : "YOUR GUIDE"}</small><p>{step.host}</p></div></div><div className="storyStaticPreview">{i===0 ? <WebsitePreview language={language} onOpen={()=>goTo(1)}/> : i===4 ? <StoryAdminPreview language={language} playing={active===i && guideVisible}/> : <ChatPreview language={language} step={i}/>}</div><a className="storyNext" href={i < 4 ? '#story-step-'+(i+1) : '#contact'} onClick={event => { if (i < 4 && window.matchMedia('(max-width: 900px)').matches) { event.preventDefault(); goTo(i + 1) } }}>{i < 4 ? (no ? 'Neste steg' : 'Next step') : (no ? 'Snakk med oss om din chatbot' : 'Talk to us about your chatbot')} <LandingArrow direction="down"/></a></article>)}</div>
    <div className="storyVisual" data-guide-visible={guideVisible}><nav className="storySteps" aria-label={no ? 'Trinn i demonstrasjonen' : 'Demo steps'}>{steps.map((step,i)=><button type="button" key={step.label} aria-label={step.label} aria-current={active===i?'step':undefined} onClick={()=>goTo(i)}><span>0{i+1} <b>{step.label}</b></span><i/></button>)}</nav>
      <div className="storySlideHint"><span>{active + 1} / {steps.length} &middot; {steps[active].label}</span><span>{active < steps.length - 1 ? <><span className="storyDesktopHint">{no ? 'Rull videre for neste steg' : 'Scroll for the next step'}</span><span className="storyMobileHint">{no ? 'Rull videre til neste steg' : 'Scroll to the next step'}</span></> : (no ? 'Samtaler og oppgaver' : 'Chats and tasks')}</span></div>
      <div className="storyHostCaption"><div className="storyGuideFigure" data-expression={expressions[active]}><VintraHost pose={poses[active]} expression={expressions[active]}/></div><div key={active} className="storyHostWords"><small>{no ? 'VERTEN DIN' : 'YOUR GUIDE'}</small><p>{steps[active].host}</p></div></div>
      <div className="storyBrowser" data-scene={active} role="region" aria-label={no ? 'Eksempel på chatbot og oppfølging' : 'Chatbot and follow-up example'}>
        <div className="storyBrowserBar"><span className="storyBrowserDots" aria-hidden="true"><i/><i/><i/></span><span>{active===4 ? 'vintra / fjord studio' : 'fjordstudio.no'}</span></div>
        <div className="storyBrowserCanvas"><div className="storyWebsiteLayer" inert><WebsitePreview language={language} onOpen={()=>goTo(1)}/></div>{active<4 && <div className="storyWidgetLayer"><StoryWidget language={language} step={active} onOpen={()=>goTo(1)} onClose={()=>goTo(0)}/></div>}{active===4 && <div className="storyAdminLayer"><StoryAdminPreview language={language} playing={guideVisible}/></div>}</div>
      </div>


    </div></div>
  </section>
}
