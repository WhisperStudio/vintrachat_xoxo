import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

const source = readFileSync(new URL('../src/lib/chat-analytics.ts', import.meta.url), 'utf8')
const context = { exports: {}, Intl, Date }
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, context)
const { getAnalyticsRangeStart, getAnalyticsPeriodDays, buildWeekdayActivity, buildEmptyDailyStat, getAnalyticsDayKey, getAnalyticsWeekdayIndex } = context.exports
const plain = value => JSON.parse(JSON.stringify(value))

test('seven days includes today once and uses Oslo midnight', () => {
  const now = new Date('2026-12-25T23:30:00Z') // Already Saturday in Oslo.
  const start = getAnalyticsRangeStart('7d', now)
  const days = plain(getAnalyticsPeriodDays(start, now))
  assert.equal(start.toISOString(), '2026-12-19T23:00:00.000Z')
  assert.equal(days.length, 7)
  assert.equal(days[0], '2026-12-20')
  assert.equal(days[6], '2026-12-26')
  assert.equal(new Set(days.map(day => getAnalyticsWeekdayIndex(day + 'T12:00:00Z'))).size, 7)
})

test('calendar ranges retain exactly 7 and 30 days across both daylight-saving transitions', () => {
  for (const date of ['2026-03-31T10:00:00Z', '2026-10-27T10:00:00Z']) {
    const now = new Date(date)
    for (const [range, count] of [['7d', 7], ['30d', 30]]) {
      const start = getAnalyticsRangeStart(range, now)
      assert.equal(getAnalyticsPeriodDays(start, now).length, count)
      assert.equal(getAnalyticsDayKey(new Date(start.getTime() - 1)) === getAnalyticsDayKey(start), false)
    }
  }
})

test('24 hours remains exactly 24 elapsed hours across daylight-saving transitions', () => {
  const now = new Date('2026-03-29T12:00:00Z')
  assert.equal(now - getAnalyticsRangeStart('24h', now), 86400000)
})

test('weekday averages include inactive days and preserve small fractions', () => {
  const days = getAnalyticsPeriodDays(new Date('2026-12-07T12:00:00Z'), new Date('2026-12-20T12:00:00Z'))
  const stats = { '2026-12-07': { ...buildEmptyDailyStat(), totalMessages: 1 } }
  assert.deepEqual(plain(buildWeekdayActivity(stats, days, true)), [0.5, 0, 0, 0, 0, 0, 0])
  assert.deepEqual(plain(buildWeekdayActivity(stats, days, false)), [1, 0, 0, 0, 0, 0, 0])
})

test('the current seven days excludes older activity and shows actual weekday totals', () => {
  const now = new Date('2026-12-25T12:00:00Z')
  const days = getAnalyticsPeriodDays(getAnalyticsRangeStart('7d', now), now)
  const stats = {
    '2026-12-18': { ...buildEmptyDailyStat(), totalMessages: 99 },
    '2026-12-21': { ...buildEmptyDailyStat(), totalMessages: 4 },
    '2026-12-25': { ...buildEmptyDailyStat(), totalMessages: 2 },
  }
  assert.deepEqual(plain(buildWeekdayActivity(stats, days, false)), [4, 0, 0, 0, 2, 0, 0])
})

test('a period with no activity remains an honest zero series', () => {
  assert.deepEqual(plain(buildWeekdayActivity({}, ['2026-12-25'], true)), [0, 0, 0, 0, 0, 0, 0])
})
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const barsContext = { exports: {}, require }
const barsSource = readFileSync(new URL('../src/app/admin/components/AnalyticsBars.tsx', import.meta.url), 'utf8')
vm.runInNewContext(ts.transpileModule(barsSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText, barsContext)
const Bars = barsContext.exports.default

test('hour chart renders every hour in order with accessible values', () => {
  const data = Array.from({ length: 24 }, (_, hour) => ({ label: String(hour).padStart(2, '0'), value: hour === 14 ? 5 : 0 }))
  const html = renderToStaticMarkup(React.createElement(Bars, { data, label: 'Messages', locale: 'en-GB', hourly: true }))
  assert.equal((html.match(/type="button"/g) || []).length, 24)
  assert.match(html, /aria-label="14: Messages 5"/)
  assert.ok(html.indexOf('aria-label="00:') < html.indexOf('aria-label="23:'))
})

test('current weekday is underlined and fractional averages have a readable scale', () => {
  const html = renderToStaticMarkup(React.createElement(Bars, { data: [{ label: 'Mon', value: 0.5, current: true }], label: 'Average messages', locale: 'en-GB' }))
  assert.match(html, /analyticsBarColumn is-today/)
  assert.match(html, /aria-label="Mon: Average messages 0.5"/)
  assert.match(html, /height:62.5%/)
})
const i18nSource = readFileSync(new URL('../src/lib/i18n.ts', import.meta.url), 'utf8')
const i18nAst = ts.createSourceFile('i18n.ts', i18nSource, ts.ScriptTarget.Latest, true)
const analyticsText = i18nAst.statements.find(node => ts.isVariableStatement(node) && node.declarationList.declarations.some(declaration => declaration.name.getText(i18nAst) === 'adminAnalyticsI18n'))
const textContext = { exports: {} }
vm.runInNewContext(ts.transpileModule(analyticsText.getText(i18nAst), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, textContext)
const panelSource = readFileSync(new URL('../src/app/admin/components/AdminAnalyticsPanel.tsx', import.meta.url), 'utf8')
function renderPanel(view = 'overview', range = '7d') {
  const overrides = [undefined, undefined, undefined, undefined, false, false, view, range]
  let state = 0
  const panelContext = { exports: {}, require(name) {
    if (name === 'react') return { ...React, useEffect() {}, useMemo: fn => fn(), useRef: () => ({ current: null }), useState(initial) { const index = state++; return [overrides[index] ?? initial, () => {}] } }
    if (name === '@/context/AuthContext') return { useAuth: () => ({ dbUser: { businessId: 'test' } }) }
    if (name === '@/lib/i18n') return { ...textContext.exports, useVintraLanguage: () => ({ language: 'no' }) }
    if (name === '@/lib/chat-analytics') return context.exports
    if (name === '@/lib/chat.service' || name.endsWith('.css')) return {}
    if (name === './AnalyticsBars') return { default: Bars }
    if (name === './AdminDropdown') return { default: props => React.createElement('select', { 'aria-label': 'Period', defaultValue: props.value }, props.options.map(option => React.createElement('option', { key: option.value, value: option.value }, option.label))) }
    if (name === '@/components/LoadingAnimation') return { default: () => null }
    return require(name)
  } }
  vm.runInNewContext(ts.transpileModule(panelSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText, panelContext)
  return renderToStaticMarkup(React.createElement(panelContext.exports.default, { selectedWidgetKey: 'internal-widget-key', selectedWidgetName: 'Vintrachat' }))
}

test('first overview render marks the correct tab and displays the chat name', () => {
  const html = renderPanel()
  assert.match(html, /class="active" aria-pressed="true"[^>]*>.*?Oversikt/)
  assert.match(html, /Viser analysen for chat/)
  assert.match(html, /Vintrachat/)
  assert.doesNotMatch(html, /internal-widget-key/)
  assert.match(html, /value="7d" selected=""/)
})

test('24-hour weekly view offers a direct switch to seven days', () => {
  const html = renderPanel('weekly', '24h')
  assert.match(html, /24 timer er for kort/)
  assert.match(html, /Vis siste 7 dager/)
  assert.doesNotMatch(html, /analyticsBarColumns/)
})
