import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

const source = fs.readFileSync(new URL('../src/app/admin/components/use-review-inbox.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

function harness() {
  let cursor = 0, subscriptions = 0, unsubscribed = 0, requests = 0
  const slots = [], effects = []
  const user = { uid: 'owner', getIdToken: async () => 'test-token' }
  const react = {
    useState(initial) { const index = cursor++; if (!(index in slots)) slots[index] = initial; return [slots[index], value => { slots[index] = typeof value === 'function' ? value(slots[index]) : value }] },
    useRef(value) { const index = cursor++; if (!(index in slots)) slots[index] = { current: value }; return slots[index] },
    useMemo: fn => fn(), useCallback: fn => fn,
    useEffect(effect, dependencies) {
      const index = cursor++, old = slots[index]
      if (!old || dependencies.some((value, i) => value !== old.dependencies[i])) effects.push(() => { old?.cleanup?.(); slots[index] = { dependencies, cleanup: effect() } })
    },
  }
  const exports = {}
  const context = { exports, Set, AbortController,
    document: { hidden: false, addEventListener() {}, removeEventListener() {} },
    window: { setInterval: () => 1, clearInterval() {}, addEventListener() {}, removeEventListener() {} },
    fetch: async () => { requests++; return { ok: true, json: async () => ({ feedback: [] }) } },
    require(name) {
      if (name === 'react') return react
      if (name.includes('AuthContext')) return { useAuth: () => ({ firebaseUser: user }) }
      if (name.includes('chat.service')) return { subscribeBusinessFeedback(_id, callback) { subscriptions++; callback([
        { id: 'a', widgetKey: 'one' }, { id: 'b', widgetKey: 'two' }, { id: 'c', widgetKey: 'one', seenAt: new Date() },
      ]); return () => { unsubscribed++ } } }
      throw Error(name)
    },
  }
  vm.runInNewContext(compiled, context)
  return {
    render(props) { cursor = 0; const result = exports.useReviewInbox(props); while (effects.length) effects.shift()(); return result },
    stats: () => ({ subscriptions, unsubscribed, requests }),
  }
}

test('reviews disabled means no listener and no review notification data', () => {
  const api = harness(), props = { businessId: 'ours', widgetKey: 'one', reviewsEnabled: false, vintraAccess: false }
  api.render(props)
  const result = api.render(props)
  assert.equal(api.stats().subscriptions, 0)
  assert.equal(api.stats().requests, 0)
  assert.equal(result.widgetUnread, 0)
  assert.equal(result.widgetEntries.length, 0)
})

test('switching widgets scopes unread counts and disabling reviews detaches the listener', () => {
  const api = harness(), props = { businessId: 'ours', widgetKey: 'one', reviewsEnabled: true, vintraAccess: false }
  api.render(props)
  assert.equal(api.render(props).widgetUnread, 1)
  assert.equal(api.render({ ...props, widgetKey: 'two' }).widgetEntries[0].id, 'b')
  assert.equal(api.stats().subscriptions, 1)
  const disabled = api.render({ ...props, reviewsEnabled: false })
  assert.equal(disabled.widgetUnread, 0)
  assert.equal(api.stats().unsubscribed, 1)
})

test('changing accounts or business never exposes entries from the previous scope', () => {
  const api = harness(), props = { businessId: 'ours', widgetKey: 'one', reviewsEnabled: true, vintraAccess: false }
  api.render(props)
  assert.equal(api.render(props).widgetEntries.length, 2)
  assert.equal(api.render({ ...props, businessId: 'other' }).widgetEntries.length, 0)
  assert.equal(api.stats().unsubscribed, 1)
})
