import test from 'node:test'
import assert from 'node:assert/strict'
import { Config } from '../host.js'
import { createModelLoader } from '../models.js'
import snapshot from '../catalog-version.json' with { type: 'json' }

const signal = new AbortController().signal
const grant = (access = 'test-only') => ({ readRecord: async () => ({ kind:'grant', payload:{access, accountId:'workspace'} }) })
const release = version => Response.json({name:'@openai/codex', version})
const registry = 'https://registry.npmjs.org/@openai%2fcodex/latest'
const catalog = 'https://chatgpt.com/backend-api/codex/models'

function fixture(metadata, mode = 'auto', status = () => 200) {
  let time = 0
  const queries = [], versions = [], headers = []
  const load = createModelLoader(mode, {
    now: () => time,
    async request(url, options) {
      if (url === registry) {
        queries.push(options)
        return metadata(options)
      }
      const target = new URL(url)
      assert.equal(target.origin + target.pathname, catalog)
      assert.equal(options.redirect, 'error')
      const version = target.searchParams.get('client_version')
      versions.push(version)
      headers.push(options.headers)
      return Response.json({models:[{slug:'available', visibility:'list'}]}, {status:status(version)})
    },
  })
  return { load, queries, versions, headers, advance: ms => {time += ms} }
}

test('auto checks anonymous metadata, caches just the version and picks up later releases', async () => {
  let latest = '1.10.0'
  const f = fixture(() => release(latest))
  assert.equal((await f.load(grant(),signal))[0].id,'available')
  latest = '1.11.1'
  await f.load(grant('second'), signal)
  assert.equal(f.queries.length,1)
  const [query] = f.queries
  assert.equal(query.credentials,'omit')
  assert.equal(query.headers,undefined)
  assert.equal(query.redirect,'error')
  assert.ok(query.signal instanceof AbortSignal)
  assert.deepEqual(f.headers.map(h => h.Authorization), ['Bearer test-only','Bearer second'])
  assert.equal(f.headers[0]['ChatGPT-Account-Id'],'workspace')
  f.advance(6 * 3600_000)
  await f.load(grant(),signal)
  assert.equal(f.queries.length,2)
  assert.deepEqual(f.versions,['1.10.0','1.10.0','1.11.1'])
})

test('unavailable registry, timeout and malformed metadata use the bundled snapshot', async () => {
  for (const metadata of [
    () => { throw new TypeError('offline') },
    () => { throw new DOMException('timeout','TimeoutError') },
    () => new Response(null,{status:503}),
    () => new Response('not JSON'),
    () => Response.json({name:'other',version:'1.2.3'}),
    () => release('1.2.3&extra=1'),
    () => release('1.2.3-beta.1'),
  ]) {
    const f = fixture(metadata)
    await f.load(grant(),signal)
    await f.load(grant(),signal)
    assert.equal(f.queries.length,1)
    assert.deepEqual(f.versions,[snapshot.version,snapshot.version])
  }
})

test('refresh failure preserves a working version and retries after backoff', async () => {
  const releases = [release('1.10.0'),new Response(null,{status:500}),release('1.11.0')]
  const f = fixture(() => releases.shift())
  for (const delay of [0,6 * 3600_000,60_000,4 * 60_000]) {
    f.advance(delay)
    await f.load(grant(),signal)
  }
  assert.deepEqual(f.versions,['1.10.0','1.10.0','1.10.0','1.11.0'])
})

test('concurrent editors share a lookup without sharing cancellation or account credentials', async () => {
  const metadata = Promise.withResolvers()
  const f = fixture(() => metadata.promise)
  const first = new AbortController()
  const a = f.load(grant(),first.signal)
  const b = f.load(grant('second'),signal)
  await Promise.resolve()
  first.abort()
  metadata.resolve(release('1.10.0'))
  await assert.rejects(a,{name:'AbortError'})
  await b
  assert.equal(f.queries.length,1)
  assert.deepEqual(f.versions,['1.10.0'])
  assert.equal(f.headers[0].Authorization,'Bearer second')
})

test('an HTTP 400 for a newly published version falls back just once', async () => {
  const f = fixture(() => release('1.10.0'),'auto', v => v === snapshot.version ? 200 : 400)
  await f.load(grant(),signal)
  await f.load(grant(),signal)
  assert.deepEqual(f.versions,['1.10.0',snapshot.version,snapshot.version])
  assert.equal(f.queries.length,1)
})

test('profile can bypass npm entirely with bundled or a pinned version', async () => {
  assert.equal(Config({}).catalogClientVersion,'auto')
  for (const [mode,expected] of [['bundled',snapshot.version],['1.2.3','1.2.3']]) {
    const f = fixture(() => assert.fail(),Config({catalogClientVersion:mode}).catalogClientVersion,()=>400)
    await assert.rejects(f.load(grant(),signal),/catalog/)
    assert.equal(f.queries.length,0)
    assert.deepEqual(f.versions,[expected])
  }
  for (const invalid of ['1.2.3&other=1','v1','https://example.test']) {
    assert.throws(() => Config({catalogClientVersion:invalid}))
    assert.throws(() => createModelLoader(invalid))
  }
})
