import test from 'node:test'
import assert from 'node:assert/strict'
import { searchVertexNative } from '../src/vertex-adapter.js'
import { createSearchEngine } from '../src/search-engine.js'
import { providers } from '../src/providers.js'

const provider = providers.find(p => p.id === 'vertex-warehouse')
const maintenance = '<title>Vertex Warehouse — We\'ll be back soon</title><h1>We’re rebuilding the site from the ground up.</h1><p id="launch-date">15 December 2026</p>'
const flight = items => `<script>self.__next_f.push(${JSON.stringify([1, JSON.stringify({ initialData: items, itemsPerPage: 11, isNextPage: false })])})</script>`

test('HTTP 200 maintenance is an unavailable source, backs off across queries and can recover', async t => {
  let calls = 0, online = false
  t.mock.method(globalThis, 'fetch', async () => { calls++; return new Response(online ? flight([]) : maintenance) })
  const engine = createSearchEngine({ providerList: [provider], adapterMap: new Map([[provider.id, searchVertexNative]]) })
  const first = (await engine('Mazda RX-7')).sources[0]
  assert.equal(first.status, 'error')
  assert.equal(first.failureKind, 'maintenance')
  assert.equal(first.retryable, false)
  assert.equal(first.pagesFetched, 0)
  assert.equal(first.coverage.status, 'partial')
  assert.match(first.error, /15 de dezembro de 2026/)
  const next = (await engine('Ford Bronco')).sources[0]
  assert.equal(calls, 1)
  assert.equal(next.deferred, true)
  assert.equal(next.failureKind, 'maintenance')
  online = true
  const recovered = (await engine('Ford Bronco', { refresh: true })).sources[0]
  assert.equal(recovered.status, 'ok')
  assert.equal(recovered.coverage.status, 'query-complete')
  assert.equal((await engine('Toyota Supra')).sources[0].status, 'ok')
  assert.equal(calls, 3)
})

test('a redirect to the maintenance domain is recognized even after its markup changes', async t => {
  t.mock.method(globalThis, 'fetch', async () => {
    const response = new Response('<h1>Temporarily offline</h1>')
    Object.defineProperty(response, 'url', { value: 'https://maintenance.vertex-warehouse.com/' })
    return response
  })
  await assert.rejects(searchVertexNative('BMW E36'), /SOURCE_MAINTENANCE/)
})

test('a denied catalog can consult the official maintenance notice without retrying catalog access', async t => {
  const requests = []
  t.mock.method(globalThis, 'fetch', async url => {
    requests.push(String(url))
    return String(url) === 'https://maintenance.vertex-warehouse.com/' ? new Response(maintenance) : new Response('Forbidden', { status: 403 })
  })
  const engine = createSearchEngine({ providerList: [provider], adapterMap: new Map([[provider.id, searchVertexNative]]) })
  const result = (await engine('BMW E36')).sources[0]
  assert.equal(result.failureKind, 'maintenance')
  assert.equal(result.pagesFetched, 0)
  assert.equal(result.coverage.status, 'partial')
  assert.equal(requests.length, 2)
  assert.equal(requests[1], 'https://maintenance.vertex-warehouse.com/')
})

test('an inaccessible or retired maintenance notice preserves the original catalog denial', async t => {
  for (const status of [200, 403]) {
    t.mock.method(globalThis, 'fetch', async url => new Response(String(url).includes('maintenance.') ? '<title>Website</title>' : 'Forbidden', { status: String(url).includes('maintenance.') ? status : 403 }))
    await assert.rejects(searchVertexNative('BMW E36'), /Vertex HTTP 403/)
    t.mock.restoreAll()
  }
})

test('unrecognized HTTP 200 pages cannot claim completed empty pagination', async t => {
  for (const html of ['<title>New website</title><main>Please wait</main>', `<script>self.__next_f.push(${JSON.stringify([1, JSON.stringify({ initialData: null, otherData: [] })])})</script>`]) {
    t.mock.method(globalThis, 'fetch', async () => new Response(html))
    await assert.rejects(searchVertexNative('BMW E36'), /catálogo.*reconhecido/i)
    t.mock.restoreAll()
  }
})

test('a valid public catalog still returns vehicle previews and a verified empty search', async t => {
  let empty = false
  t.mock.method(globalThis, 'fetch', async () => new Response(flight(empty ? [] : [{ id: 'abc-123', name: 'Mazda RX-7', pages: { key: 'ac', name: 'Assetto Corsa' }, images: ['https://example.com/rx7.jpg'] }])))
  const found = await searchVertexNative('Mazda RX-7')
  assert.equal(found.results.length, 1)
  assert.equal(found.results[0].imageUrl, 'https://example.com/rx7.jpg')
  assert.match(found.results[0].sourceUrl, /\/models\/ac\/abc\/mazda-rx-7$/)
  assert.equal(found.stopReason, 'exhausted')
  empty = true
  const none = await searchVertexNative('Toyota Supra')
  assert.equal(none.pagesFetched, 1)
  assert.equal(none.stopReason, 'exhausted')
  assert.deepEqual(none.results, [])
})
