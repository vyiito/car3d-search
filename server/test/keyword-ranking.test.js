import test from 'node:test'
import assert from 'node:assert/strict'
import { keywordMatch, prepareResults, relevanceScore } from '../src/search-core.js'
import { vehicleQueryVariants } from '../src/query-plan.js'
import { createSearchEngine } from '../src/search-engine.js'

const row = (title, extra = {}) => ({ title, sourceId: 'test', sourceUrl: `https://example.com/${encodeURIComponent(title)}`, ...extra })
const query = 'Mazda rx-7 1998 Type RS'

test('exact normalized spellings rank first, followed by same-year trims and other years', () => {
  const rows = ['Mazda RX-7 1995 Type R', 'Mazda RX7 1999 Type RS', 'Mazda RX-7 Type R 1998', 'Mazda RX7 1998 Type RS', 'Mazda RX-7 1998 Type RS', 'Mazda RX-7 Type RS']
  const results = prepareResults(rows.map(title => row(title)), query)
  assert.equal(results.length, 6)
  assert.deepEqual(new Set(results.slice(0, 2).map(x => x.title)), new Set(rows.slice(3, 5)))
  assert.equal(results[2].title, rows[2])
  assert.ok(results.findIndex(x => x.title === rows[1]) < results.findIndex(x => x.title === rows[0]))
  assert.equal(keywordMatch(row(rows[3]), query).kind, 'exact')
  assert.equal(keywordMatch(row(rows[2]), query).kind, 'similar-version')
  assert.equal(keywordMatch(row(rows[1]), query).kind, 'different-year')
})

test('sharing only the manufacturer, a description or an unrelated model is insufficient', () => {
  for (const title of ['Mazda', 'Mazda RX-8 1998 Type RS', 'Mazda MX-5 1998 RS', 'Toyota Supra 1998 Type RS']) {
    assert.equal(relevanceScore(row(title, { description: query }), query), 0, title)
  }
  assert.equal(relevanceScore(row('BMW M30 E36'), 'BMW M3'), 0)
  assert.ok(relevanceScore(row('Mazda RX-7'), 'Mazda'))
  assert.equal(relevanceScore(row('Nissan Skyline City Map'), 'Nissan Skyline'), 0)
})

test('metadata year can establish an exact match without inventing a missing year', () => {
  assert.equal(keywordMatch(row('Mazda RX7 Type RS', { year: 1998 }), query).kind, 'exact')
  assert.notEqual(keywordMatch(row('Mazda RX7 Type RS'), query).kind, 'exact')
  assert.ok(relevanceScore(row('Toyota Supra 1997'), 'Toyota Supra 1998'))
})

test('compact trim spelling is equivalent but RS-R remains a different version from RS',()=>{
  assert.equal(keywordMatch(row('Mazda RX7 1998 TypeRS'),query).kind,'exact')
  assert.notEqual(keywordMatch(row('Mazda RX7 1998 Type RS-R'),query).kind,'exact')
  assert.equal(keywordMatch(row('Mazda RX-7 Type RS-R 1998'),'Mazda RX7 1998 Type RS-R').kind,'exact')
})

test('broad publisher tags cannot turn a Civic SiR into an exact Type R match',()=>{
  const q='Honda Civic Type R 2000'
  const sir=row('2000 Honda Civic SIR 1.8 Turbo',{brand:'Honda',year:2000,isModelListing:true,tags:['civic','sir','type_r']})
  const match=keywordMatch(sir,q)
  assert.equal(match.kind,'similar-version')
  assert.ok(match.missing.includes('r'))
  assert.ok(relevanceScore(sir,q)<relevanceScore(row('2000 Honda Civic Type R'),q))
})

test('live searches add a model query without year or trim instead of reducing to the brand', () => {
  assert.ok(vehicleQueryVariants(query).some(q => /^mazda rx7$/i.test(q)))
  assert.ok(vehicleQueryVariants(query).every(q => !/^mazda$/i.test(q)))
})

test('live retrieval can broaden sparse exact results while re-ranking against the original request', async () => {
  const provider = { id: 'test', name: 'Test', buildUrl: q => `https://example.com/?q=${q}` }
  const calls = []
  const engine = createSearchEngine({ providerList: [provider], adapterMap: new Map([[provider.id, async q => {
    calls.push(q)
    return { results: q === query ? [row('Mazda RX7 1998 Type RS')] : [row('Mazda RX7 1998 Type R'), row('Mazda MX-5 1998')], pagesFetched: 1, stopReason: 'exhausted' }
  }]]) })
  const result = await engine(query)
  assert.equal(calls.length, 2)
  assert.deepEqual(result.results.map(x => x.title), ['Mazda RX7 1998 Type RS', 'Mazda RX7 1998 Type R'])
})
