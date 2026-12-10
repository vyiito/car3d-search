import test from 'node:test'
import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import { createAssettoIndex } from '../src/assettocorsamods-index.js'
import { searchAssettoCorsaMods } from '../src/assettocorsamods-adapter.js'
import { createSearchEngine } from '../src/search-engine.js'
import { providers } from '../src/providers.js'
import http2 from 'node:http2'
import { assettoIndex } from '../src/assettocorsamods-index.js'
import { getResultDetails } from '../src/details.js'
import { createPreviewResolver } from '../src/preview-resolver.js'
import { readFile } from 'node:fs/promises'
import { keywordMatch } from '../src/search-core.js'

const now = Date.UTC(2026, 11, 8)
const row = n => ({ title: `BMW E36 ${n}`, sourceUrl: `https://assettocorsamods.io/cars/street/bmw_e36_${n}/`, imageUrl: `https://assettocorsamods.io/files/materials/${n}/img1.jpg` })
const snapshot = items => ({ schemaVersion: 1, sourceId: 'assettocorsamods-io', generatedAt: new Date(now).toISOString(), complete: true, pagesFetched: 1233, totalPages: 1233, reportedModels: items.length, items })
const response = value => new Response(gzipSync(JSON.stringify(value)))

test('searches beyond early catalog pages and paginates every matching indexed model', async () => {
  const items = [...Array.from({ length: 430 }, (_, i) => row(i)), { title: 'Ford Bronco DR', sourceUrl: 'https://assettocorsamods.io/cars/race/ford_bronco_dr/' }]
  const index = createAssettoIndex({ now: () => now, fetchIndex: async () => response(snapshot(items)) })
  const rare = await index.search('Ford Bronco DR', 20)
  assert.equal(rare.results.length, 1)
  assert.equal(rare.indexSnapshot.totalModels, 431)
  const pages = []
  let offset = 0
  do { const page = await index.search('BMW E36', 80, offset); pages.push(...page.results); offset = page.indexSnapshot.nextOffset } while (offset !== null)
  assert.equal(pages.length, 430)
  assert.equal(new Set(pages.map(item => item.id)).size, 430)
})

test('coalesces index downloads and exposes capture date without claiming live page visits', async () => {
  let calls = 0
  const index = createAssettoIndex({ now: () => now, fetchIndex: async () => { calls++; return response(snapshot([row(1)])) } })
  const [a, b] = await Promise.all([index.search('BMW', 20), index.search('E36', 20)])
  assert.equal(calls, 1)
  assert.equal(a.pagesFetched, 0)
  assert.equal(a.indexSnapshot.generatedAt, new Date(now).toISOString())
  assert.equal(b.indexSnapshot.totalMatches, 1)
  assert.equal((await index.findModel(row(1).sourceUrl)).model.title, row(1).title)
  assert.equal(await index.findModel('https://evil.test/car'), null)
})

test('rejects incomplete, expired and foreign catalog snapshots', async () => {
  for (const change of [{ complete: false }, { generatedAt: '2020-01-01T00:00:00Z' }, { sourceId: 'other' }, { pagesFetched: 1 }]) {
    const index = createAssettoIndex({ now: () => now, fetchIndex: async () => response({ ...snapshot([row(1)]), ...change }) })
    await assert.rejects(index.search('BMW', 20), /index|snapshot|catalog/i)
  }
})

test('does not allow foreign URLs, tracks or forged price data through a catalog index', async () => {
  const items = [row(1), { ...row(2), sourceUrl: 'https://evil.test/car' }, { ...row(3), sourceUrl: 'https://assettocorsamods.io/tracks/street/map/' }, { ...row(4), price: 100, isFree: true }]
  const index = createAssettoIndex({ now: () => now, fetchIndex: async () => response(snapshot(items)) })
  const result = await index.search('BMW', 20)
  assert.equal(result.results.length, 2)
  assert.ok(result.results.every(item => item.price === null && item.isFree === null))
})

test('REST/SSE engine preserves index provenance, empty matches and independent pages', async () => {
  const provider = providers.find(p => p.id === 'assettocorsamods-io')
  const index = createAssettoIndex({ now: () => now, fetchIndex: async () => response(snapshot(Array.from({ length: 65 }, (_, i) => row(i)))) })
  let nativeCalls = 0
  const engine = createSearchEngine({ providerList: [provider], adapterMap: new Map([[provider.id, (q, limit) => searchAssettoCorsaMods(q, limit, { indexSearch: index.search, transport: async () => { nativeCalls++; throw new Error('HTTP 403') } })]]) })
  const a = await engine('BMW E36', { perSource: 20 }), b = await engine('BMW E36', { perSource: 20, indexOffset: 20 })
  assert.equal(a.sources[0].status, 'ok')
  assert.equal(a.sources[0].indexSnapshot.totalMatches, 65)
  assert.equal(a.sources[0].indexSnapshot.nextOffset, 20)
  assert.notEqual(a.results[0].id, b.results[0].id)
  const empty = await engine('Toyota Supra')
  assert.equal(empty.sources[0].status, 'ok')
  assert.equal(empty.sources[0].coverage.status, 'query-complete')
  assert.equal(nativeCalls, 0)
})

