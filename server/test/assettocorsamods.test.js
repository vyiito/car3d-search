import test from 'node:test'
import assert from 'node:assert/strict'
import { assettoCorsaModsItems, searchAssettoCorsaMods as searchNative } from '../src/assettocorsamods-adapter.js'
import { providers } from '../src/providers.js'
import { prepareResults } from '../src/search-core.js'
import { nextCatalogPages } from '../src/catalog-crawler.js'
import { withSearchContext } from '../src/search-context.js'
import { readFile } from 'node:fs/promises'

const provider = providers.find(p => p.id === 'assettocorsamods-io')
// Fixtures inject a fetch-compatible transport; the live check exercises native HTTP/2.
const searchAssettoCorsaMods = (query, limit) => searchNative(query, limit, { transport: globalThis.fetch, indexSearch: null })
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

test('the source brand badge keeps cars searchable when their titles omit the manufacturer', () => {
  const rows = assettoCorsaModsItems('<a href="/cars/street/skyline_r34/"><div class="ac-card-category">Cars<span class="ac-card-divider">·</span>Nissan</div><h3>Skyline R34</h3></a>')
  assert.equal(rows[0].brand, 'Nissan')
  assert.equal(prepareResults(rows, 'Nissan Skyline R34', provider).length, 1)
})

test('cars without a source category keep their original double-slash model URL', () => {
  const url = 'https://assettocorsamods.io/cars//cda_bmw_f22_hgk_2025/'
  const rows = assettoCorsaModsItems('<a class="ac-mod-card" href="/cars//cda_bmw_f22_hgk_2025/"><div class="ac-card-category">Cars · BMW</div><h3 class="ac-card-title">CDA BMW F22 HGK 2025</h3></a><a href="/cars//page2/">2</a>')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].sourceUrl, url)
  assert.equal(prepareResults(rows, 'BMW F22 HGK', provider).length, 1)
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

test('an access denial stops additional query variants without retrying the blocked source', async t => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => { calls++; return new Response('Forbidden', { status: 403 }) })
  const payload = await searchAssettoCorsaMods('Mazda RX-7 FD3S', 20)
  assert.equal(calls, 1)
  assert.equal(payload.pagesFetched, 0)
  assert.equal(payload.results.length, 0)
  assert.equal(payload.stopReason, 'access-denied')
  assert.equal(payload.hasMore, true)
})

test('short pagination links preserve both the car partition and the vehicle query', () => {
  const [next] = nextCatalogPages('<a href="?page=2" rel="next">Next page</a>', provider.buildUrl('Mazda RX-7'))
  const url = new URL(next)
  assert.equal(url.searchParams.get('page'), '2')
  assert.equal(url.searchParams.get('partition'), 'cars')
  assert.equal(url.searchParams.get('r'), 'Mazda RX-7')
})

test('observed public cards keep their own previews and exclude fuzzy RX-8 matches and upload years', async t => {
  const observed = JSON.parse(await readFile(new URL('./fixtures/assettocorsamods-observed-cards.json', import.meta.url), 'utf8'))
  const visits = []
  t.mock.method(globalThis, 'fetch', async value => {
    const url = new URL(value), page = Number(url.searchParams.get('page') || 1)
    visits.push(url)
    const cards = page === 1 ? observed.firstPage : observed.secondPage
    return new Response('<main id="search-results"><h3>279 mods found</h3>' + cards.map(card =>
      `<a class="ac-mod-card" href="${card.href}"><div class="ac-image-shell"><img src="${card.image}" alt="${card.title}"></div><div class="ac-card-body"><h3 class="ac-card-title">${card.title}</h3><time>Added 12 May 2023</time></div></a>`
    ).join('') + `<a rel="next" href="?page=${page + 1}">Next page</a></main>`)
  })
  const payload = await withSearchContext({ signal: new AbortController().signal, maxPages: 2 }, () => searchAssettoCorsaMods('Mazda RX-7', 20))
  assert.equal(payload.pagesFetched, 2)
  assert.equal(payload.results.length, 5)
  assert.equal(payload.hasMore, true)
  assert.equal(payload.stopReason, 'page-limit')
  assert.equal(visits[1].searchParams.get('r'), 'Mazda RX-7')
  assert.equal(visits[1].searchParams.get('partition'), 'cars')
  for (const item of payload.results) {
    assert.match(item.title, /RX-7/i)
    assert.equal(item.year, null)
    assert.equal(item.isFree, null)
    assert.match(item.imageUrl, /^https:\/\/assettocorsamods\.io\/files\/materials\/\d+\/img1\.jpg$/)
  }
})
