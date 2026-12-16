import styles from './LegalDocument.module.css'

function Pines({ x, y, count, step, height, rise = 0 }: {
  x: number; y: number; count: number; step: number; height: number; rise?: number
}) {
  return Array.from({ length: count }, (_, i) => {
    const scale = height * (0.5 + ((i * 17 + 3) % 31) / 60) / 100
    return <use key={i} href="#coast-pine" transform={`translate(${x + step * i} ${y - rise * i}) scale(${scale})`} />
  })
}

function Beacon() {
  return (
    <g transform="translate(642 244)">
      <path fill="#f9f7eb" d="M-23 0l10-108h26L23 0Z" />
      <path fill="#c7dbe0" d="M4 0l-1-108h10L23 0Z" />
      <path fill="#c85a43" d="M-16-78h32l3 31h-38Z" />
      <path fill="#943e32" d="M4-78h12l3 31H4Z" />
      <g fill="#173f50">
        <path d="M-6 0v-18a6 6 0 0 1 12 0V0ZM-3-41h6v9h-6ZM-3-96h6v9h-6ZM-21-114h42v5l-8 4h-26l-8-4Z" />
        <path d="M-13-114v-20h26v20Z" />
        <path d="M-20-114v-8h40v8m-36-8v8m32-8v8M0-148v-10" stroke="#173f50" strokeWidth="1.7" fill="none" />
      </g>
      <path d="M-10-132h20v15h-20Z" fill="#ffda93" />
      <path d="M-5-133v16m10-16v16" stroke="#b8784d" strokeWidth="1.6"/>
      <path d="M-17-134 0-148l17 14Z" fill="#d16046" />
      <path d="M0-148l17 14H5Z" fill="#9c473c" />
      <path d="M-17-134h34" stroke="#173f50" strokeWidth="3"/>
      <circle cy="-125" r="36" fill="url(#coast-light)" opacity=".7" />
    </g>
  )
}

function Cabin() {
  return (
    <g transform="translate(620 251)">
      <path d="M-41-4v-44l34-31 33 32v43Z" fill="#d1774f"/>
      <path d="M26-4v-44h62v44Z" fill="#954635"/>
      <path d="M-7-79h65l38 33H26Z" fill="#173e49"/>
      <path d="M53-66v-21h10v29Z" fill="#274f59"/>
      <path d="M-48-41l41-38 36 34" stroke="#fff2d6" strokeWidth="5" fill="none"/>
      <path d="M-14-4v-29H0v29Z" fill="#244859"/>
      <path d="M-14-54H0v12h-14ZM-33-32h10v13h-10ZM8-32h10v13H8Zm30-1h14v15H38Zm24 0h14v15H62Z" fill="#ffe1a5" stroke="#ffeace" strokeWidth="2"/>
      <path d="M-39-6H87" stroke="#153c47" strokeWidth="6"/>
    </g>
  )
}

function Sailboat() {
  return (
    <g transform="translate(545 324)">
      <g stroke="#163d50" strokeWidth="3" strokeLinecap="round">
        <path d="M0-12V-185M-77-35H0" />
        <path d="M1-174 80-17" strokeWidth="1.3" />
      </g>
      <path d="M2-184v12l31-7Z" fill="#d9613f"/>
      <path d="M-5-172Q-58-113-81-39H-5Z" fill="#fffcf1"/>
      <path d="M-5-172Q-41-111-50-39H-81Q-58-113-5-172Z" fill="#dae7e8"/>
      <path d="M6-149Q15-86 4-31L71-22Z" fill="#db6846"/>
      <path d="M6-149Q35-84 31-27L4-31Q15-86 6-149Z" fill="#b44833"/>
      <path d="M-59-13l12-13h41l16 13Z" fill="#fff8e5"/>
      <path d="M-46-23h13v6h-18Zm17 0h13l3 6h-16Z" fill="#326073"/>
      <path d="M-83-17Q5-11 90-21L66-3Q62 0 50 0H-61Q-75-2-83-17Z" fill="#143546"/>
      <path d="M-80-14Q5-8 86-18" fill="none" stroke="#f1ae68" strokeWidth="3"/>
      <path d="M-113 1h177m-159 8h56m31 0h42m-47 9h60m-106 7h48" fill="none" stroke="var(--sea)" strokeWidth="3" strokeLinecap="round"/>
      <path d="M7 5h38m-36 8h22m-13 9h21" fill="none" stroke="#da694c" strokeWidth="3" opacity=".6"/>
    </g>
  )
}

