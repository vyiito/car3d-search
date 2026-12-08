import test from 'node:test'
import assert from 'node:assert/strict'
import { assettoCorsaModsItems } from '../src/assettocorsamods-adapter.js'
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
