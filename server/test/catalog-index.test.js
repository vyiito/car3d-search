import test from 'node:test'
import assert from 'node:assert/strict'
import { collectAssettoCatalog } from '../../scripts/sync-assettocorsamods.mjs'

test('catalog collection follows all advertised car pages, deduplicates and revisits recent uploads', async () => {
  const visits = []
  const readPage = async url => {
    const page = new URL(url).searchParams.get('page') || '1'; visits.push(page)
    return `<h3 id="search-results-title">2 mods found</h3><a href="/cars/street/bmw_e36_${page}/"><h3>BMW E36 ${page}</h3><img src="/files/materials/${page}/img1.jpg"></a><a href="?page=2">2</a><a href="/tracks/map/"><h3>BMW track</h3></a>`
  }
  const result = await collectAssettoCatalog({ readPage, delayMs: 0 })
  assert.equal(result.complete, true)
  assert.equal(result.pagesFetched, 2)
  assert.equal(result.items.length, 2)
  assert.deepEqual(visits, ['1', '2', '1', '2'])
  assert.ok(result.items.every(item => item.sourceId === 'assettocorsamods-io' && item.imageUrl))
})

test('a blocked or malformed catalog never produces a completed published index', async () => {
  await assert.rejects(collectAssettoCatalog({ readPage: async () => '<h1>Access denied</h1>', delayMs: 0 }), /not recognized/)
  await assert.rejects(collectAssettoCatalog({ readPage: async url => new URL(url).searchParams.has('page') ? '<h1>Blocked</h1>' : '<h3 id="search-results-title">2 mods found</h3><a href="/cars/street/bmw_e36/"><h3>BMW E36</h3></a><a href="?page=2">2</a>', delayMs: 0 }), /No catalog/)
})

test('a failed page stops scheduling the rest of the catalog', async () => {
  const visits = []
  const readPage = async url => {
    const page = Number(new URL(url).searchParams.get('page') || 1); visits.push(page)
    if (page === 2) throw new Error('Catalog HTTP 429')
    return '<h3 id="search-results-title">100 mods found</h3><a href="/cars/street/bmw_e36/"><h3>BMW E36</h3></a><a href="?page=20">20</a>'
  }
  await assert.rejects(collectAssettoCatalog({ readPage, delayMs: 0 }), /429/)
  await new Promise(resolve => setTimeout(resolve, 50))
  assert.ok(visits.length <= 3, `Continued after denial: ${visits.length} requests`)
})

test('collects newly advertised tail pages when uploads grow the catalog during a scan', async () => {
  let firstVisits = 0
  const visits = []
  const readPage = async url => {
    const page = Number(new URL(url).searchParams.get('page') || 1); visits.push(page)
    if (page === 1) firstVisits++
    const growing = firstVisits > 1, count = growing ? 3 : 2
    const id = growing ? page === 1 ? 'new' : String(page - 1) : String(page)
    return `<h3 id="search-results-title">${count} mods found</h3><a href="/cars/street/bmw_e36_${id}/"><h3>BMW E36 ${id}</h3></a><a href="?page=${count}">${count}</a>`
  }
  const result = await collectAssettoCatalog({ readPage, delayMs: 0 })
  assert.ok(visits.includes(3))
  assert.equal(result.pagesFetched, 3)
  assert.equal(result.items.length, 3)
  assert.equal(result.reportedModels, 3)
  assert.equal(result.complete, true)
})

test('reads the complete public Cars listing and follows its advertised legacy page paths', async () => {
  const visits = []
  const readPage = async value => {
    const url = new URL(value); visits.push(url.pathname)
    const page = url.pathname.match(/page(\d+)/)?.[1] || '1'
    return `<h1>Cars</h1><h2>2 mods</h2><a href="/cars/street/bmw_e36_${page}/"><h3>BMW E36 ${page}</h3></a><nav aria-label="Pagination"><a href="/cars/page2/">2</a></nav>`
  }
  const result = await collectAssettoCatalog({ readPage, delayMs: 0 })
  assert.equal(visits[0], '/cars/')
  assert.ok(visits.includes('/cars/page2/'))
  assert.equal(result.complete, true)
  assert.equal(result.items.length, 2)
})