export default function Coast({ scene }: { scene: 'lighthouse' | 'cabin' | 'sailboat' }) {
  const sailing = scene === 'sailboat'
  const headland = sailing ? 'translate(378) scale(.58 1)' : undefined
  return (
    <svg className={styles.coast} viewBox="0 0 900 380" aria-hidden="true" focusable="false">
      <defs>
        <path id="coast-pine" d="M-2 0v-11l-18 2 6-8-12 3 13-19-9 2 13-18-9 2 12-19-6 2 8-18-4 3 8-21 7 20-3-2 8 17-5-2 11 18-8-1 11 17-9-2 13 17-11-1 9 10-21-3V0Z" />
        <radialGradient id="coast-light">
          <stop stopColor="#fff5c2" /><stop offset="1" stopColor="#ffdf96" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="coast-sea" x2="0" y2="1">
          <stop stopColor="var(--sea)" /><stop offset="1" stopColor="var(--wave)" />
        </linearGradient>
      </defs>

      <circle cx={sailing ? 418 : 477} cy="161" r="67" fill="var(--sun)" />
      <path d="M305 174q16-9 29-5 19-18 42-1 37 0 62 8Zm184-56q24-7 38-6 10-10 23-8 17-27 45-2 22-5 45 9l19 4Zm237 26q32-10 44-10 13-18 39-10 21-27 43-6l48-8v32Z" fill="var(--sky)" opacity=".7"/>
      <g stroke="var(--birds)" strokeWidth="2.5" strokeLinecap="round" fill="none">
        <path d="M379 99q9 0 13 7 4-10 15-11m-61 36q6-1 10 4 3-7 9-8m54-49q6 0 10 5 2-6 9-7"/>
      </g>

      <path fill="var(--far)" d="m0 193 93-14 43 15 94-56 41 25 29 4 57 33 43-7 37 12 71-41 37-8 53 40 41-14 42-31 21-6 52-49 26 21 30 9 57 54 33-16v117H0Z"/>
      <path fill="var(--sky)" opacity=".68" d="m700 147 54-51 26 21 30 9 22 20-28-12-8 3-26-13 6 12-21-14-28 24 7-13Zm-238 45 46-28 37-8 24 19-24-10-29 13 6-9Z"/>
      <path fill="var(--middle)" d="m0 205 101-57 36 25 52 11 38 20 42-12 48 13 45 23 62 10 48-22 31-6 34-18 42 13 29 23 74 13 83-61 38-6 62-34 35 16v129H0Z"/>
      <path fill="var(--near)" d="m0 188 80 18 81-2 68 24 42 5 53 25 102 9 73-22 24-11 54-11 45 25 62-18 67-38 56 2 93-48v132H0Z"/>
      <path fill="url(#coast-sea)" d="M0 265h900v115H0Z"/>
      <path stroke="var(--sky)" strokeWidth="2" opacity=".75" d="M145 269h348m-43 7h75m-287 16h159m-42-8h76m-123 25h78m44-18h84m-207 38h104m-48 19h142m-50-29h85m-32 42h-75m95-20h69"/>
      <path transform={sailing ? 'translate(-59)' : undefined} stroke="var(--sun)" opacity=".85" strokeWidth="3" d="M440 270h64m-31 5h38m-67 7h46m-25 6h33m-61 11h47m-33 6h58m-44 9h20m-45 10h36m-16 12h40"/>
      <g fill="var(--trees)">
        <Pines x={712} y={241} count={32} step={6.3} height={57} rise={1.9}/>
        <path d={sailing ? 'M689 240 801 194 900 170V294H675Z' : 'm689 240 112-46 99-24v155H671Z'}/>
      </g>
      {scene === 'lighthouse' && <Beacon />}
      {scene === 'cabin' && <Cabin />}
      <g fill="var(--rock)">
        <Pines x={735} y={245} count={18} step={10} height={116} rise={2.4}/>
        <path transform={headland} d="m466 317 41-16 16-23 43-7 33-28 38-8 35 1 27 13 43-21 26-2 48-20 41 1 43-28v160l-265-12-78-9Z"/>
        <path transform={sailing ? 'translate(-38)' : undefined} d="m385 322 14-7 18 1 15 7Zm46-19 18-6 12 6Z"/>
      </g>
      <path transform={headland} fill="var(--trees)" d="m486 311 35-32 47-8 31-28 43-6-30 15-11 18-57 16Zm133-29 32-38 19 2 27 5-39 6Zm71 5 70-51 49-16-29 30-31 4Z"/>
      <g fill="var(--ink)">
        <Pines x={797} y={298} count={9} step={16} height={183} rise={5}/>
        <path d={sailing ? 'M598 380 646 362 694 356 733 318 775 300 805 275 851 268 900 240V380Z' : 'm506 380 42-11 33-21 58-5 46-34 52-9 54-34 51 6 58-32v140Z'}/>
        <path d="m0 269 138 14 44 28 94 12 42 24 82 33H0Z"/>
        <Pines x={106} y={293} count={12} step={13} height={92} rise={-3.7}/>
      </g>
      {sailing && <Sailboat />}
    </svg>
  )
}
