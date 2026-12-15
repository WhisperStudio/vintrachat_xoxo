import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import * as jsx from 'react/jsx-runtime'

function component(path, props = {}) {
  const slots = [], requests = [], completed = []
  let cursor = 0, refreshes = 0
  const react = {
    useState: initial => { const index = cursor++; if (!(index in slots)) slots[index] = initial; return [slots[index], value => { slots[index] = value }] },
    useRef: initial => ({ current: initial }), useEffect: () => {}, useId: () => 'guide-heading',
  }
  const dependencies = {
    react, 'react/jsx-runtime': jsx, 'react-icons/fi': new Proxy({}, { get: () => 'svg' }),
    '@/svgs/VintraHost': { default: 'svg' },
    '@/lib/i18n': { useVintraLanguage: () => ({ language: 'no' }) },
    '@/lib/site-config': { siteConfig: { contact: { email: 'support@example.com' } } },
    '@/context/AuthContext': { useAuth: () => ({ business: { id: 'business' }, firebaseUser: { getIdToken: async () => 'fixture-token' }, refreshBusiness: async () => { refreshes++ } }) },
  }
  const source = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText
  const context = { exports: {}, fetch: async (url, init) => { requests.push({ url, headers: init.headers, body: JSON.parse(init.body) }); return { ok: true, json: async () => ({ success: true }) } }, require: name => {
    if (name.endsWith('.css')) return {}
    if (!(name in dependencies)) throw new Error(name)
    return dependencies[name]
  } }
  vm.runInNewContext(source, context)
  return { requests, completed, refreshes: () => refreshes, read: () => { cursor = 0; return context.exports.default({ onComplete: value => completed.push(value), ...props }) } }
}
function nodes(tree) {
  if (!tree || typeof tree !== 'object') return []
  const children = tree.props?.children
  return [tree, ...(Array.isArray(children) ? children.flat(Infinity) : [children]).flatMap(nodes)]
}
function text(tree) {
  if (typeof tree === 'string' || typeof tree === 'number') return String(tree)
  if (!tree || typeof tree !== 'object') return ''
  const children = tree?.props?.children
  return (Array.isArray(children) ? children.flat(Infinity) : [children]).map(text).join('')
}
const button = (tree, label) => nodes(tree).find(node => node.type === 'button' && text(node).includes(label))
const settle = () => new Promise(resolve => setImmediate(resolve))

test('welcome walks from bot choice to three presets and submits the selected preset', async () => {
  const fixture = component('../src/app/admin/components/WorkspaceWelcome.tsx')
  button(fixture.read(), 'Fortsett med chatbot').props.onClick()
  const choices = nodes(fixture.read()).filter(node => node.type === 'input' && node.props.type === 'radio')
  assert.deepEqual(choices.map(node => node.props.value), ['chat', 'support', 'tickets'])
  choices.find(node => node.props.value === 'tickets').props.onChange()
  button(fixture.read(), 'Sett opp assistenten').props.onClick()
  await settle()
  assert.equal(fixture.requests[0].url, '/api/workspace/onboarding')
  assert.equal(fixture.requests[0].body.preset, 'tickets')
  assert.equal(fixture.requests[0].headers.Authorization, 'Bearer fixture-token')
  assert.equal(fixture.refreshes(), 1)
  assert.deepEqual(fixture.completed, ['tickets'])
})

test('no-bot choice is explicit and refreshes saved business state before continuing', async () => {
  const fixture = component('../src/app/admin/components/WorkspaceWelcome.tsx')
  button(fixture.read(), 'Fortsett uten chatbot').props.onClick()
  await settle()
  assert.equal(fixture.requests[0].body.preset, 'none')
  assert.equal(fixture.refreshes(), 1)
  assert.deepEqual(fixture.completed, ['none'])
})

test('later chatbot creation uses the chosen preset and trimmed name', () => {
  let created
  const fixture = component('../src/app/admin/widget/WidgetCreateForm.tsx', { no: true, busy: false, canCreate: true, onCreate: (...args) => { created = args } })
  const form = fixture.read()
  nodes(form).find(node => node.type === 'input' && !node.props.type).props.onChange({ target: { value: '  Kundeservice  ' } })
  nodes(form).find(node => node.type === 'input' && node.props.value === 'support').props.onChange()
  fixture.read().props.onSubmit({ preventDefault() {} })
  assert.deepEqual(created, ['Kundeservice', 'support'])
})

test('guide cannot navigate away from an open editor, but can be dismissed without losing the editor', () => {
  const fixture = component('../src/components/chat/VintraGuide.tsx', { no: true, title: 'Bedriften', description: 'Lagre modulen før du fortsetter.', step: 1, total: 6, navigationLocked: true, onBack() {}, onNext() {}, onSkip() {} })
  const tree = fixture.read()
  assert.equal(button(tree, 'Neste').props.disabled, true)
  assert.equal(button(tree, 'Forrige').props.disabled, true)
  assert.equal(button(tree, 'Fortsett på egen hånd').props.disabled, false)
})

test('installation defaults to simple HTML and returns to it when developer options close', () => {
  const fixture = component('../src/components/chat/WidgetInstallGuide.tsx', { no: true, widgetKey: 'customer-chat', busy: false, run: async action => { await action(); return true }, onCopied() {} })
  const code = () => text(nodes(fixture.read()).find(node => node.type === 'pre'))
  const developerOptions = () => nodes(fixture.read()).find(node => node.type === 'details')
  assert.equal(developerOptions().props.open, false)
  assert.equal(code(), '<script src="https://chat.vintrastudio.com/widget/customer-chat.js" async></script>')
  developerOptions().props.onToggle({ currentTarget: { open: true } })
  button(fixture.read(), 'React').props.onClick()
  assert.match(code(), /useEffect/)
  developerOptions().props.onToggle({ currentTarget: { open: false } })
  assert.equal(code(), '<script src="https://chat.vintrastudio.com/widget/customer-chat.js" async></script>')
})

test('installation email contains the selected chat code and leaves recipient selection to the customer', () => {
  const fixture = component('../src/components/chat/WidgetInstallGuide.tsx', { no: true, widgetKey: 'customer-chat', busy: false, run() {}, onCopied() {} })
  const link = nodes(fixture.read()).find(node => node.type === 'a' && node.props.href.startsWith('mailto:?'))
  assert.ok(link)
  const parameters = new URLSearchParams(link.props.href.split('?')[1])
  assert.match(parameters.get('body'), /<script src="https:\/\/chat\.vintrastudio\.com\/widget\/customer-chat\.js" async><\/script>/)
  assert.match(parameters.get('body'), /publiser nettsiden/)
  assert.equal(fixture.requests.length, 0)
})
