import test from 'node:test'
import assert from 'node:assert/strict'
import { accountModels, createModelLoader } from '../models.js'

const remote = { slug:'codex-example', display_name:'Codex Example', visibility:'list', context_window:500000,
  supported_reasoning_levels:[{ effort:'low' },{ effort:'high' },{ effort:'ultra' }], input_modalities:['text','image'] }
const [row] = accountModels({models:[remote]})

test('account rows retain context and wire effort names and hide unavailable entries', () => {
  const rows = accountModels({ models:[{ ...remote, visibility:'hide' }, remote, remote] })
  assert.equal(rows.length, 1)
  assert.equal(rows[0].contextWindow, 500000)
  assert.deepEqual(rows[0].reasoningEfforts, {low:'low',high:'high'})
  assert.deepEqual(rows[0].inputModalities, ['text', 'image'])
  assert.equal(accountModels({models:[{...remote,context_window:undefined}]})[0].contextWindow,undefined)
  assert.deepEqual(accountModels({models:[]}),[])
  assert.throws(() => accountModels({}),/catalog/)
})

const credentials = { readRecord: async () => ({ kind:'grant', payload:{ access:'test-only', accountId:'workspace' } }) }
const signal = new AbortController().signal

test('missing grant never reaches the network; account errors never retry', async () => {
  const noGrant = createModelLoader('auto', { request: () => assert.fail() })
  await assert.rejects(noGrant({readRecord:async () => undefined},signal),/signin/)
  for (const [status, error] of [[401,/signin/], [403,/forbidden/], [429,/catalog/], [500,/catalog/]]) {
    const calls = []
    const load = createModelLoader('auto', { request: async url => {
      calls.push(new URL(url).hostname)
      return calls.length === 1 ? Response.json({name:'@openai/codex',version:'10.2.3'}) : new Response(null,{status})
    } })
    await assert.rejects(load(credentials,signal), error)
    assert.deepEqual(calls, ['registry.npmjs.org','chatgpt.com'])
  }
})
