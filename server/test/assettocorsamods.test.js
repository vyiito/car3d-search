import test from 'node:test'
import assert from 'node:assert/strict'
import { assettoCorsaModsItems, searchAssettoCorsaMods } from '../src/assettocorsamods-adapter.js'
import { providers } from '../src/providers.js'
import { prepareResults } from '../src/search-core.js'

const provider = providers.find(p => p.id === 'assettocorsamods-io')
test('AssettoCorsaMods.io indexes individual cars, preserves original URL and does not infer price', () => {
  const html = '<a href="/cars/Street/mazda_rx_7_tcp_magic_high_boost_tune/"><img data-src="/images/rx7.jpg"><h3>Mazda RX-7 TCP Magic High Boost Tune</h3><span>Added 12 May 2023</span></a><a href="/tracks/USA/example/"><h3>Mazda track</h3></a><a href="/cars/Street/">Street</a>'
  const rows = assettoCorsaModsItems(html)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].title, 'Mazda RX-7 TCP Magic High Boost Tune')
  assert.equal(rows[0].sourceUrl, 'https://assettocorsamods.io/cars/Street/mazda_rx_7_tcp_magic_high_boost_tune/')
  assert.equal(rows[0].imageUrl, 'https://assettocorsamods.io/images/rx7.jpg')
  assert.equal(rows[0].year, null)
  assert.equal(rows[0].isFree, null)
  assert.equal(prepareResults(rows, 'Mazda RX-7', provider).length, 1)
})
test('AssettoCorsaMods.io uses the public car search route', () => {
  const url = new URL(provider.buildUrl('Mazda RX-7'))
  assert.equal(url.pathname, '/search/')
  assert.equal(url.searchParams.get('partition'), 'cars')
  assert.equal(url.searchParams.get('r'), 'Mazda RX-7')
})

test('AssettoCorsaMods.io keeps searching when the first page contains only unrelated cars', async t => {
  const requests = []
  t.mock.method(globalThis, 'fetch', async value => {
    const url = new URL(value)
    requests.push(url)
    const second = url.searchParams.get('page') === '2'
    const html = second
      ? '<main><h3>2 mods found</h3><a href="/cars/Street/mazda_rx7_fd3s/"><h3>Mazda RX-7 FD3S</h3><img src="/images/fd3s.jpg"></a></main>'
      : '<main><h3>2 mods found</h3><a href="/cars/Street/mazda_rx8/"><h3>Mazda RX-8</h3></a><a href="/search/?page=2&amp;partition=cars&amp;r=Mazda+RX-7">2</a></main>'
    return new Response(html)
  })
  const payload = await searchAssettoCorsaMods('Mazda RX-7', 20)
  assert.equal(payload.pagesFetched, 2)
  assert.equal(payload.results.length, 1)
  assert.equal(payload.results[0].title, 'Mazda RX-7 FD3S')
  assert.equal(requests[1].searchParams.get('r'), 'Mazda RX-7')
  assert.equal(requests[1].searchParams.get('partition'), 'cars')
  assert.equal(payload.results[0].isFree, null)
})

test('AssettoCorsaMods.io reports blocked requests rather than pretending the catalog is empty', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('Forbidden', { status: 403 }))
  const payload = await searchAssettoCorsaMods('Mazda RX-7', 20)
  assert.equal(payload.pagesFetched, 0)
  assert.equal(payload.results.length, 0)
  assert.match(payload.failedPages[0].error, /403/)
})
