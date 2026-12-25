'use client'

import { useState } from 'react'

type Point = { label: string; value: number; secondary?: number; current?: boolean; detail?: string }

export default function AnalyticsBars({ data, label, secondaryLabel, locale, hourly = false }: {
  data: Point[]; label: string; secondaryLabel?: string; locale: string; hourly?: boolean
}) {
  const [active, setActive] = useState<number | null>(null)
  const format = (value: number) => value.toLocaleString(locale, { maximumFractionDigits: 3 })
  const maximum = Math.max(0, ...data.flatMap(point => [point.value, point.secondary || 0])) || 1
  const magnitude = 10 ** Math.floor(Math.log10(maximum / 4))
  const niceStep = [1, 2, 5, 10].find(value => value * magnitude >= maximum / 4)! * magnitude
  const step = maximum >= 1 ? Math.max(1, niceStep) : niceStep
  const ceiling = step * 4
  const selected = active === null ? null : data[active]
  const hasData = data.some(point => point.value > 0 || (point.secondary || 0) > 0)
  return <div className={'analyticsBars' + (hourly ? ' analyticsBarsHourly' : '')}>
    <div className="analyticsBarLegend">
      <span>
        <i />
        {label}
      </span>
      {secondaryLabel && <span>
        <i className="support" />
        {secondaryLabel}
      </span>}
    </div>
    <div className="analyticsBarReadout" aria-live="polite">
      {selected ? <>
      <strong>
        {selected.detail || selected.label}{hourly ? '.00' : ''}
      </strong>
      <span>
        {label}: {format(selected.value)}
      </span>
      {secondaryLabel && <span>
        {secondaryLabel}: {format(selected.secondary || 0)}
      </span>}
    </> : <span>
        {hasData ? (locale === 'nb-NO' ? 'Hold over eller velg en søyle for detaljer' : 'Hover over or select a bar for details') : (locale === 'nb-NO' ? 'Ingen aktivitet i valgt periode' : 'No activity in the selected period')}
      </span>}
    </div>
    <div className="analyticsBarScroller">
      <div className="analyticsBarPlot" style={{ minWidth: hourly ? 620 : data.length > 12 ? data.length * 32 : 0 }}>
        <div className="analyticsBarGrid" aria-hidden="true">
          {[4, 3, 2, 1, 0].map(tick => <div key={tick} style={{ top: (4 - tick) * 25 + '%' }}>
            <span>
              {format(step * tick)}
            </span>
          </div>)}
        </div>
        <div className="analyticsBarColumns">
          {data.map((point, index) => <button type="button" key={index} className={'analyticsBarColumn' + (point.current ? ' is-today' : '') + (active === index ? ' is-selected' : '')} onMouseEnter={() => setActive(index)} onFocus={() => setActive(index)} onClick={() => setActive(index)} aria-label={(point.detail || point.label) + ': ' + label + ' ' + format(point.value) + (secondaryLabel ? ', ' + secondaryLabel + ' ' + format(point.secondary || 0) : '')}>
            <span className="analyticsBarPair">
              <i style={{ height: point.value / ceiling * 100 + '%' }} />
              {secondaryLabel && <i className="support" style={{ height: (point.secondary || 0) / ceiling * 100 + '%' }} />}
            </span>
            <span className="analyticsBarTick">
              {point.label}
            </span>
          </button>)}
        </div>
      </div>
    </div>
  </div>
}
