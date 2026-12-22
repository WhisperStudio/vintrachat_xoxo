import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

const source = readFileSync(new URL('../src/lib/widget-fonts.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText
const { WIDGET_FONTS, getWidgetFont } = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'))

test('old settings and unsupported font values use the default font', () => {
  for (const value of [undefined, null, '', 'toString', '__proto__', 'Inter; background:url(https://example.com)', {}]) {
    assert.equal(getWidgetFont(value).id, 'inter')
  }
})

test('all five choices have distinct families and local WOFF2 files', () => {
  assert.equal(WIDGET_FONTS.length, 5)
  assert.equal(new Set(WIDGET_FONTS.map(font => font.family)).size, 5)
  for (const font of WIDGET_FONTS) {
    assert.equal(getWidgetFont(font.id), font)
    const weight = font.id === 'ibm-plex-mono' ? '400' : 'wght'
    const bytes = readFileSync(new URL(`../public/fonts/${font.id}-latin-${weight}-normal.woff2`, import.meta.url))
    assert.equal(bytes.subarray(0, 4).toString(), 'wOF2')
  }
})

test('installed widget applies the same font and rejects inherited object properties', () => {
  const route = readFileSync(new URL('../src/app/api/widget-script/[widgetKey]/route.ts', import.meta.url), 'utf8')
  const runtime = route.match(/    var requestedFont = [\s\S]*?mount\.style\.setProperty\('--widget-font', fontFamily\);/)?.[0]
  assert.ok(runtime)
  const FONT_FAMILIES = Object.fromEntries(WIDGET_FONTS.map(font => [font.id, font.family]))
  for (const value of [...WIDGET_FONTS.map(font => font.id), undefined, '__proto__', 'toString']) {
    let applied
    vm.runInNewContext(runtime, {
      config: { bodyStyle: { fontFamily: value } }, FONT_FAMILIES,
      mount: { style: { setProperty(name, family) { assert.equal(name, '--widget-font'); applied = family } } },
    })
    assert.equal(applied, getWidgetFont(value).family)
  }
})