test('blocked model details and missing previews can use the same indexed vehicle', async t => {
  const index = createAssettoIndex({ now: () => now, fetchIndex: async () => response(snapshot([row(1)])) })
  t.mock.method(http2, 'connect', () => { throw new Error('HTTP 403') })
  t.mock.method(assettoIndex, 'findModel', index.findModel)
  const details = await getResultDetails('assettocorsamods-io', row(1).sourceUrl)
  assert.equal(details.title, row(1).title)
  assert.equal(details.indexSnapshot.generatedAt, new Date(now).toISOString())
  assert.deepEqual(details.gallery, [row(1).imageUrl])
  assert.equal(details.downloadUrl, null)
  const resolve = createPreviewResolver({ indexLookup: index.findModel, fetchPage: async () => { throw new Error('HTTP 403') } })
  const preview = await resolve('assettocorsamods-io', row(1).sourceUrl)
  assert.equal(preview.imageUrl, row(1).imageUrl)
  assert.equal(preview.error, undefined)
})

test('the reported Mazda RX7 RS query finds the observed Type RS, RS-R and efini source models', async () => {
  const models = JSON.parse(await readFile(new URL('./fixtures/assettocorsamods-rx7-rs.json', import.meta.url), 'utf8'))
  const index = createAssettoIndex({ now: () => now, fetchIndex: async () => response(snapshot(models)) })
  for (const query of ['mazda rx7 rs', 'Mazda RX-7 RS', 'RX7 Type RS']) {
    const result = await index.search(query, 20)
    assert.equal(result.results.length, 5)
    assert.ok(result.results.some(item => item.sourceUrl.endsWith('/mazda_rx_7_type_rs_fd3s_model_iv/')))
    assert.ok(result.results.every(item => item.imageUrl))
  }
  const alternatives = await index.search('RX7 Type RZ', 20)
  assert.equal(alternatives.results.length, 5)
  assert.ok(alternatives.results.every(row => keywordMatch(row,'RX7 Type RZ').kind !== 'exact'))
})

test('the index also searches genuine car listings whose source category is empty', async () => {
  const model = { title: 'CDA BMW F22 HGK 2025', sourceUrl: 'https://assettocorsamods.io/cars//cda_bmw_f22_hgk_2025/' }
  const index = createAssettoIndex({ now: () => now, fetchIndex: async () => response(snapshot([model])) })
  assert.equal((await index.search('BMW F22 HGK', 20)).results[0].sourceUrl, model.sourceUrl)
  assert.equal((await index.findModel(model.sourceUrl)).model.title, model.title)
})

test('indexed searches do not wait behind slow sources occupying the shared queue', async () => {
  const indexed = providers.find(p => p.id === 'assettocorsamods-io')
  const slow = { id: 'slow-source', name: 'Slow source', baseUrl: 'https://example.com', buildUrl: () => 'https://example.com/search' }
  const started = Promise.withResolvers(), blocked = Promise.withResolvers()
  const index = createAssettoIndex({ now: () => now, fetchIndex: async () => response(snapshot([row(1)])) })
  const engine = createSearchEngine({ concurrency: 1, providerList: [slow, indexed], adapterMap: new Map([
    [slow.id, async () => { started.resolve(); await blocked.promise; return { results: [], pagesFetched: 1, stopReason: 'exhausted' } }],
    [indexed.id, index.search],
  ]) })
  const busy = engine('BMW', { sourceIds: [slow.id] })
  await started.promise
  let timer
  try {
    const result = await Promise.race([
      engine('BMW', { sourceIds: [indexed.id] }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Indexed search waited for an unrelated source')), 1000) }),
    ])
    assert.equal(result.results.length, 1)
    assert.equal(result.sources[0].status, 'ok')
  } finally { clearTimeout(timer); blocked.resolve(); await busy }
})

test('startup can load and validate the catalog before the first user search', async () => {
  let calls = 0
  const index = createAssettoIndex({ now: () => now, fetchIndex: async () => { calls++; return response(snapshot([row(1)])) } })
  const ready = await index.warm()
  assert.equal(ready.totalModels, 1)
  assert.equal(ready.complete, true)
  assert.equal((await index.search('BMW')).results.length, 1)
  assert.equal(calls, 1)
})

test('a failed cold index does not pause later catalog recovery for five minutes', async () => {
  const provider = providers.find(p => p.id === 'assettocorsamods-io')
  let calls = 0
  const engine = createSearchEngine({ providerList: [provider], adapterMap: new Map([[provider.id, async () => {
    if (++calls === 1) throw new Error('HTTP 403')
    return { results: [row(1)], pagesFetched: 0, stopReason: 'exhausted', indexSnapshot: { complete: true } }
  }]]) })
  assert.equal((await engine('BMW')).sources[0].status, 'error')
  const recovered = await engine('BMW E36')
  assert.equal(recovered.sources[0].status, 'ok')
  assert.equal(recovered.results.length, 1)
  assert.equal(calls, 2)
})
