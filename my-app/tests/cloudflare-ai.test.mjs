import test from 'node:test'
import assert from 'node:assert/strict'
import { loadWorkersAI } from './cloudflare-fixture.mjs'
import { CLOUDFLARE_MODELS, DEFAULT_MODEL, modelUsageKey } from '../src/lib/cloudflare-models.mjs'

const answer = { reply: 'Hei!', needsHumanSupport: false, complexUncertainty: false }
const success = response => Response.json({ success: true, result: { response } })

test('legacy model is replaced, credentials stay in the header and the actual model is tracked', async () => {
  const calls = []
  const ai = loadWorkersAI(async (url, init) => {
    calls.push({ url, init })
    return calls.length === 1 ? new Response('', { status: 503 }) : success(answer)
  })
  const result = await ai.generateChatReply('rules', 'message', 'legacy', false)
  assert.equal(calls.length, 2)
  assert.equal(calls[0].url, 'https://api.cloudflare.com/client/v4/accounts/' + 'a'.repeat(32) + '/ai/run/' + DEFAULT_MODEL)
  assert.equal(calls[0].init.headers.Authorization, 'Bearer fixture-key')
  assert.ok(!calls[0].init.body.includes('fixture-key'))
  const body = JSON.parse(calls[0].init.body)
  assert.equal(body.response_format.type, 'json_schema')
  assert.equal(body.messages[0].role, 'system')
  assert.ok(body.messages[0].content.includes('rules'))
  assert.deepEqual(body.messages[1], { role: 'user', content: 'message' })
  assert.equal(result.modelUsed, CLOUDFLARE_MODELS[1].value)
  assert.ok(calls[1].url.endsWith(result.modelUsed))
  assert.doesNotMatch(modelUsageKey(result.modelUsed), /[./]/)
  assert.equal(result.reply, 'Hei!')
})

test('strict mode rejects malformed answers without switching models', async () => {
  let calls = 0
  for (const response of [success({ ...answer, needsHumanSupport: 'false' }), success('bad json'),
    Response.json({ success: false, result: { response: answer } }), new Response('', { status: 429 })]) {
    const ai = loadWorkersAI(async () => { calls++; return response })
    await assert.rejects(ai.generateChatReply('', '', DEFAULT_MODEL, true))
  }
  assert.equal(calls, 4)
  const ai = loadWorkersAI(async () => success(JSON.stringify(answer)))
  assert.equal((await ai.generateChatReply('', '', DEFAULT_MODEL, true)).reply, answer.reply)
})

test('missing and forbidden credentials do not cause a chain of attempts', async () => {
  let calls = 0
  const fetch = async () => { calls++; return new Response('private content', { status: 403 }) }
  await assert.rejects(loadWorkersAI(fetch, '').generateChatReply('', '', '', false), /credentials/)
  await assert.rejects(loadWorkersAI(fetch).generateChatReply('', '', '', false), { message: 'Workers AI HTTP 403' })
  assert.equal(calls, 1)
})
