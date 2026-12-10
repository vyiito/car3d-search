import { writeFile, mkdir, readFile, rename } from 'node:fs/promises'
import { dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { gzipSync, gunzipSync } from 'node:zlib'
import { setTimeout as pause } from 'node:timers/promises'
import http2 from 'node:http2'
import { http2Fetch } from '../server/src/http2-fetch.js'
import { assettoCorsaModsItems } from '../server/src/assettocorsamods-adapter.js'
import { nextCatalogPages } from '../server/src/catalog-crawler.js'

const BASE = 'https://assettocorsamods.io/cars/'
const cheerio = createRequire(new URL('../server/package.json', import.meta.url))('cheerio')
async function fetchPage(url, options = {}) {
  const response = await http2Fetch(url, { ...options, timeoutMs: 30000, headers: { 'user-agent': 'VJ3DSearch/1.0 (+https://github.com/vyiito/car3d-search)', accept: 'text/html', 'accept-encoding': 'gzip' } })
  if (!response.ok) throw new Error(`Catalog HTTP ${response.status}`)
  return response.text()
}

export async function collectAssettoCatalog({ readPage = fetchPage, maxPages = 2000, concurrency = 2, delayMs = 500, progress = () => {}, checkpoint = async () => {}, resume } = {}) {
  const startedAt = new Date().toISOString(), first = await readPage(BASE)
  const $ = cheerio.load(first)
  const countFrom = $ => Number(($('#search-results-title').text() || $('h2').first().text()).replace(/[^0-9]/g, ''))
  let count = countFrom($)
  const initialCount = count
  const firstRows = assettoCorsaModsItems(first, BASE)
  if (!count || !firstRows.length) throw new Error('Catalog structure not recognized')
  let lastPage = Math.max(1, Math.ceil(count / firstRows.length), ...nextCatalogPages(first, BASE).map(value => Number(new URL(value).searchParams.get('page') || 1)))
  if (lastPage > maxPages || count > 50000) throw new Error('Catalog exceeds the verified collection limits')
  const legacyPages = $('a[href]').toArray().some(node => /^\/cars\/page2\/$/.test($(node).attr('href')))
  const pageUrl = page => { const url = new URL(legacyPages ? `page${page}/` : BASE, BASE); if (!legacyPages) url.searchParams.set('page', String(page)); return url.href }
  const reusable = resume?.sourceId === 'assettocorsamods-io' && resume.collectionUrl === BASE && resume.complete === false && Date.now() - Date.parse(resume.startedAt) < 24 * 60 * 60 * 1000
  const items = new Map([...(reusable ? resume.items : []), ...firstRows].map(item => [item.sourceUrl, item]))
  const done = new Set(reusable ? resume.completedPages : []); done.add(1)
  let next = 2, pagesFetched = 1, stopped = false
  const snapshot = complete => ({ schemaVersion: 1, sourceId: 'assettocorsamods-io', collectionUrl: BASE, startedAt: reusable ? resume.startedAt : startedAt, generatedAt: new Date().toISOString(),
    pagesFetched: done.size, totalPages: lastPage, completedPages: [...done].sort((a,b) => a-b), reportedModels: count, complete,
    items: [...items.values()].sort((a,b) => a.sourceUrl.localeCompare(b.sourceUrl)) })
  const report = async (complete = false) => { await checkpoint(snapshot(complete)); progress({ pagesFetched: done.size, totalPages: lastPage, models: items.size }) }
  await report()
  await Promise.all(Array.from({ length: Math.min(3, concurrency) }, async () => {
    while (!stopped && next <= lastPage) {
      const page = next++
      if (done.has(page)) continue
      await pause(delayMs)
      const url = new URL(pageUrl(page))
      let rows
      try {
        const html = await readPage(url.href)
        rows = assettoCorsaModsItems(html, url.href)
        if (!rows.length) throw new Error(`No catalog entries on page ${page}`)
      } catch (error) { stopped = true; await report(); throw error }
      for (const row of rows) items.set(row.sourceUrl, row)
      done.add(page); pagesFetched = done.size
      if (pagesFetched % 25 === 0) await report()
    }
  }))
  // New uploads can add tail pages and shift offsets during a long collection.
  const latest = await readPage(BASE), current = cheerio.load(latest)
  const currentCount = countFrom(current)
  if (!currentCount) throw new Error('Catalog count disappeared during verification')
  count = currentCount
  lastPage = Math.max(lastPage, Math.ceil(count / firstRows.length), ...nextCatalogPages(latest, BASE).map(value => Number(new URL(value).searchParams.get('page') || 1)))
  if (lastPage > maxPages) throw new Error('Catalog grew beyond the collection limit')
  for (let page = 1; page <= lastPage; page++) {
    if (done.has(page)) continue
    await pause(delayMs)
    const url = new URL(pageUrl(page))
    const rows = assettoCorsaModsItems(await readPage(url.href), url.href)
    if (!rows.length) throw new Error(`No catalog entries on new page ${page}`)
    for (const row of rows) items.set(row.sourceUrl, row)
    done.add(page)
  }
  const headPages = Math.min(lastPage, Math.max(5, Math.ceil(Math.max(0, count - initialCount) / firstRows.length) + 2))
  for (let page = 1; page <= headPages; page++) {
    await pause(delayMs)
    const url = new URL(page === 1 ? BASE : pageUrl(page))
    for (const row of assettoCorsaModsItems(page === 1 ? latest : await readPage(url.href), url.href)) items.set(row.sourceUrl, row)
  }
  const complete = done.size === lastPage && items.size >= count
  await report(complete)
  return snapshot(complete)
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const output = process.env.ASSETTO_INDEX_OUTPUT || '.qa/assettocorsamods.json.gz'
  await mkdir(dirname(output), { recursive: true })
  let resume
  try { resume = JSON.parse(gunzipSync(await readFile(output), { maxOutputLength: 32_000_000 }).toString('utf8')) } catch {}
  let writes = Promise.resolve()
  const checkpoint = value => writes = writes.then(async () => { await writeFile(output + '.tmp', gzipSync(JSON.stringify(value), { level: 9 })); await rename(output + '.tmp', output) })
  let session
  const readPage = url => {
    if (!session || session.closed || session.destroyed) { session = http2.connect(new URL(BASE).origin); session.on('error', () => {}) }
    return fetchPage(url, { session, sessionOrigin: new URL(BASE).origin })
  }
  try {
    const index = await collectAssettoCatalog({ resume, readPage, checkpoint, concurrency: Math.max(1, Math.min(3, Number(process.env.ASSETTO_INDEX_CONCURRENCY) || 2)), progress: value => console.log(JSON.stringify(value)) })
    console.log(JSON.stringify({ output, models: index.items.length, complete: index.complete }))
    if (!index.complete) process.exitCode = 1
  } finally { session?.destroy() }
}
